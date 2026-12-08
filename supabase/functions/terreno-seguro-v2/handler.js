import {leerJsonLimitado} from '../_shared/solicitud-v2.js'
// Candidate only; production functions are unchanged.
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const insertFields = new Set(['id_notificacion','fecha_certificacion','hora','codigo','observacion','comentarios','es_no_urbana','geolocalizacion_fuente','latitud','longitud','codigo_lote','carga_id','rit','año'])
const updateFields = new Set(['codigo','hora','observacion','comentarios','es_no_urbana','codigo_lote'])
const object = v => !!v && typeof v === 'object' && !Array.isArray(v)
const only = (obj, keys) => object(obj) && Object.keys(obj).every(k => keys.has(k))
const idOk = id => Number.isSafeInteger(id) && id > 0
const hasText = (v,n=4096) => typeof v === 'string' && v.trim().length>0 && v.length<=n

const horaOk=v=>typeof v==='string'&&/^([01][0-9]|2[0-3])[0-5][0-9]$/.test(v)
const textOk=(v,n)=>typeof v==='string'&&v.length<=n&&!v.includes('\u0000')
const opcionalTexto=(v,n)=>v==null||textOk(v,n)
const coordOk=(v,n)=>v==null||(typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=n)
const uuidOk=v=>typeof v==='string'&&uuid.test(v)
const anioOk=v=>v==null||(typeof v==='number'&&Number.isInteger(v)&&v>=1&&v<=9999)||(typeof v==='string'&&/^\d{1,4}$/.test(v)&&Number(v)>0)
const fechaOk = v => typeof v==='string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10)===v

export function validateAction(body) {
  if (!object(body) || !only(body,new Set(['action','payload'])) || !object(body.payload)) return null
  const p=body.payload
  switch(body.action){
    case 'obtener_manual':
      if (!only(p,new Set(['id','formato','descargar'])) || !['terreno','carabineros','celular'].includes(p.id) || !['pdf','docx'].includes(p.formato) || (p.id==='celular' && p.formato!=='pdf') || ('descargar' in p && typeof p.descargar!=='boolean')) return null
      return {action:body.action,payload:p}
    case 'recuperar_reporte':
    case 'consultar_carga_id':
      if (!only(p,new Set(['carga_id'])) || !uuid.test(String(p.carga_id||''))) return null
      return {action:body.action,payload:p}
    case 'existe_notificacion':
      if (!only(p,new Set(['fecha','id_notificacion'])) || !fechaOk(p.fecha) || !hasText(p.id_notificacion,128)) return null
      return {action:body.action,payload:p}
    case 'consultar_registros':
    case 'consultar_cargas':
      if (!only(p,new Set(['inicio','fin','offset','limit',...(body.action==='consultar_registros'?['carga_id']:[])])) || !fechaOk(p.inicio) || !fechaOk(p.fin) || p.fin<p.inicio || Date.parse(p.fin)-Date.parse(p.inicio)>366*86400000 || !Number.isInteger(p.offset) || p.offset<0 || p.offset>1000000 || !Number.isInteger(p.limit) || p.limit<1 || p.limit>500 || (p.carga_id!=null && !uuid.test(String(p.carga_id)))) return null
      return {action:body.action,payload:p}
    case 'replay_offline':
      if (!only(p,new Set(['propietario','operacion_id','filas','asignar_carga'])) || !uuid.test(String(p.propietario||'')) || !uuid.test(String(p.operacion_id||''))) return null
      if(p.asignar_carga===true){
        if(!Array.isArray(p.filas)||!p.filas.length||p.filas.length>500||!fechaOk(p.filas[0]?.fecha_certificacion)||!p.filas.every(f=>object(f)&&f.carga_id==null&&f.fecha_certificacion===p.filas[0].fecha_certificacion))return null
        // Validate the same fields with a placeholder UUID; actual assignment occurs in PostgreSQL.
        if(!validateAction({action:'insertar',payload:{filas:p.filas.map(f=>({...f,carga_id:p.operacion_id}))}}))return null
      } else if('asignar_carga' in p || !validateAction({action:'insertar',payload:{filas:p.filas}}))return null
      return {action:body.action,payload:p}
    case 'listar_reportes':
    case 'crear_carga':
      if (!only(p,new Set(['fecha'])) || !fechaOk(p.fecha)) return null
      return {action:body.action,payload:p}
    case 'cerrar_carga':
      if (!only(p,new Set(['fecha','carga_id'])) || !fechaOk(p.fecha) || !uuid.test(String(p.carga_id||''))) return null
      return {action:body.action,payload:p}
    case 'insertar':
      if (!only(p,new Set(['filas'])) || !Array.isArray(p.filas) || !p.filas.length || p.filas.length>500) return null
      if (!p.filas.every(f=>only(f,insertFields) && uuidOk(f.carga_id) && fechaOk(f.fecha_certificacion) && horaOk(f.hora) && hasText(f.codigo,32) && textOk(f.codigo,32) && typeof f.es_no_urbana==='boolean' && textOk(f.observacion,8192) && opcionalTexto(f.comentarios,8192) && opcionalTexto(f.id_notificacion,128) && opcionalTexto(f.rit,20) && anioOk(f.año) && opcionalTexto(f.codigo_lote,256) && opcionalTexto(f.geolocalizacion_fuente,128) && coordOk(f.latitud,90) && coordOk(f.longitud,180))) return null
      return {action:body.action,payload:p}
    case 'actualizar':
      if (!only(p,new Set(['id','cambios'])) || !idOk(p.id) || !only(p.cambios,updateFields) || Object.keys(p.cambios).length!==updateFields.size || !hasText(p.cambios.codigo,32) || !horaOk(p.cambios.hora) || typeof p.cambios.es_no_urbana!=='boolean' || !textOk(p.cambios.observacion,8192) || !textOk(p.cambios.comentarios,8192) || !opcionalTexto(p.cambios.codigo_lote,256) || !textOk(p.cambios.codigo,32)) return null
      return {action:body.action,payload:p}
    case 'eliminar':
      if (!only(p,new Set(['id','motivo'])) || !idOk(p.id) || !hasText(p.motivo,1000)) return null
      return {action:body.action,payload:{id:p.id,motivo:p.motivo.trim()}}
    default: return null
  }
}

export const rpcForAction = action => ['crear_carga','cerrar_carga','listar_reportes','recuperar_reporte'].includes(action) ? 'terreno_carga_v2' : ['consultar_registros','consultar_cargas','consultar_carga_id','existe_notificacion'].includes(action) ? 'terreno_consulta_v2' : action==='replay_offline' ? 'terreno_replay_v2' : 'terreno_mutacion_v2'

export function createHandler({verifySession,execute,origins=/** @type {string[]} */ ([])}) {
  return async request=>{
    const origin=request.headers.get('Origin')
    const headers={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin','Access-Control-Allow-Headers':'authorization,content-type,apikey,x-client-info','Access-Control-Allow-Methods':'POST,OPTIONS'}
    if(origin && origins.includes(origin)) headers['Access-Control-Allow-Origin']=origin
    const reply=(status,body)=>new Response(body===null?null:JSON.stringify(body),{status,headers})
    if(origin && !origins.includes(origin)) return reply(403,{ok:false,error:'Origen no permitido'})
    if(request.method==='OPTIONS') return reply(204,null)
    if(request.method!=='POST') return reply(405,{ok:false,error:'Método no permitido'})
    const bearer=request.headers.get('Authorization')||''
    if(!/^Bearer [^\s]{1,4096}$/i.test(bearer)) return reply(401,{ok:false,error:'Sesión requerida'})
    let session
    try { session=await verifySession(bearer) } catch { return reply(503,{ok:false,error:'No se pudo validar la sesión'}) }
    if(!session?.ok || !uuid.test(String(session.user_id||'')) || !Number.isFinite(Date.parse(session.session_expires_at)) || Date.parse(session.session_expires_at)<=Date.now()) return reply(401,{ok:false,error:'Sesión inválida o expirada'})
    const parsed=await leerJsonLimitado(request,1_000_000)
    if(parsed.status!==200)return reply(parsed.status,{ok:false,error:parsed.status===413?'Solicitud demasiado grande':parsed.status===415?'Formato no permitido':'Solicitud inválida'})
    const command=validateAction(parsed.body)
    if(!command)return reply(400,{ok:false,error:'Operación o campos inválidos'})
    if(command.action==='replay_offline' && command.payload.propietario!==session.user_id) return reply(403,{ok:false,error:'Operación de otro usuario'})
    try {
      const {data,error}=await execute(session.user_id,command.action,command.payload)
      if(error){
        const status=error.code==='42501'?403:error.code==='P0002'?404:error.code==='23505'?409:['22023','22001','22003','22007','22008','22P02','23502','23514'].includes(error.code)?400:500
        return reply(status,{ok:false,error:status===403?'Operación no autorizada':status===404?'Registro o carga no disponible':status===409?'Registro duplicado':status===400?'Datos inválidos':'No se pudo completar la operación',code:status===500?'INTERNAL':error.code})
      }
      return reply(200,{ok:true,data})
    } catch { return reply(503,{ok:false,error:'Servicio no disponible'}) }
  }
}
