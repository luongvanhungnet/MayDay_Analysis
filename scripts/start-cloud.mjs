import {spawn} from 'node:child_process';

const {CONNECTION_STRING, JWT_SECRET, PORT='3000', WEB_PORT='4173'}=process.env;
if(!CONNECTION_STRING||!JWT_SECRET)throw new Error('Set CONNECTION_STRING and JWT_SECRET in the environment.');

const env={...process.env,NODE_ENV:'production'};
const api=spawn(process.execPath,['apps/api/dist/main.js'],{stdio:'inherit',env:{
  ...env,DATABASE_URL:CONNECTION_STRING,HOST:'127.0.0.1',PORT,
}});
const web=spawn(process.execPath,['apps/web/server.mjs'],{stdio:'inherit',env:{
  ...env,API_URL:`http://127.0.0.1:${PORT}`,WEB_HOST:'127.0.0.1',WEB_PORT,WEB_SERVE_DIST:'1',
}});

let closing=false;
function stop(code){
  if(closing)return;
  closing=true;
  process.exitCode=code;
  api.kill();
  web.kill();
}
for(const child of [api,web]){
  child.once('error',error=>{console.error(error.message);stop(1);});
  child.once('exit',code=>stop(code??1));
}
process.once('SIGINT',()=>stop(0));
process.once('SIGTERM',()=>stop(0));
