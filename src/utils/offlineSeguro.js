const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export function prepararOperacionOffline(op,actor,crearId=()=>crypto.randomUUID()){
  if(!uuid.test(String(actor||'')))throw Error('Identidad de sesión requerida')
  const filas=op.tipo==='guardarRegistro'?[op.payload]:op.tipo==='guardarLote'?op.payload?.filas:null
  if(!Array.isArray(filas)||!filas.length)throw Error('Operación offline inválida')
  return {...op,propietario:actor,operacion_id:crearId()}
}
export function evaluarPendiente(op,actor){
  if(!uuid.test(String(actor||'')))return {estado:'sesion_requerida'}
  if(!uuid.test(String(op.propietario||''))||!uuid.test(String(op.operacion_id||'')))return {estado:'revision_legacy'}
  if(op.propietario!==actor)return {estado:'otro_usuario'}
  const filas=op.tipo==='guardarRegistro'?[op.payload]:op.tipo==='guardarLote'?op.payload?.filas:null
  if(!Array.isArray(filas)||!filas.length||filas.some(f=>!uuid.test(String(f?.carga_id||''))))return {estado:'revision_carga'}
  return {estado:'listo',payload:{propietario:actor,operacion_id:op.operacion_id,filas}}
}
export async function sincronizarOperacionSegura(op,actor,send){
  const evaluacion=evaluarPendiente(op,actor)
  if(evaluacion.estado!=='listo')return evaluacion
  const r=await send('replay_offline',evaluacion.payload)
  if(!r || r.resultado?.count!==evaluacion.payload.filas.length || typeof r.reutilizado!=='boolean')throw Error('Confirmación de sincronización incompleta')
  return {estado:'confirmado',reutilizado:r.reutilizado}
}
