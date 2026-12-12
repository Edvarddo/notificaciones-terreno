import test from 'node:test'
import assert from 'node:assert/strict'
import { prepararOperacionOffline,evaluarPendiente,sincronizarOperacionSegura,puedeAsignarAutomaticamente } from '../src/utils/offlineSeguro.js'
import { validateAction } from '../supabase/functions/terreno-seguro-v2/handler.js'
const a='10000000-0000-4000-8000-000000000001',b='10000000-0000-4000-8000-000000000002',id='20000000-0000-4000-8000-000000000001'
const fila={carga_id:id,fecha_certificacion:'2026-12-07',hora:'0900',codigo:'D1',observacion:'.',es_no_urbana:false}
const op=prepararOperacionOffline({tipo:'guardarRegistro',payload:fila},a,()=>id)
test('cola con propietario y clave estable; no reasigna identidad',()=>{
 assert.equal(op.propietario,a);assert.equal(op.operacion_id,id)
 assert.equal(evaluarPendiente(op,b).estado,'otro_usuario')
 assert.equal(evaluarPendiente({...op,propietario:undefined},a).estado,'revision_legacy')
 assert.equal(evaluarPendiente({...op,payload:{...fila,carga_id:null}},a).estado,'revision_carga')
 assert.equal(evaluarPendiente(op,null).estado,'sesion_requerida')
})
test('sincronización confirma únicamente recibo de servidor con cantidad correcta',async()=>{
 let calls=0; const send=async(action,p)=>{calls++;assert.equal(action,'replay_offline');assert.equal(p.operacion_id,id);return {resultado:{count:1},reutilizado:true}}
 assert.equal((await sincronizarOperacionSegura(op,b,send)).estado,'otro_usuario');assert.equal(calls,0)
 assert.equal((await sincronizarOperacionSegura(op,a,send)).estado,'confirmado');assert.equal(calls,1)
 await assert.rejects(sincronizarOperacionSegura(op,a,async()=>({resultado:{count:0}})))
 await assert.rejects(sincronizarOperacionSegura(op,a,async()=>{throw Error('duplicate')}))
})
test('contratos API de consulta y replay validan alcance',()=>{
 const r={inicio:'2026-12-01',fin:'2026-12-07',offset:0,limit:500}
 assert.ok(validateAction({action:'consultar_registros',payload:r}))
 assert.equal(validateAction({action:'consultar_registros',payload:{...r,limit:501}}),null)
 assert.equal(validateAction({action:'consultar_cargas',payload:{...r,user_id:b}}),null)
 assert.ok(validateAction({action:'replay_offline',payload:evaluarPendiente(op,a).payload}))
 assert.equal(validateAction({action:'replay_offline',payload:{...evaluarPendiente(op,a).payload,operacion_id:'x'}}),null)
})


test('envío online persiste antes de enviar y reutiliza UUID tras perder respuesta',async()=>{
 const {registrarConRecibo}=await import('../src/utils/offlineSeguro.js')
 let saved, sent=0, removed=0
 const deps={crearId:()=>id,persist:async op=>{saved=structuredClone(op);return 1},remove:async()=>{removed++},update:async()=>{},send:async(action,p)=>{assert.equal(saved.operacion_id,p.operacion_id);sent++;throw Error('respuesta perdida')}}
 assert.equal((await registrarConRecibo({tipo:'guardarRegistro',payload:fila},a,deps)).estado,'pendiente')
 assert.equal(sent,1);assert.equal(removed,0)
 const result=await sincronizarOperacionSegura(saved,a,async(action,p)=>{assert.equal(p.operacion_id,id);return {resultado:{count:1},reutilizado:true}})
 assert.equal(result.estado,'confirmado')
})
test('si IndexedDB no confirma almacenamiento no se envía nada',async()=>{
 const {registrarConRecibo}=await import('../src/utils/offlineSeguro.js')
 let sent=0
 await assert.rejects(registrarConRecibo({tipo:'guardarRegistro',payload:fila},a,{crearId:()=>id,persist:async()=>{throw Error('disk')},send:async()=>{sent++}}))
 assert.equal(sent,0)
})


test('asignación offline explícita solo para propietario y fecha original sin carga',async()=>{
 const {fechaAsignable}=await import('../src/utils/offlineSeguro.js')
 const pending={...op,payload:{...fila,carga_id:null}}
 assert.equal(fechaAsignable(pending,a),fila.fecha_certificacion)
 assert.equal(fechaAsignable(pending,b),null)
 assert.equal(evaluarPendiente(pending,a).estado,'revision_carga')
 const confirmed={...pending,asignar_carga:true}
 const payload=evaluarPendiente(confirmed,a).payload
 assert.equal(payload.asignar_carga,true)
 assert.equal(payload.operacion_id,id)
 assert.ok(validateAction({action:'replay_offline',payload}))
 assert.equal(validateAction({action:'replay_offline',payload:{...payload,filas:[fila]}}),null)
 assert.equal(validateAction({action:'replay_offline',payload:{...payload,filas:[pending.payload,{...pending.payload,fecha_certificacion:'2026-12-06'}]}}),null)
 assert.equal((await sincronizarOperacionSegura(confirmed,a,async(action,p)=>{assert.deepEqual(p,payload);return {resultado:{count:1},reutilizado:false}})).estado,'confirmado')
})


test('asignación automática únicamente sin carga, mismo usuario y día de Chile',()=>{
 const pending={...op,payload:{...fila,carga_id:null}}
 assert.equal(puedeAsignarAutomaticamente(pending,a,'2026-12-07'),true)
 assert.equal(puedeAsignarAutomaticamente(pending,a,'2026-12-08'),false)
 assert.equal(puedeAsignarAutomaticamente(pending,b,'2026-12-07'),false)
 assert.equal(puedeAsignarAutomaticamente(op,a,'2026-12-07'),false)
 assert.equal(puedeAsignarAutomaticamente({...pending,propietario:undefined},a,'2026-12-07'),false)
 const mixed={...pending,tipo:'guardarLote',payload:{filas:[pending.payload,{...pending.payload,fecha_certificacion:'2026-12-06'}]}}
 assert.equal(puedeAsignarAutomaticamente(mixed,a,'2026-12-07'),false)
})

test('duplicado de lote equivalente se concilia sin volver a insertar',async()=>{
 const f={...fila,id_notificacion:'12345678',codigo_lote:'lote-original',latitud:1,longitud:2}
 const g={...f,id_notificacion:'12345679'}
 const p=prepararOperacionOffline({tipo:'guardarLote',payload:{filas:[f,g]}},a,()=>id)
 const error=Object.assign(Error('Registro duplicado'),{code:'23505'})
 let llamadas=0
 const send=async()=>{llamadas++;throw error}
 const stored=[{...f,codigo_lote:'lote-guardado'},{...g,codigo_lote:'lote-guardado'}]
 const r=await sincronizarOperacionSegura(p,a,send,async(fecha,carga)=>{assert.equal(fecha,f.fecha_certificacion);assert.equal(carga,f.carga_id);return stored})
 assert.equal(r.conciliado,true);assert.equal(llamadas,1)
 for(const registros of [[stored[0]],[{...stored[0],latitud:3},stored[1]],[{...stored[0],carga_id:b},stored[1]],[{...stored[0],codigo_lote:'otro'},stored[1]]]){
   await assert.rejects(sincronizarOperacionSegura(p,a,send,async()=>registros),/Registro duplicado/)
 }
})
test('conflicto permanente queda marcado para revisión y no se pierde el lote',async()=>{
 const {registrarConRecibo,esPendienteEnConflicto}=await import('../src/utils/offlineSeguro.js')
 let estado,eliminadas=0
 const r=await registrarConRecibo({tipo:'guardarRegistro',payload:fila},a,{persist:async()=>1,remove:async()=>eliminadas++,update:async(i,x)=>estado=x,send:async()=>{throw Object.assign(Error('Registro duplicado'),{code:'23505'})},crearId:()=>id})
 assert.equal(r.estado,'pendiente');assert.equal(eliminadas,0);assert.ok(esPendienteEnConflicto(estado))
 assert.ok(esPendienteEnConflicto({lastError:'Registro duplicado'}))
 assert.ok(!esPendienteEnConflicto({lastError:'Network error'}))
})
