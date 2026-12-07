import {firmarIngreso,normalizarIP} from '../../../supabase/functions/_shared/ingreso-otp-v2.js'
import {leerJsonLimitado} from '../../../supabase/functions/_shared/solicitud-v2.js'
const allowed=new Set(['request-daily-code-v2','verify-daily-code-v2'])
const json=(status,error)=>Response.json({ok:false,error},{status,headers:{'Cache-Control':'no-store'}})
export async function onRequest({request,params,env}){
 const slug=params.action
 if(env.VITE_TERRENO_SECURE_API!=='true'||env.TERRENO_TRUSTED_INGRESS!=='true'||!allowed.has(slug))return json(404,'No disponible')
 if(request.method!=='POST')return json(405,'Método no permitido')
 if(request.headers.get('Origin')!==new URL(request.url).origin)return json(403,'Origen no permitido')
 // Only use the platform-supplied header on actual Cloudflare requests, never X-Forwarded-For.
 // Same-zone Worker subrequests can manipulate client IP; reject Worker-originated traffic.
 const ip=request.headers.get('CF-Connecting-IP')
 if(!request.cf||request.headers.has('CF-Worker')||!normalizarIP(ip))return json(403,'Ingreso no autorizado')
 let base
 try{base=new URL(env.TERRENO_STAGING_SUPABASE_URL)}catch{return json(503,'Ingreso no configurado')}
 if(base.protocol!=='https:'||base.username||base.password||base.search||base.hash||base.pathname!=='/'||!base.hostname.endsWith('.supabase.co')||base.hostname==='xshskpzrkiieyfowalxz.supabase.co')return json(503,'Ingreso no configurado')
 const parsed=await leerJsonLimitado(request,1024)
 if(parsed.status!==200)return json(parsed.status,'Solicitud inválida')
 try{
  const headers=await firmarIngreso(env.TERRENO_INGRESS_SECRET,ip,slug,parsed.body)
  const response=await fetch(base.origin+'/functions/v1/'+slug,{method:'POST',redirect:'error',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(parsed.body),signal:AbortSignal.timeout(15000)})
  const result=await response.json()
  const out=new Headers({'Cache-Control':'no-store','Content-Type':'application/json'})
  for(const name of ['Retry-After','X-Request-Id'])if(response.headers.has(name))out.set(name,response.headers.get(name))
  return new Response(JSON.stringify(result),{status:response.status,headers:out})
 }catch{return json(503,'Servicio de acceso no disponible')}
}
