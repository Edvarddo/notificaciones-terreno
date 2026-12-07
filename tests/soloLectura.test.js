import test from 'node:test'
import assert from 'node:assert/strict'
import { crearFetchSoloLectura } from '../src/utils/soloLectura.js'
import { onRequest } from '../functions/api/preview-auth/[action].js'

test('cliente de consulta deja pasar GET/HEAD y bloquea escritura y RPC', async()=>{
  const llamadas=[]
  const fetch=crearFetchSoloLectura(async (input,init)=>{llamadas.push([input,init]);return new Response('ok')})
  for(const method of ['POST','PATCH','PUT','DELETE']) assert.equal((await fetch('https://example.invalid/rest/v1/test',{method})).status,403)
  assert.equal((await fetch(new Request('https://example.invalid',{method:'POST'}))).status,403)
  assert.equal((await fetch('https://example.invalid')).status,200)
  assert.equal((await fetch('https://example.invalid',{method:'HEAD'})).status,200)
  assert.equal(llamadas.length,2)
})
test('proxy de consulta rechaza cierre, solicitud de código y cambios administrativos',async()=>{
  const url='https://example.invalid/api/preview-auth/'
  const env={VITE_PREVIEW_READ_ONLY:'true'}
  const req=(action,body,origin='https://example.invalid')=>({env,params:{action},request:new Request(url+action,{method:'POST',headers:{Origin:origin,Authorization:'Bearer dummy'},body:JSON.stringify(body)})})
  assert.equal((await onRequest(req('finalizar-carga',{}))).status,404)
  assert.equal((await onRequest(req('request-daily-code',{}))).status,403)
  assert.equal((await onRequest(req('admin-users',{action:'delete'}))).status,403)
  assert.equal((await onRequest(req('validate-access-session',{},'https://other.invalid'))).status,403)
  assert.equal((await onRequest(req('verify-daily-code',{code:'invalid',user_id:'x'}))).status,400)
})


test('proxy normal permite solicitar código sin modificar registros de terreno en la prueba', async (t)=>{
  const original = globalThis.fetch
  const llamadas=[]
  t.mock.method(globalThis,'fetch',async (url,init)=>{
    llamadas.push({url,method:init.method,body:JSON.parse(init.body)})
    return new Response(JSON.stringify({ok:true,message:'Simulado'}),{status:200})
  })
  const url='https://example.invalid/api/preview-auth/request-daily-code'
  const env={PREVIEW_AUTH_PROXY:'true',VITE_PREVIEW_READ_ONLY:'false'}
  const req=(body)=>({env,params:{action:'request-daily-code'},request:new Request(url,{method:'POST',headers:{Origin:'https://example.invalid'},body:JSON.stringify(body)})})
  assert.equal((await onRequest(req({userId:'qa-user'}))).status,200)
  assert.equal((await onRequest(req({}))).status,400)
  assert.deepEqual(llamadas.map(x=>({method:x.method,body:x.body})),[{method:'POST',body:{userId:'qa-user'}}])
  assert.match(llamadas[0].url,/functions\/v1\/request-daily-code$/)
  t.mock.restoreAll()
  assert.equal(globalThis.fetch,original)
})
