import {firmarIngreso,normalizarIP} from '../../../supabase/functions/_shared/ingreso-otp-v2.js'
import {leerJsonLimitado} from '../../../supabase/functions/_shared/solicitud-v2.js'
const allowed=new Set(['request-daily-code-v2','verify-daily-code-v2'])
const json=(status,error)=>Response.json({ok:false,error},{status,headers:{'Cache-Control':'no-store'}})
export async function onRequest({request,params,env}){
 const slug=params.action
 const origin=new URL(request.url).origin
 if(env.VITE_TERRENO_SECURE_API!=='true'||env.TERRENO_TRUSTED_INGRESS!=='true'||!allowed.has(slug))return json(404,'No disponible')
 if(request.method!=='POST')return json(405,'Método no permitido')
 if(request.headers.get('Origin')!==new URL(request.url).origin)return json(403,'Origen no permitido')
 // Only use the platform-supplied header on actual Cloudflare requests, never X-Forwarded-For.
 // Same-zone Worker subrequests can manipulate client IP; reject Worker-originated traffic.
 const ip=request.headers.get('CF-Connecting-IP')
 if(!request.cf||request.headers.has('CF-Worker')||!normalizarIP(ip))return json(403,'Ingreso no autorizado')
 // A production release cannot be used from deployment aliases, previews, or another host.
 const production='https://xshskpzrkiieyfowalxz.supabase.co'
 const staging='https://gcndfffiazqkmckcrcue.supabase.co'
 const liveOrigin='https://notificaciones-terreno.pages.dev'
 let base
 try{
  if(env.TERRENO_RELEASE_APPROVED==='true'){
   if(origin!==liveOrigin||env.TERRENO_PUBLIC_ORIGIN!==liveOrigin||env.TERRENO_RELEASE_SUPABASE_URL!==production||env.VITE_SUPABASE_URL!==production)return json(503,'Ingreso no configurado')
   base=new URL(production)
  }else{
   if(origin===liveOrigin||env.TERRENO_RELEASE_SUPABASE_URL||env.TERRENO_STAGING_SUPABASE_URL!==staging||env.VITE_SUPABASE_URL!==staging)return json(503,'Ingreso no configurado')
   base=new URL(staging)
  }
 }catch{return json(503,'Ingreso no configurado')}
 const parsed=await leerJsonLimitado(request,1024)
 if(parsed.status!==200)return json(parsed.status,'Solicitud inválida')
 // Never expose exception messages, request contents, signing material or IPs.
 const failure=(phase,upstreamStatus)=>{
  console.warn(JSON.stringify({event:'terreno.ingress.v2',phase,...(upstreamStatus?{upstream_status:upstreamStatus}:{})}))
  return Response.json({ok:false,error:'Servicio de acceso no disponible'},{status:503,headers:{'Cache-Control':'no-store','X-Terreno-Ingress-Stage':phase}})
 }
 let phase='sign'
 let timer
 try{
  const headers=await firmarIngreso(env.TERRENO_INGRESS_SECRET,ip,slug,parsed.body)
  phase='fetch'
  const controller=new AbortController()
  timer=setTimeout(()=>controller.abort(),15000)
  // Manual redirects never forward the signed request to an unvalidated host.
  const response=await fetch(base.origin+'/functions/v1/'+slug,{method:'POST',redirect:'manual',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(parsed.body),signal:controller.signal})
  if(response.status>=300&&response.status<400)return failure('upstream_redirect',response.status)
  phase='decode'
  const result=await response.json().catch(()=>null)
  if(!result||typeof result!=='object'||Array.isArray(result))return failure('upstream_response',response.status)
  const out=new Headers({'Cache-Control':'no-store','Content-Type':'application/json'})
  for(const name of ['Retry-After','X-Request-Id'])if(response.headers.has(name))out.set(name,response.headers.get(name))
  return new Response(JSON.stringify(result),{status:response.status,headers:out})
 }catch{return failure(phase)}
 finally{if(timer!==undefined)clearTimeout(timer)}
}
