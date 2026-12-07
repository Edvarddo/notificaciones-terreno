import test from 'node:test'
import assert from 'node:assert/strict'
import { createReportProcessor } from '../supabase/functions/_shared/procesar-reporte-v2.js'
function fixture({sendResult={id:'provider-1'},sendThrows=false,finishThrows=false}={}){
 let reserved=false;const sent=[],results=[]
 const worker=createReportProcessor({
   reserve:async()=>{if(reserved)return null;reserved=true;return {intento_id:'attempt-1',snapshot:{registros:[{codigo:'D1'}]}}},
   render:async snapshot=>({fakeReport:snapshot.registros.length}),
   send:async(report,opts)=>{sent.push({report,opts});if(sendThrows)throw Error('timeout');return sendResult},
   finish:async(...args)=>{results.push(args);if(finishThrows)throw Error('db offline');return true}
 })
 return {worker,sent,results}
}
test('reporte reservado una vez, con clave estable y confirmación del proveedor',async()=>{
 const f=fixture();assert.equal((await f.worker('carga-1')).status,'sent')
 assert.equal((await f.worker('carga-1')).status,'not_reserved')
 assert.deepEqual(f.sent,[{report:{fakeReport:1},opts:{idempotencyKey:'terreno-cierre-carga-1'}}])
 assert.deepEqual(f.results,[['carga-1','attempt-1','enviado','provider-1']])
})
test('timeout de correo deja revisión y no reenvía automáticamente',async()=>{
 const f=fixture({sendThrows:true});assert.equal((await f.worker('carga-1')).status,'revision')
 assert.equal((await f.worker('carga-1')).status,'not_reserved');assert.equal(f.sent.length,1)
 assert.deepEqual(f.results,[['carga-1','attempt-1','revision',null]])
})
test('si correo fue aceptado y falla guardar confirmación, exige conciliación',async()=>{
 const f=fixture({finishThrows:true});assert.deepEqual(await f.worker('carga-1'),{status:'reconcile',providerId:'provider-1'})
 assert.equal((await f.worker('carga-1')).status,'not_reserved');assert.equal(f.sent.length,1)
})
test('respuesta del proveedor sin ID no se considera envío confirmado',async()=>{
 const f=fixture({sendResult:{}});assert.equal((await f.worker('carga-1')).status,'revision')
})
