const tokenPattern=/^v2[.][a-f0-9]{64}$/
const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')
export function crearTokenV2(){return 'v2.'+hex(crypto.getRandomValues(new Uint8Array(32)))}
export async function hashTokenV2(token){
 if(typeof token!=='string'||!tokenPattern.test(token))return null
 return hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))))
}
export function bearerToken(request){return /^Bearer ([^ ]+)$/i.exec(request.headers.get('authorization')||'')?.[1]||''}
export async function verificarSesionV2(db,token){
 const hash=await hashTokenV2(token)
 if(!hash)return {ok:false}
 const {data,error}=await db.rpc('terreno_validar_sesion_v2',{p_hash:hash})
 if(error)throw Error('No se pudo validar sesión')
 return data?.ok===true?data:{ok:false}
}
export function responderV2(request,origins,status,data){
 const origin=request.headers.get('origin')
 const headers={'Cache-Control':'no-store','Vary':'Origin','Access-Control-Allow-Headers':'authorization,content-type,apikey,x-client-info','Access-Control-Allow-Methods':'POST,GET,OPTIONS'}
 if(origin&&origins.includes(origin))headers['Access-Control-Allow-Origin']=origin
 if(data!==null)headers['Content-Type']='application/json'
 return new Response(data===null?null:JSON.stringify(data),{status,headers})
}
export const origenPermitido=(req,origins)=>!req.headers.has('origin')||origins.includes(req.headers.get('origin'))
export function createSessionHandler({db,origins=/** @type {string[]} */ ([])}){
 return async req=>{
  const reply=(status,data)=>responderV2(req,origins,status,data)
  if(!origenPermitido(req,origins))return reply(403,{ok:false,error:'Origen no permitido'})
  if(req.method==='OPTIONS')return reply(204,null)
  if(req.method!=='POST')return reply(405,{ok:false,error:'Método no permitido'})
  const token=bearerToken(req)
  const hash=await hashTokenV2(token)
  if(!hash)return reply(401,{ok:false,error:'Sesión requerida'})
  try{
   const raw=await req.text()
   if(raw.length>256)return reply(400,{ok:false,error:'Solicitud inválida'})
   let body
   try{body=raw?JSON.parse(raw):{}}catch{return reply(400,{ok:false,error:'Solicitud inválida'})}
   if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>k!=='action'))return reply(400,{ok:false,error:'Solicitud inválida'})
   const action=body.action||'validate'
   if(action==='logout'){
    const {data,error}=await db.rpc('terreno_revocar_sesion_v2',{p_hash:hash})
    if(error||data!==true)return reply(503,{ok:false,error:'No se pudo revocar la sesión'})
    return reply(200,{ok:true})
   }
   if(action!=='validate')return reply(400,{ok:false,error:'Acción inválida'})
   const session=await verificarSesionV2(db,token)
   return session.ok?reply(200,session):reply(401,{ok:false,error:'Sesión inválida o expirada'})
  }catch{return reply(503,{ok:false,error:'No se pudo verificar la sesión'})}
 }
}
export function createAdminHandler({db,origins=/** @type {string[]} */ ([])}){
 return async req=>{
  const reply=(status,data)=>responderV2(req,origins,status,data)
  if(!origenPermitido(req,origins))return reply(403,{ok:false,error:'Origen no permitido'})
  if(req.method==='OPTIONS')return reply(204,null)
  if(req.method!=='POST')return reply(405,{ok:false,error:'Método no permitido'})
  try{
   const session=await verificarSesionV2(db,bearerToken(req))
   if(!session.ok)return reply(401,{ok:false,error:'Sesión requerida'})
   const raw=await req.text()
   if(raw.length>4096)return reply(413,{ok:false,error:'Solicitud demasiado grande'})
   let body
   try{body=JSON.parse(raw)}catch{return reply(400,{ok:false,error:'Solicitud inválida'})}
   if(!body||typeof body!=='object'||Array.isArray(body))return reply(400,{ok:false,error:'Solicitud inválida'})
   const {action='me',...payload}=body
   const allowed={me:[],list:[],create:['initials','email'],set_active:['id','active'],set_role:['id','role'],diagnostico:[],auditoria:['inicio','fin','tipo','limit','antes_id']}
   if(!Object.hasOwn(allowed,action)||Object.keys(payload).some(k=>!allowed[action].includes(k)))return reply(400,{ok:false,error:'Acción inválida'})
   const {data,error}=await db.rpc(['diagnostico','auditoria'].includes(action)?'terreno_diagnostico_v2':'terreno_admin_v2',{p_actor:session.user_id,p_action:action,p_payload:payload})
   if(error){const status=error.code==='42501'?403:error.code==='23505'?409:error.code==='P0002'?404:['22023','22P02','22001'].includes(error.code)?400:500;return reply(status,{ok:false,error:status===403?'Acceso no autorizado':status===409?'Usuario duplicado':status===400?'Datos inválidos':'No se pudo completar la operación'})}
   return reply(200,data)
  }catch{return reply(503,{ok:false,error:'Servicio no disponible'})}
 }
}
