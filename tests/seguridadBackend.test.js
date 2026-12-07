import test from 'node:test'
import assert from 'node:assert/strict'
import { createHandler,validateAction } from '../supabase/functions/terreno-seguro-v2/handler.js'
const actor='12345678-1234-1234-1234-123456789abc'
const other='87654321-1234-1234-1234-123456789abc'
const origin='https://dev.example.invalid'
const valid={action:'eliminar',payload:{id:7,motivo:'Prueba'}}
const session={ok:true,user_id:actor,session_expires_at:new Date(Date.now()+60000).toISOString()}
function req(body=valid,token='Bearer test',options={}){
 return new Request(origin+'/api',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...(token?{Authorization:token}:{}),...options},body:JSON.stringify(body)})
}
function setup(s=session,result={data:{id:7}}){
 const calls=[]
 return {calls,handler:createHandler({origins:[origin],verifySession:async()=>s,execute:async(...a)=>{calls.push(a);return result}})}
}
test('rechaza escritura sin sesión',async()=>{const x=setup();assert.equal((await x.handler(req(valid,null))).status,401);assert.equal(x.calls.length,0)})
test('rechaza sesión inválida o expirada',async()=>{for(const s of [{ok:false},{...session,session_expires_at:'2000-01-01'}]){const x=setup(s);assert.equal((await x.handler(req())).status,401);assert.equal(x.calls.length,0)}})
test('identidad deriva del validador, no del cliente',async()=>{const x=setup();assert.equal((await x.handler(req())).status,200);assert.deepEqual(x.calls,[[actor,'eliminar',{id:7,motivo:'Prueba'}]])})
test('rechaza suplantación por actor en cuerpo o payload',async()=>{const x=setup();for(const b of [{...valid,actor:other},{...valid,payload:{...valid.payload,usuarioId:other}}])assert.equal((await x.handler(req(b))).status,400);assert.equal(x.calls.length,0)})
test('rechaza operación desconocida y motivo vacío',async()=>{const x=setup();for(const b of [{action:'rpc',payload:{}},{action:'eliminar',payload:{id:7,motivo:' '}}])assert.equal((await x.handler(req(b))).status,400);assert.equal(x.calls.length,0)})
test('rechaza campos de carga, identidad e ID manipulados en edición',()=>{for(const k of ['carga_id','user_id','id']) assert.equal(validateAction({action:'actualizar',payload:{id:7,cambios:{[k]:other}}}),null)})
test('lote válido y campos de servidor prohibidos',()=>{const f={carga_id:actor,fecha_certificacion:'2026-12-07',hora:'0900',codigo:'D1',observacion:'.',es_no_urbana:false};assert.ok(validateAction({action:'insertar',payload:{filas:[f]}}));for(const k of ['id','created_at','user_id'])assert.equal(validateAction({action:'insertar',payload:{filas:[{...f,[k]:1}]}}),null)})
test('rechaza lote vacío, excesivo o sin carga',()=>{for(const filas of [[],Array.from({length:501},()=>({})),[{carga_id:null}]])assert.equal(validateAction({action:'insertar',payload:{filas}}),null)})
test('origen rechazado antes de ejecutar',async()=>{const x=setup();assert.equal((await x.handler(req(valid,'Bearer test',{Origin:'https://other.invalid'}))).status,403);assert.equal(x.calls.length,0)})
test('permisos de DB y duplicados se propagan sin filtrar errores internos',async()=>{for(const [code,status] of [['42501',403],['23505',409],['XX000',500]]){const x=setup(session,{error:{code,message:'PRIVATE DETAILS'}});const r=await x.handler(req());assert.equal(r.status,status);assert.ok(!(await r.text()).includes('PRIVATE DETAILS'))}})
test('si el validador falla no se escribe',async()=>{let executed=false;const h=createHandler({origins:[origin],verifySession:async()=>{throw Error('network')},execute:async()=>{executed=true}});assert.equal((await h(req())).status,503);assert.equal(executed,false)})
