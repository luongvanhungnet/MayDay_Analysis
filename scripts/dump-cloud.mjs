import { spawnSync } from 'node:child_process';
import { renameSync, rmSync } from 'node:fs';
const u = new URL(process.env.CONNECTION_STRING);
const out = process.argv[2] ?? 'db/cloud-schema.sql';
const tmp = out+'.'+process.pid;
const r=spawnSync('pg_dump',['--schema-only','--schema=public','--no-owner','--no-privileges','--no-comments','--no-security-labels','--no-tablespaces','-f',tmp],{
 env:{PATH:process.env.PATH,LD_LIBRARY_PATH:process.env.LD_LIBRARY_PATH,PGHOST:u.hostname,PGPORT:u.port||'5432',PGUSER:decodeURIComponent(u.username),PGPASSWORD:decodeURIComponent(u.password),PGDATABASE:decodeURIComponent(u.pathname.slice(1)),PGSSLMODE:u.searchParams.get('sslmode')||'require',PGCONNECT_TIMEOUT:'12'}});
if(r.status!==0){rmSync(tmp,{force:true});throw Error(r.error?.code||r.stderr?.toString().replaceAll(u.hostname,'[host]').replaceAll(decodeURIComponent(u.username),'[user]')||'pg_dump failed');}
renameSync(tmp,out);
console.log(`Đã xuất cấu trúc schema public vào ${out}`);
