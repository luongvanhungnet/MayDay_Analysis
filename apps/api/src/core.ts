import {AsyncLocalStorage} from 'node:async_hooks';
import {Pool, PoolClient, types} from 'pg';
import {Response} from 'express';
import {join} from 'node:path';

types.setTypeParser(20, raw => {
 const n=Number(raw); return Number.isSafeInteger(n)?n:raw;
});
types.setTypeParser(1082,raw=>raw);
export const pool=new Pool({connectionString:process.env.DATABASE_URL,max:16});
const session=new AsyncLocalStorage<PoolClient>();
export async function sql(text:string,params:any[]=[]):Promise<any[]> {
 return (await (session.getStore()??pool).query(text,params)).rows;
}
export async function one(text:string,params:any[]=[]):Promise<any> { return (await sql(text,params))[0] }
export async function tx<T>(cb:()=>Promise<T>):Promise<T>{
 if(session.getStore())return cb();
 const client=await pool.connect();
 try{await client.query('BEGIN');const result=await session.run(client,cb);await client.query('COMMIT');return result}
 catch(e){await client.query('ROLLBACK');throw e}
 finally{client.release()}
}

export type Actor={id:number,person:number,role:string,roleId:number,sid:number};
export type Context={method:string,path:string,parts:string[],body:any,query:any,actor:Actor,files:Express.Multer.File[],res:Response,extra:Record<string,any>};
export class ApiError extends Error {constructor(public code:number){super(String(code))}}
export function fail(code:number):never{throw new ApiError(code)}
export function check(condition:any,code=1004):asserts condition{if(!condition) fail(code)}
export function required(body:any,...fields:string[]){
 for(const f of fields) check(body?.[f]!=null&&body[f]!=='',1002)
}
export function id(value:any):number{
 check(['string','number'].includes(typeof value)&&/^-?\d+$/.test(String(value)),1003)
 const n=Number(value);check(Number.isSafeInteger(n)&&n>0);return n;
}
export function int(value:any):number{check(Number.isInteger(value),1003);return id(value)}
export function str(value:any,max=255):string{
 check(typeof value==='string',1003);check(value.trim()&&value.length<=max&&!/[<>]/.test(value));return value.trim()
}
export const testing=process.env.MAYDAY_TEST_ENV==='1'&&process.env.MAYDAY_TEST_DB==='1'&&!!process.env.MAYDAY_TEST_RUN_ID&&/^mayday_test_[a-z0-9_]+$/.test(process.env.MAYDAY_TEST_DB_NAME??'')&&new URL(process.env.DATABASE_URL!).pathname==='/' + process.env.MAYDAY_TEST_DB_NAME && ['localhost','127.0.0.1','[::1]'].includes(new URL(process.env.DATABASE_URL!).hostname);
export function testFile(name:string):string|undefined {return testing&&process.env.TEST_CONTROL_DIR?join(process.env.TEST_CONTROL_DIR,name):undefined}
