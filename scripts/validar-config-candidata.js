// Build-time safety gate for the isolated v2 candidate. No network calls, never prints keys.
const PROD='xshskpzrkiieyfowalxz'
const STAGING='gcndfffiazqkmckcrcue'
const endpoints={
 VITE_TERRENO_SECURE_URL:'terreno-seguro-v2',
 VITE_ACCESS_USERS_URL:'get-access-users-v2',
 VITE_REQUEST_DAILY_CODE_URL:'request-daily-code-v2',
 VITE_VERIFY_DAILY_CODE_URL:'verify-daily-code-v2',
 VITE_VALIDATE_ACCESS_SESSION_URL:'validate-access-session-v2',
 VITE_ADMIN_USERS_URL:'admin-users-v2'
}
function fail(key){throw Error('Configuración candidata insegura o incompleta: '+key)}
export function validarConfigCandidata(env){
 const hosted=env.CF_PAGES==='1'||Boolean(env.CF_PAGES_BRANCH)
 if(env.VITE_TERRENO_SECURE_API!=='true'){
  if(hosted||env.TERRENO_RELEASE_APPROVED==='true'||env.VITE_SUPABASE_URL?.includes(PROD))fail('release requiere backend seguro')
  return
 }
 let base
 try{base=new URL(env.VITE_SUPABASE_URL)}catch{fail('VITE_SUPABASE_URL')}
 const loopback=['127.0.0.1','localhost','[::1]'].includes(base.hostname)
 if((base.protocol!=='https:'&&!(loopback&&base.protocol==='http:'))||base.username||base.password||base.search||base.hash||base.pathname!=='/')fail('VITE_SUPABASE_URL')
 const production=base.hostname===PROD+'.supabase.co'
 if(base.hostname.includes(PROD)&&!production)fail('host producción no exacto')
 if(production||hosted){
  if(base.origin!=='https://'+(production?PROD:STAGING)+'.supabase.co')fail('origen de release no exacto')
  if(env.CF_PAGES!=='1'||env.VITE_TERRENO_TRUSTED_INGRESS!=='true')fail('release Cloudflare protegido')
  if(production&&(env.CF_PAGES_BRANCH!=='main'||env.TERRENO_RELEASE_APPROVED!=='true'||env.TERRENO_PUBLIC_ORIGIN!=='https://notificaciones-terreno.pages.dev'||env.VITE_PREVIEW_ENV==='true'||env.VITE_PREVIEW_READ_ONLY==='true'))fail('autorización de release')
  if(!production&&(env.CF_PAGES_BRANCH!=='seguridad-backend'||env.TERRENO_RELEASE_APPROVED==='true'||env.VITE_PREVIEW_ENV!=='true'))fail('staging independiente')
  for(const variable of Object.keys(endpoints))if(!env[variable])fail(variable)
 }
 if(env.PREVIEW_AUTH_PROXY==='true'||env.VITE_FINALIZAR_CARGA_URL)fail('rutas legadas')
 // Client keys must be publishable, or legacy anon JWT. Never embed a service-role or secret key.
 const key=env.VITE_SUPABASE_KEY||''
 let publicKey=key.startsWith('sb_publishable_')
 if(!publicKey&&key.split('.').length===3){
  try{publicKey=JSON.parse(Buffer.from(key.split('.')[1],'base64url').toString('utf8')).role==='anon'}catch{}
 }
 if(!publicKey&&!(key==='test-key-not-for-production'&&(loopback||base.hostname.endsWith('.invalid'))))fail('VITE_SUPABASE_KEY')
 for(const [variable,slug] of Object.entries(endpoints)){
  const value=env[variable]
  if(env.VITE_TERRENO_TRUSTED_INGRESS==='true'&&['VITE_REQUEST_DAILY_CODE_URL','VITE_VERIFY_DAILY_CODE_URL'].includes(variable)){
   if(value!=='/api/secure-auth/'+slug)fail(variable)
   continue
  }
  if(!value){if(['VITE_TERRENO_SECURE_URL','VITE_ACCESS_USERS_URL'].includes(variable))fail(variable);continue}
  let url
  try{url=new URL(value)}catch{fail(variable)}
  if(url.origin!==base.origin||url.username||url.password||url.search||url.hash||url.pathname!=='/functions/v1/'+slug)fail(variable)
 }
}
