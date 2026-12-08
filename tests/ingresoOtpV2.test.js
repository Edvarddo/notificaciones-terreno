import test from 'node:test'
import assert from 'node:assert/strict'
import {onRequest} from '../functions/api/secure-auth/[action].js'
import {verificarIngreso,normalizarIP} from '../supabase/functions/_shared/ingreso-otp-v2.js'
const slug='request-daily-code-v2',body={userId:'10000000-0000-4000-8000-000000000001'},secret='qa-ingress-secret-not-real-32-characters'
const env={VITE_TERRENO_SECURE_API:'true',TERRENO_TRUSTED_INGRESS:'true',TERRENO_STAGING_SUPABASE_URL:'https://gcndfffiazqkmckcrcue.supabase.co',TERRENO_INGRESS_SECRET:secret,VITE_SUPABASE_URL:'https://gcndfffiazqkmckcrcue.supabase.co'}
function incoming({cf=true,headers={}}={}){
 const req=new Request('https://qa.invalid/api/secure-auth/'+slug,{method:'POST',headers:{Origin:'https://qa.invalid','Content-Type':'application/json','CF-Connecting-IP':'203.0.113.8',...headers},body:JSON.stringify(body)})
 if(cf)Object.defineProperty(req,'cf',{value:{colo:'QA'}})
 return req
}
test('proxy candidato firma identidad de red, no reenvía IP ni encabezados del cliente',async t=>{
 let called=0
 t.mock.method(globalThis,'fetch',async(url,init)=>{
  called++;assert.equal(url,env.TERRENO_STAGING_SUPABASE_URL+'/functions/v1/'+slug)
  assert.equal(init.redirect,'manual')
  const upstream=new Request(url,init)
  assert.equal(upstream.headers.get('X-Forwarded-For'),null)
  assert.equal(upstream.headers.get('CF-Connecting-IP'),null)
  const r=await verificarIngreso(upstream,{required:true,secret,slug,body})
  assert.equal(r.ok,true)
  return new Response(JSON.stringify({ok:false,error:'Límite'}),{status:429,headers:{'Retry-After':'60','Set-Cookie':'ignored'}})
 })
 const call=(request,overrides={})=>onRequest({request,params:{action:slug},env:{...env,...overrides}})
 assert.equal((await call(incoming({cf:false}))).status,403)
 assert.equal((await call(incoming({headers:{'CF-Worker':'worker.example'}}))).status,403)
 assert.equal((await call(incoming({headers:{Origin:'https://other.invalid'}}))).status,403)
 assert.equal((await call(incoming(),{TERRENO_STAGING_SUPABASE_URL:'https://xshskpzrkiieyfowalxz.supabase.co'})).status,503)
 assert.equal(called,0)
 const response=await call(incoming({headers:{'X-Forwarded-For':'1.2.3.4','X-Terreno-Signature':'spoofed'}}))
 assert.equal(response.status,429);assert.equal(response.headers.get('Retry-After'),'60');assert.equal(response.headers.get('Set-Cookie'),null)
 assert.equal(called,1)
 assert.equal(normalizarIP('999.1.1.1'),null)
 assert.equal(normalizarIP('2001:0db8::1'),normalizarIP('2001:db8::1'))
})


test('proxy rechaza redirecciones y respuestas no JSON sin revelar datos sensibles',async t=>{
 const call=(overrides={})=>onRequest({request:incoming(),params:{action:slug},env:{...env,...overrides}})
 let response
 let calls=0
 t.mock.method(globalThis,'fetch',async()=>{calls++;return response})
 response=new Response(null,{status:302,headers:{Location:'https://other.invalid'}})
 const redirect=await call()
 assert.equal(redirect.status,503)
 assert.equal(redirect.headers.get('X-Terreno-Ingress-Stage'),'upstream_redirect')
 assert.equal(calls,1)
 response=new Response('<html>contenido no público</html>',{status:502})
 const invalid=await call()
 assert.equal(invalid.status,503)
 assert.equal(invalid.headers.get('X-Terreno-Ingress-Stage'),'upstream_response')
 assert.equal((await invalid.text()).includes('contenido no público'),false)
 const missing=await call({TERRENO_INGRESS_SECRET:undefined})
 assert.equal(missing.status,503)
 assert.equal(missing.headers.get('X-Terreno-Ingress-Stage'),'sign')
 assert.equal(calls,2)
})
