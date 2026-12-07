import test from 'node:test'
import assert from 'node:assert/strict'
import {validarConfigCandidata} from '../scripts/validar-config-candidata.js'
import {onRequest} from '../functions/api/preview-auth/[action].js'
const base='https://qa.invalid'
const env={VITE_TERRENO_SECURE_API:'true',VITE_SUPABASE_URL:base,VITE_SUPABASE_KEY:'test-key-not-for-production',VITE_TERRENO_SECURE_URL:base+'/functions/v1/terreno-seguro-v2',VITE_ACCESS_USERS_URL:base+'/functions/v1/get-access-users-v2'}
test('build v2 exige destino aislado y rutas compatibles; legado no cambia',()=>{
 assert.doesNotThrow(()=>validarConfigCandidata(env))
 assert.doesNotThrow(()=>validarConfigCandidata({VITE_TERRENO_SECURE_API:'false'}))
 for(const patch of [
  {VITE_SUPABASE_URL:'https://xshskpzrkiieyfowalxz.supabase.co'},
  {VITE_SUPABASE_KEY:'sb_secret_not-a-real-secret'},
  {VITE_SUPABASE_KEY:'x.'+Buffer.from(JSON.stringify({role:'service_role'})).toString('base64url')+'.x'},
  {VITE_VERIFY_DAILY_CODE_URL:base+'/functions/v1/verify-daily-code'},
  {VITE_ADMIN_USERS_URL:'/api/preview-auth/admin-users'},
  {VITE_TERRENO_SECURE_URL:'https://other.invalid/functions/v1/terreno-seguro-v2'},
  {VITE_ACCESS_USERS_URL:''},{VITE_SUPABASE_URL:'http://qa.invalid'},
  {PREVIEW_AUTH_PROXY:'true'},{VITE_FINALIZAR_CARGA_URL:base+'/functions/v1/finalizar-carga'}
 ])assert.throws(()=>validarConfigCandidata({...env,...patch}),/Configuración candidata insegura/)
})
test('proxy legado bloqueado cuando candidato v2 está habilitado',async()=>{
 const r=await onRequest({request:new Request('https://qa.invalid/api/preview-auth/request-daily-code',{method:'POST'}),params:{action:'request-daily-code'},env:{VITE_TERRENO_SECURE_API:'true',PREVIEW_AUTH_PROXY:'true'}})
 assert.equal(r.status,404)
})

test('modo de ingreso de confianza obliga a pasar ambos endpoints OTP por el proxy nuevo',()=>{
 const trusted={...env,VITE_TERRENO_TRUSTED_INGRESS:'true',VITE_REQUEST_DAILY_CODE_URL:'/api/secure-auth/request-daily-code-v2',VITE_VERIFY_DAILY_CODE_URL:'/api/secure-auth/verify-daily-code-v2'}
 assert.doesNotThrow(()=>validarConfigCandidata(trusted))
 assert.throws(()=>validarConfigCandidata({...trusted,VITE_VERIFY_DAILY_CODE_URL:base+'/functions/v1/verify-daily-code-v2'}))
})
