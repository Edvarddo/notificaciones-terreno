import {verificarIngreso,firmarIngreso} from '../supabase/functions/_shared/ingreso-otp-v2.js'
import {observarV2} from '../supabase/functions/_shared/observabilidad-v2.js'
import {hashCodigoV2,codigoAleatorioV2,leerSolicitudOTP} from '../supabase/functions/_shared/otp-v2.js'
import {crearTokenV2,hashTokenV2} from '../supabase/functions/_shared/sesion-v2.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import { runInNewContext } from 'node:vm'
import { createAccessGuard } from '../supabase/functions/_shared/limitar-acceso-v2.js'
const A='10000000-0000-4000-8000-000000000001',origin='https://test.invalid'
const config={SUPABASE_URL:'https://db.invalid',SUPABASE_SERVICE_ROLE_KEY:'fake-service-key',DAILY_CODE_SIGNING_SECRET:'fake-signing-secret-for-test',RESEND_API_KEY:'fake-resend-key',ACCESS_CODE_FROM_EMAIL:'sender@example.invalid',TERRENO_V2_ALLOWED_ORIGINS:origin}
async function load(slug,db,send,extra={}){
 const src=await readFile(new URL('../supabase/functions/'+slug+'/index.ts',import.meta.url),'utf8')
 const js=stripTypeScriptTypes(src.replace(/^import .*$/gm,''),{mode:'transform'})
 let handler
 runInNewContext(js,{Deno:{env:{get:k=>({...config,...extra})[k]},serve:f=>{handler=f}},createClient:()=>db,observarV2,verificarIngreso,createAccessGuard,crearTokenV2,hashTokenV2,hashCodigoV2,codigoAleatorioV2,leerSolicitudOTP,fetch:send,crypto,AbortSignal,TextEncoder,TextDecoder,Response,Request,Headers,URL,Date,Intl,btoa,atob,console:{error(){},warn(){},log(){}}})
 assert.equal(typeof handler,'function')
 return handler
}
const req=(body,from=origin)=>new Request(origin+'/api',{method:'POST',headers:{Origin:from,'Content-Type':'application/json'},body:JSON.stringify(body)})
test('ambas funciones OTP v2 consumen el límite antes de consultar códigos o enviar correo',async()=>{
 let queried=0,mailed=0;const calls=[]
 const db={rpc:async(name,args)=>{calls.push({name,args});return {data:{allowed:false,retry_after:123}}},from(){queried++;throw Error('no DB query expected')}}
 for(const [slug,body,op] of [['request-daily-code-v2',{userId:A},'solicitar'],['verify-daily-code-v2',{user_id:A,code:'123456'},'verificar']]){
  const handler=await load(slug,db,async()=>{mailed++;throw Error('no send expected')})
  const r=await handler(req(body));assert.equal(r.status,429);assert.equal(r.headers.get('Retry-After'),'123')
  assert.deepEqual(JSON.parse(JSON.stringify(calls.at(-1))),{name:'terreno_limitar_acceso_v2',args:{p_usuario:A,p_operacion:op}})
  assert.equal((await handler(req(body,'https://unexpected.invalid'))).status,403)
 }
 assert.equal(queried,0);assert.equal(mailed,0)
})
test('solicitud y verificación reales de los handlers v2, con DB y correo simulados',async()=>{
 const codes=[],mails=[]
 const db={
  rpc:async(name)=>({data:name==='terreno_crear_sesion_v2'?true:{allowed:true,retry_after:0}}),
  from(table){
   const filters={};let mode='select',value
   const q={select(){return q},eq(k,v){filters[k]=v;return q},gte(){return q},limit(){return q},
    single:async()=>({data:table==='users'?{email:'qa@example.invalid',initials:'QA'}:null,error:null}),
    maybeSingle:async()=>({data:null,error:null}),
    order:async()=>({data:codes.filter(r=>Object.entries(filters).every(([k,v])=>r[k]===v)),error:null}),
    insert(v){mode='insert';value=v;return q},delete(){mode='delete';return q},
    then(resolve){if(mode==='insert')codes.push(JSON.parse(JSON.stringify(value)));return Promise.resolve({data:null,error:null}).then(resolve)}
   };return q
  }
 }
 const send=async(url,init)=>{assert.equal(url,'https://api.resend.com/emails');mails.push(JSON.parse(init.body));return new Response(JSON.stringify({id:'fake-message-id'}),{status:200})}
 const request=await load('request-daily-code-v2',db,send)
 const verify=await load('verify-daily-code-v2',db,send)
 const sent=await request(req({userId:A}));assert.equal(sent.status,200,await sent.clone().text());assert.equal(mails.length,1);assert.equal(codes.length,1)
 const code=String(mails[0].text||'').match(/\b\d{6}\b/)?.[0];assert.ok(code,'mock email contains 6 digit code')
 assert.notEqual(codes[0].code_hash,code)
 const wrong=code==='000000'?'000001':'000000'
 assert.equal((await verify(req({user_id:A,code:wrong}))).status,401)
 const response=await verify(req({user_id:A,code}));assert.equal(response.status,200,await response.clone().text())
 const result=await response.json();assert.equal(result.user_id,A);assert.equal(result.ok,true);assert.match(result.access_token,/^v2[.][a-f0-9]{64}$/)
})

test('HMAC OTP vincula código a usuario y fecha y elimina sesgo de módulo',async()=>{
 const secret='qa-secret',code='123456',day='2026-12-07'
 const h=await hashCodigoV2(secret,A,day,code)
 assert.match(h,/^[a-f0-9]{64}$/)
 assert.equal(h,await hashCodigoV2(secret,A,day,code))
 assert.notEqual(h,await hashCodigoV2(secret,'10000000-0000-4000-8000-000000000002',day,code))
 assert.notEqual(h,await hashCodigoV2(secret,A,'2026-12-08',code))
 let n=0
 assert.equal(codigoAleatorioV2(bytes=>{bytes[0]=n++===0?4294967295:42}),'000042')
 assert.equal(n,2)
})
test('OTP rechaza cuerpo excesivo, tipos y JSON incorrecto antes de consultas',async()=>{
 let calls=0
 const db={rpc:async()=>{calls++;throw Error('unexpected')},from(){calls++;throw Error('unexpected')}}
 const send=async()=>{calls++;throw Error('unexpected')}
 for(const slug of ['request-daily-code-v2','verify-daily-code-v2']){
  const h=await load(slug,db,send)
  assert.equal((await h(req({userId:A,extra:'a'.repeat(2000)}))).status,413)
  assert.equal((await h(new Request(origin+'/api',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:'{'}))).status,400)
  assert.equal((await h(new Request(origin+'/api',{method:'POST',headers:{Origin:origin,'Content-Type':'text/plain'},body:'{}'}))).status,415)
  assert.equal((await h(req({userId:42,code:42}))).status,400)
 }
 assert.equal(calls,0)
})

test('OTP en modo ingreso confiable rechaza llamadas directas y firmas alteradas',async()=>{
 const secret='qa-secret-32-characters-only-for-testing',slug='request-daily-code-v2',body={userId:A}
 const calls=[]
 const db={rpc:async(name,args)=>{calls.push(args);return {data:{allowed:false,retry_after:120}}}}
 const handler=await load(slug,db,async()=>{}, {TERRENO_TRUSTED_INGRESS:'true',TERRENO_INGRESS_SECRET:secret})
 const signed=await firmarIngreso(secret,'203.0.113.8',slug,body)
 const send=(b,h)=>handler(new Request(origin+'/api',{method:'POST',headers:{'Content-Type':'application/json',...h},body:JSON.stringify(b)}))
 assert.equal((await send(body,{'CF-Connecting-IP':'203.0.113.8'})).status,403)
 assert.equal((await send({userId:'20000000-0000-4000-8000-000000000002'},signed)).status,403)
 assert.equal(calls.length,0)
 assert.equal((await send(body,signed)).status,429)
 assert.equal(calls[0].p_ip_hash,signed['X-Terreno-Bucket'])
 assert.ok(!JSON.stringify(calls).includes('203.0.113.8'))
 const expired=await firmarIngreso(secret,'203.0.113.8',slug,body,Date.now()-120000)
 assert.equal((await send(body,expired)).status,403)
})
