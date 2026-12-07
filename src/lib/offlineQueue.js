// Resolve writes only after IndexedDB commits the transaction.
const DB_NAME='notificaciones-offline', STORE='pendientes'
function abrirDB(){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open(DB_NAME,1)
  req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(STORE))req.result.createObjectStore(STORE,{keyPath:'id',autoIncrement:true})}
  req.onsuccess=()=>resolve(req.result)
  req.onerror=()=>reject(req.error)
  req.onblocked=()=>reject(Error('IndexedDB bloqueado'))
 })
}
async function transaccion(mode,run){
 const db=await abrirDB()
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction(STORE,mode)
  let result
  tx.oncomplete=()=>resolve(result)
  tx.onabort=()=>reject(tx.error||Error('Operación local cancelada'))
  tx.onerror=()=>reject(tx.error||Error('Error de almacenamiento local'))
  try{run(tx.objectStore(STORE),v=>{result=v})}catch(e){tx.abort();reject(e)}
 })}finally{db.close()}
}
export function agregarOperacionPendiente(op){
 return transaccion('readwrite',(store,set)=>{
  const r=store.add({...op,attempts:0,createdAt:Date.now(),lastTriedAt:null,lastError:null})
  r.onsuccess=()=>set(r.result)
 })
}
export function obtenerOperacionesPendientes(){
 return transaccion('readonly',(store,set)=>{const r=store.getAll();r.onsuccess=()=>set(r.result||[])})
}
export function eliminarOperacionPendiente(id){
 return transaccion('readwrite',store=>{store.delete(id)})
}
export function actualizarOperacionPendiente(id,updates){
 return transaccion('readwrite',(store,set)=>{
  const r=store.get(id)
  r.onsuccess=()=>{
   if(!r.result){set(null);return}
   const updated={...r.result,...updates}
   const put=store.put(updated);put.onsuccess=()=>set(updated)
  }
 })
}
