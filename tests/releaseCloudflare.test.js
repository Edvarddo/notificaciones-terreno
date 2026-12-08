import test from 'node:test'
import assert from 'node:assert/strict'
import {validarConfigCandidata} from '../scripts/validar-config-candidata.js'
import {onRequest} from '../functions/api/secure-auth/[action].js'
import {verificarIngreso} from '../supabase/functions/_shared/ingreso-otp-v2.js'
const prod='https://xshskpzrkiieyfowalxz.supabase.co',stage='https://gcndfffiazqkmckcrcue.supabase.co'
const origin='https://notificaciones-terreno.pages.dev',slug='request-daily-code-v2'
const build=base=>({CF_PAGES:'1',CF_PAGES_BRANCH:'seguridad-backend',VITE_PREVIEW_ENV:'true',VITE_TERRENO_SECURE_API:'true',VITE_TERRENO_TRUSTED_INGRESS:'true',VITE_SUPABASE_URL:base,VITE_SUPABASE_KEY:'sb_publishable_synthetic',VITE_TERRENO_SECURE_URL:base+'/functions/v1/terreno-seguro-v2',VITE_ACCESS_USERS_URL:base+'/functions/v1/get-access-users-v2',VITE_ADMIN_USERS_URL:base+'/functions/v1/admin-users-v2',VITE_VALIDATE_ACCESS_SESSION_URL:base+'/functions/v1/validate-access-session-v2',VITE_REQUEST_DAILY_CODE_URL:'/api/secure-auth/request-daily-code-v2',VITE_VERIFY_DAILY_CODE_URL:'/api/secure-auth/verify-daily-code-v2'})
const release={...build(prod),CF_PAGES_BRANCH:'main',TERRENO_RELEASE_APPROVED:'true',TERRENO_PUBLIC_ORIGIN:origin,VITE_PREVIEW_ENV:'false'}
test('release Cloudflare exige main, autorización, destino y origen productivo exactos',()=>{
 assert.doesNotThrow(()=>validarConfigCandidata(build(stage)))
 assert.doesNotThrow(()=>validarConfigCandidata(release))
 for(const patch of [{TERRENO_RELEASE_APPROVED:'false'},{CF_PAGES_BRANCH:'seguridad-backend'},{CF_PAGES:'0'},{VITE_PREVIEW_ENV:'true'},{VITE_TERRENO_TRUSTED_INGRESS:'false'},{TERRENO_PUBLIC_ORIGIN:'https://other.pages.dev'},{VITE_ADMIN_USERS_URL:''},{VITE_TERRENO_SECURE_API:'false'}])assert.throws(()=>validarConfigCandidata({...release,...patch}))
 assert.throws(()=>validarConfigCandidata(build(prod)))
 assert.throws(()=>validarConfigCandidata({...build(stage),CF_PAGES_BRANCH:'main'}))
 assert.throws(()=>validarConfigCandidata({...build(stage),TERRENO_RELEASE_APPROVED:'true'}))
})
test('proxy release firma solo para producción aprobada en dominio canónico',async t=>{
 const secret='synthetic-release-test-secret-not-real',body={userId:'10000000-0000-4000-8000-000000000001'}
 const env={...release,TERRENO_TRUSTED_INGRESS:'true',TERRENO_RELEASE_SUPABASE_URL:prod,TERRENO_INGRESS_SECRET:secret}
 let calls=0
 t.mock.method(globalThis,'fetch',async(url,init)=>{
  calls++;assert.equal(url,prod+'/functions/v1/'+slug)
  const req=new Request(url,init)
  assert.equal((await verificarIngreso(req,{required:true,secret,slug,body})).ok,true)
  return Response.json({ok:false,error:'Solicitud inválida'},{status:400})
 })
 const call=(host=origin,patch={})=>{
  const request=new Request(host+'/api/secure-auth/'+slug,{method:'POST',headers:{Origin:host,'Content-Type':'application/json','CF-Connecting-IP':'203.0.113.8'},body:JSON.stringify(body)})
  Object.defineProperty(request,'cf',{value:{colo:'QA'}})
  return onRequest({request,params:{action:slug},env:{...env,...patch}})
 }
 assert.equal((await call('https://abc.notificaciones-terreno.pages.dev')).status,503)
 assert.equal((await call(origin,{TERRENO_RELEASE_APPROVED:'false'})).status,503)
 assert.equal((await call(origin,{TERRENO_RELEASE_SUPABASE_URL:stage})).status,503)
 assert.equal((await call(origin,{VITE_SUPABASE_URL:stage})).status,503)
 assert.equal(calls,0)
 assert.equal((await call()).status,400)
 assert.equal(calls,1)
})
