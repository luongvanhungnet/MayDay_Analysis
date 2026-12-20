import 'reflect-metadata';
import {All, Catch, Controller, Module, Req, Res, ArgumentsHost, ExceptionFilter, UseInterceptors} from '@nestjs/common';
import {NestFactory} from '@nestjs/core';
import {AnyFilesInterceptor} from '@nestjs/platform-express';
import {Request,Response} from 'express';
import helmet from 'helmet';
import {Context,testing,one,fail,ApiError,check} from './core';
import {accounts,authenticate,browserAuth,browserAuthPaths} from './accounts';
import {organization} from './organization';
import {templates} from './templates';
import {clinical} from './clinical';
import {late} from './late';

const messages:Record<number,string>={1000:'OK',1002:'Parameter is not enough',1003:'Parameter type is invalid',1004:'Parameter value is invalid',1006:'File size is too big',1007:'File upload failed',1008:'Maximum number exceeded',1009:'Not access',1010:'Action has been done previously',9992:'Post is not existed',9993:'Invalid code',9994:'No data',9995:'User is not validated',9996:'User existed',9998:'Token is invalid',9999:'Unable to process request'};
@Catch()
class Errors implements ExceptionFilter{
 catch(err:any,host:ArgumentsHost){
 const res=host.switchToHttp().getResponse<Response>();if(res.headersSent)return;
 if(['42P01','42703','42883','42501'].includes(err.code)){
  res.status(503).json({code:'9999',message:'Cơ sở dữ liệu chưa đủ cấu trúc hoặc quyền cho chức năng này.',reason:'database_schema',data:{}});
  return;
 }
 const code=err instanceof ApiError?err.code:err.code==='23505'?9996:err.code==='23503'?9992:/^(22|23)/.test(err.code)?1004:err.status===413?1006:err.status===400?1003:err.status===404?9992:9999;
 if(code===9999&&testing)console.warn('API error',err.code,err.constraint,err.stack?.split('\n').slice(1,4));
 res.status(200).json({code:String(code),message:messages[code]??'Request failed',data:err instanceof ApiError?err.data:{}});
 }
}
@Controller('api')
class ApiController {
 @All('*route')
 @UseInterceptors(AnyFilesInterceptor({limits:{fileSize:10*1024*1024,files:20}}))
 async handle(@Req() req:Request,@Res() res:Response){
 const path=req.path.slice(4).replace(/\/+$/,'');
 const parts=path.slice(1).split('/').map(v=>decodeURIComponent(v));
 const method=req.method;
 if(req.headers['content-length']&&Number(req.headers['content-length'])>0&&!req.is('application/json')&&!req.is('multipart/form-data'))fail(1003);
 if(method==='POST'&&['/image-attachments/upload','/image-attachments/upload-multiple'].includes(path)&&Number(req.headers['content-length'])>0&&!req.is('multipart/form-data'))fail(1003);
 const browserSession=browserAuthPaths.has(path)&&req.get('x-mayday-web-session')==='1';
 const actor=browserSession||method==='POST'&&['/auth/signup','/auth/login','/auth/forgot-password','/auth/reset-password','/auth/refresh-token'].includes(path)||['/testing/identity','/v1/testing/identity','/health'].includes(path)?undefined:await authenticate(req.headers.authorization);
 const idempotencyKey=req.get('idempotency-key')?.trim()||undefined;
 const ctx:Context={method,path,parts,actor:actor!,body:req.body??{},query:req.query,files:(req.files??[]) as Express.Multer.File[],res,extra:{},idempotencyKey};
 let data:any;
 if(browserSession)data=await browserAuth(ctx,{cookie:req.headers.cookie,site:req.get('sec-fetch-site')});
 else if(path==='/health'){
  data=await one(`select true as ok, case when to_regclass('templates') is null then not exists (
   select from unnest(array['taikhoan','vaitro','hosobenhan','phienkham','phieutraloi','cautraloi',
     'maubieu','nhatkyuashangngay','dottonthuongda','tepdinhkem','donthuoc','thongbao','chidinhcanlamsang']) as native(relation)
   where to_regclass(native.relation) is null
  ) and to_regprocedure('fn_bo_cau_hoi_phan_loai()') is not null
  else not exists (
   select 1 from unnest(array['templates','template_sections','questions','question_options',
     'answers','answer_images','classification_rules','visible_medical_records','lab_requests',
     'lab_request_items','lab_results','notifications','user_fcm_tokens','api_idempotency_keys']) as required(relation)
   where to_regclass(required.relation) is null
 ) and exists (
   select 1 from pg_attribute where attrelid=to_regclass('taikhoan') and attname='deleted_at' and not attisdropped
 ) end as schema_ready, to_regclass('templates') is null as native_schema`);
  data.otp_available=true;
 }
 else if(path.endsWith('/testing/identity')){
 check(testing&&process.env.MAYDAY_TEST_BACKEND_KEY&&req.get('x-mayday-test-key')===process.env.MAYDAY_TEST_BACKEND_KEY,9992);
 const r=await one("select current_database() as name, shobj_description(oid,'pg_database') as marker from pg_database where datname=current_database()");
 const marker=JSON.parse(r.marker??'{}');
 check(r.name===process.env.MAYDAY_TEST_DB_NAME&&marker.owner==='mayday-upstream-contract'&&marker.runId===process.env.MAYDAY_TEST_RUN_ID,9992);
 data={isTestDatabase:true,databaseName:r.name,runId:marker.runId}
 }else if(['auth','admin','profile','doctor'].includes(parts[0])) data=await accounts(ctx);
 else if(['roles','permissions','role_permissions','branches','departments','rooms'].includes(parts[0]))data=await organization(ctx);
 else if(parts[0]==='templates')data=await templates(ctx);
 else if(parts[0]==='medical_records')data=await clinical(ctx);
 else data=await late(ctx);
 if(!res.headersSent)res.status(200).json({code:'1000',message:'OK',data:data??{},...ctx.extra});
 }
}
@Module({controllers:[ApiController]})
class AppModule{}
async function start(){
 if(!process.env.DATABASE_URL||!process.env.JWT_SECRET)throw new Error('Set DATABASE_URL and JWT_SECRET');
 const app=await NestFactory.create(AppModule);
 app.use(helmet());app.useGlobalFilters(new Errors());
 await app.listen(Number(process.env.PORT??3000),process.env.HOST??'127.0.0.1')
}
void start()
