import {spawn,execFileSync} from 'node:child_process'
import {randomBytes} from 'node:crypto'
import {mkdirSync,readFileSync,writeFileSync,existsSync,createWriteStream} from 'node:fs'
import {basename,resolve} from 'node:path'
import {createServer,connect} from 'node:net'
import {setTimeout as delay} from 'node:timers/promises'
const revision='d261dbfacd58b6a9265816f2153f120687e97c20'
const repo=resolve(process.env.MAYDAY_SUITE||'.data/mayday-test')
const runId=randomBytes(12).toString('hex'), name='mayday_test_'+runId
const folder=resolve('.data/runs',runId), ctrl=folder+'/control'
mkdirSync(ctrl,{recursive:true,mode:0o700})
const schemaOnly=process.argv.includes('--schema-only')
const git=(...args)=>execFileSync('git',['-C',repo,...args],{encoding:'utf8'}).trim()
function verify(){
 if(git('rev-parse','HEAD')!==revision||git('status','--porcelain','--untracked-files=no'))throw Error('Test sources differ from pinned revision')
}
if(!schemaOnly){
if(!existsSync(repo)){
 execFileSync('git',['clone','https://github.com/thanhngan283/mayday-test',repo])
 git('checkout','--detach',revision)
}

verify()
if(!existsSync(repo+'/node_modules/.bin/jest'))execFileSync('npm',['ci','--ignore-scripts','--no-audit'],{cwd:repo,stdio:'inherit'})
}
const {PGUSER,PGPASSWORD,PGPORT='5432',PATH,LD_LIBRARY_PATH,HOME}=process.env
if(!PGUSER||!PGPASSWORD||!/^\d+$/.test(PGPORT))throw Error('Supply PGUSER, PGPASSWORD, PGPORT for a local server')
const local={PATH,LD_LIBRARY_PATH,HOME,PGHOST:'127.0.0.1',PGPORT,PGUSER,PGPASSWORD}
const db=(cmd,...args)=>execFileSync(cmd,args,{env:local,stdio:['ignore','ignore','inherit']})
const psql=(...args)=>db('psql','-X','-v','ON_ERROR_STOP=1','-d',name,...args)
let server
console.log('Run:',folder)
db('createdb',name)
try{
 const cloudSnapshot=process.env.MAYDAY_CLOUD_SCHEMA
 const migration=cloudSnapshot?'db/cloud-to-local.sql':'db/migration.sql'
 psql('-c','drop schema public','-f',cloudSnapshot||'db/cloud-schema.sql','-f',migration,'-f',migration)
 if(existsSync('db/check.sql'))psql('-f','db/check.sql')
 if(schemaOnly)console.log('Schema verified')
 else{
 psql('-c',`comment on database "${name}" is '${JSON.stringify({owner:'mayday-upstream-contract',runId})}';
 insert into vaitro(ma_vai_tro,ten_vai_tro,ten_hien_thi) overriding system value
 select id,v,v from (values(1,'admin'),(2,'bac_si'),(3,'dieu_duong'),(4,'ky_thuat_vien'),(8,'benh_nhan')) as roles(id,v);
 select setval(pg_get_serial_sequence('vaitro','ma_vai_tro'),8,true);
 with p as (insert into quyenhan(ten_quyen_han,mo_ta) values('manage_roles','Role administration') returning ma_quyen_han)
 insert into vaitroquyenhan(ma_vai_tro,ma_quyen_han) select 1,ma_quyen_han from p`)
 const port=await new Promise((ok,no)=>{const s=createServer();s.on('error',no);s.listen(0,'127.0.0.1',()=>{const port=s.address().port;s.close(()=>ok(port))})})
 const url='postgresql://'+encodeURIComponent(PGUSER)+':'+encodeURIComponent(PGPASSWORD)+'@127.0.0.1:'+PGPORT+'/'+name
 const env={PATH,LD_LIBRARY_PATH,HOME,NODE_ENV:'test',PORT:String(port),DATABASE_URL:url,CONNECTION_STRING:url,TEST_DATABASE_URL:url,UPLOAD_DIR:folder+'/files',TEST_CONTROL_DIR:ctrl,JWT_SECRET:randomBytes(48).toString('hex'),MAYDAY_TEST_ENV:'1',MAYDAY_TEST_DB:'1',MAYDAY_TEST_DB_NAME:name,MAYDAY_TEST_RUN_ID:runId,MAYDAY_TEST_RUN_DIR:folder,MAYDAY_TEST_BACKEND_KEY:randomBytes(32).toString('hex'),MAYDAY_TEST_BASE_URL:'http://127.0.0.1:'+port,MAYDAY_TEST_CONFIRM_HOST:'127.0.0.1',MAYDAY_TEST_ADAPTER:resolve('scripts/local-adapter.cjs'),MAYDAY_TEST_ENABLE_HOOKS:'1'}
 const log=createWriteStream(folder+'/server.log',{mode:0o600})
 server=spawn(process.execPath,['apps/api/dist/main.js'],{env,stdio:['ignore','pipe','pipe']})
 server.stdout.pipe(log,{end:false})
 server.stderr.pipe(log,{end:false})
 server.once('close',()=>log.end())
 for(let i=0;;i++){
 if(server.exitCode!==null||i>100)throw Error('Backend failed to start, see server.log')
 if(await new Promise(ok=>{const s=connect(port,'127.0.0.1',()=>{s.end();ok(true)});s.on('error',()=>ok(false))}))break
 await delay(100)
 }
 const file=folder+'/results.json'
 const test=spawn(process.execPath,['node_modules/jest/bin/jest.js','--runInBand','--json','--outputFile',file,
 '--testMatch=**/tests/integration/**/*.integration.js',...process.argv.slice(2)],{cwd:repo,env,stdio:'inherit'})
 process.exitCode=await new Promise(ok=>test.on('exit',code=>ok(code??1)))
 verify()
 if(existsSync(file)){
 const r=JSON.parse(readFileSync(file,'utf8'))
 const suites=r.testResults.map(x=>({suite:basename(x.name),passed:x.assertionResults.filter(a=>a.status==='passed').length,failed:x.assertionResults.filter(a=>a.status==='failed').length,skipped:x.assertionResults.filter(a=>a.status==='pending').length}))
 writeFileSync(folder+'/summary.json',JSON.stringify({revision,runId,started:new Date(r.startTime),total:r.numTotalTests,passed:r.numPassedTests,failed:r.numFailedTests,suites},null,2)+'\n')
 }
 }
}finally{
 server?.kill()
 db('dropdb','--force',name)
}
