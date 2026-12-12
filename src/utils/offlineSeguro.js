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
export const esConflictoDuplicado = error => error?.code==='23505' || /registro duplicado|duplicate key|unique constraint/i.test(String(error?.message||''))
export const esPendienteEnConflicto = op => op?.lastErrorCode==='23505' || esConflictoDuplicado({message:op?.lastError})
// Compare only rows in the same bound load/date. Do not overwrite server data.
export function compararRegistrosPendientes(filas,guardados){
  const campos=['hora','codigo','observacion','comentarios','es_no_urbana','geolocalizacion_fuente','latitud','longitud','rit','año']
  const normalizar=(v,k)=>k==='comentarios'?(v??''):v??null
  if(!Array.isArray(filas)||!filas.length||filas.some(f=>!f.id_notificacion||!f.carga_id))return {completo:false,detalles:[]}
  const ids=new Set()
  const detalles=filas.map(f=>{
    const clave=JSON.stringify([f.id_notificacion,f.fecha_certificacion,f.carga_id])
    const coincidencias=guardados.filter(g=>g.id_notificacion===f.id_notificacion&&g.fecha_certificacion===f.fecha_certificacion&&g.carga_id===f.carga_id)
    const g=coincidencias.length===1&&!ids.has(clave)?coincidencias[0]:null
    ids.add(clave)
    return {id:f.id_notificacion,guardado:!!g,campos:g?campos.filter(k=>normalizar(f[k],k)!==normalizar(g[k],k)):[],lote:g?.codigo_lote??null,huella:g?JSON.stringify([g.id,g.codigo_lote,...campos.map(k=>normalizar(g[k],k))]):null}
  })
  // A regenerated lot UUID is not evidence of a new notification. But the grouping must match.
  const agrupacion=filas.every((f,i)=>filas.every((otro,j)=>(f.codigo_lote===otro.codigo_lote)===(detalles[i].lote===detalles[j].lote)))
  const completo=detalles.every(d=>d.guardado)
  return {completo,identico:completo&&agrupacion&&detalles.every(d=>!d.campos.length),detalles}
}
export async function sincronizarOperacionSegura(op,actor,send,consultar){
  const evaluacion=evaluarPendiente(op,actor)
  if(evaluacion.estado!=='listo')return evaluacion
  let r
  try{r=await send('replay_offline',evaluacion.payload)}
  catch(error){
    if(!esConflictoDuplicado(error)||!consultar)throw error
    // A duplicate is only resolved automatically when every row is confirmed equivalent.
    // Unbound loads, missing rows and material differences remain pending for explicit review.
    const filas=evaluacion.payload.filas
    if(filas.every(f=>f.carga_id&&f.carga_id===filas[0].carga_id&&f.fecha_certificacion===filas[0].fecha_certificacion)){
      try{
        const guardados=await consultar(filas[0].fecha_certificacion,filas[0].carga_id)
        if(compararRegistrosPendientes(filas,guardados).identico)return {estado:'confirmado',reutilizado:true,conciliado:true}
      }catch{/* Preserve the original conflict, including its error code. */}
    }
    throw error
  }
  if(!r || r.resultado?.count!==evaluacion.payload.filas.length || typeof r.reutilizado!=='boolean')throw Error('Confirmación de sincronización incompleta')
  return {estado:'confirmado',reutilizado:r.reutilizado}
}


// Persist the same request before any network send. A lost response never creates a second UUID.
export async function registrarConRecibo(op,actor,{persist,remove,update,send,crearId,consultar}){
 const pendiente=prepararOperacionOffline(op,actor,crearId)
 const localId=await persist(pendiente)
 let confirmado
 try{confirmado=await sincronizarOperacionSegura(pendiente,actor,send,consultar)}
 catch(error){
  await update(localId,{lastError:String(error?.message||'Respuesta no confirmada'),lastErrorCode:esConflictoDuplicado(error)?'23505':null,lastTriedAt:Date.now()}).catch(()=>{})
  return {estado:'pendiente',error:String(error?.message||'Respuesta no confirmada')}
 }
 if(confirmado.estado!=='confirmado')return {estado:'pendiente',error:confirmado.estado}
 try{await remove(localId)}catch{
  // The server has committed. Keep local receipt for safe reconciliation.
  return {estado:'confirmado',limpiezaPendiente:true}
 }
 return confirmado
}
