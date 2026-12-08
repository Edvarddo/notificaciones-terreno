const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export function prepararOperacionOffline(op,actor,crearId=()=>crypto.randomUUID()){
  if(!uuid.test(String(actor||'')))throw Error('Identidad de sesión requerida')
  const filas=op.tipo==='guardarRegistro'?[op.payload]:op.tipo==='guardarLote'?op.payload?.filas:null
  if(!Array.isArray(filas)||!filas.length)throw Error('Operación offline inválida')
  return {...op,propietario:actor,operacion_id:crearId()}
}
const filasDe=op=>op.tipo==='guardarRegistro'?[op.payload]:op.tipo==='guardarLote'?op.payload?.filas:null
const fechaValida=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v
export function fechaAsignable(op,actor){
 if(!uuid.test(String(actor||''))||op.propietario!==actor||!uuid.test(String(op.operacion_id||'')))return null
 const filas=filasDe(op)
 const fecha=filas?.[0]?.fecha_certificacion
 return Array.isArray(filas)&&filas.length>0&&filas.length<=500&&fechaValida(fecha)&&filas.every(f=>f?.carga_id==null&&f.fecha_certificacion===fecha)?fecha:null
}
// Only same-day operations without a previously bound load may be assigned automatically.
export const fechaActualChile=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
export function puedeAsignarAutomaticamente(op,actor,hoy=fechaActualChile()){
 return fechaAsignable(op,actor)===hoy
}
export function evaluarPendiente(op,actor){
  if(!uuid.test(String(actor||'')))return {estado:'sesion_requerida'}
  if(!uuid.test(String(op.propietario||''))||!uuid.test(String(op.operacion_id||'')))return {estado:'revision_legacy'}
  if(op.propietario!==actor)return {estado:'otro_usuario'}
  const filas=op.tipo==='guardarRegistro'?[op.payload]:op.tipo==='guardarLote'?op.payload?.filas:null
  if(!Array.isArray(filas)||!filas.length)return {estado:'revision_carga'}
  if(filas.some(f=>!uuid.test(String(f?.carga_id||'')))){
    if(!fechaAsignable(op,actor)||op.asignar_carga!==true)return {estado:'revision_carga'}
    return {estado:'listo',payload:{propietario:actor,operacion_id:op.operacion_id,filas,asignar_carga:true}}
  }
  return {estado:'listo',payload:{propietario:actor,operacion_id:op.operacion_id,filas}}
}
export async function sincronizarOperacionSegura(op,actor,send){
  const evaluacion=evaluarPendiente(op,actor)
  if(evaluacion.estado!=='listo')return evaluacion
  const r=await send('replay_offline',evaluacion.payload)
  if(!r || r.resultado?.count!==evaluacion.payload.filas.length || typeof r.reutilizado!=='boolean')throw Error('Confirmación de sincronización incompleta')
  return {estado:'confirmado',reutilizado:r.reutilizado}
}


// Persist the same request before any network send. A lost response never creates a second UUID.
export async function registrarConRecibo(op,actor,{persist,remove,update,send,crearId}){
 const pendiente=prepararOperacionOffline(op,actor,crearId)
 const localId=await persist(pendiente)
 let confirmado
 try{confirmado=await sincronizarOperacionSegura(pendiente,actor,send)}
 catch(error){
  await update(localId,{lastError:String(error?.message||'Respuesta no confirmada'),lastTriedAt:Date.now()}).catch(()=>{})
  return {estado:'pendiente',error:String(error?.message||'Respuesta no confirmada')}
 }
 if(confirmado.estado!=='confirmado')return {estado:'pendiente',error:confirmado.estado}
 try{await remove(localId)}catch{
  // The server has committed. Keep local receipt for safe reconciliation.
  return {estado:'confirmado',limpiezaPendiente:true}
 }
 return confirmado
}
