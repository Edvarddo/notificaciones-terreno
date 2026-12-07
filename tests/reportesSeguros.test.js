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


test('plantilla real HTML y Excel de 11 columnas, con Resend simulado',async()=>{
 const {readFile}=await import('node:fs/promises')
 const {stripTypeScriptTypes}=await import('node:module')
 const {zipSync,strToU8,unzipSync,strFromU8}=await import('fflate')
 const {crearClaseWorkbook}=await import('../supabase/functions/_shared/xlsx-export-v2.js')
 const Workbook=crearClaseWorkbook(zipSync,strToU8)
 const {createResendSender}=await import('../supabase/functions/_shared/resend-v2.js')
 const source=await readFile(new URL('../supabase/functions/_shared/render-reporte-v2.ts',import.meta.url),'utf8')
 const {renderReporteV2,crearFechaHoraDesdeHoraRegistro}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source,{mode:'transform'})).toString('base64'))
 assert.equal(crearFechaHoraDesdeHoraRegistro('2026-12-07','0900'),'2026-12-07T12:00:00.000Z')
 assert.equal(crearFechaHoraDesdeHoraRegistro('2026-07-07','0900'),'2026-07-07T13:00:00.000Z')
 const snapshot={carga:{id:'10000000-0000-4000-8000-000000000001',fecha_certificacion:'2026-12-07',estado:'cerrada',creada_en:'2026-12-07T12:00:00Z',cerrada_en:'2026-12-07T14:00:00Z'},usuario:{id:'fake',initials:'QA',email:'qa@example.invalid'},registros:[
  {id:1,id_notificacion:'00012345',codigo:'D1',hora:'0900',observacion:'<script>falso</script>',codigo_lote:'L1',es_no_urbana:false,latitud:-22.4,longitud:-68.9},
  {id:2,rit:'FICTICIO',año:2026,codigo:'A1',hora:'0910',observacion:'=1+1',codigo_lote:'L2',es_no_urbana:true}
 ]}
 const report=await renderReporteV2(snapshot,{Workbook,from:'sender@example.invalid',to:['recipient@example.invalid']})
 assert.match(report.subject,/Bitácora de Notificaciones/)
 assert.ok(report.html.includes('&lt;script&gt;falso&lt;/script&gt;'))
 assert.ok(!report.html.includes('<script>falso</script>'))
 assert.ok(report.attachments[0].filename.endsWith('.xlsx'))
 const zip=unzipSync(Buffer.from(report.attachments[0].content,'base64'))
 const sheet=strFromU8(zip['xl/worksheets/sheet1.xml'])
 for(const header of ['N','ORIGEN','ID_NOTIFICACION','CODIGO','HORA','OBSERVACION','TIPO','GEO','LATITUD','LONGITUD','STREET_VIEW'])assert.ok(sheet.includes('>'+header+'</t>'))
 assert.match(sheet,/r="C2" t="inlineStr"><is><t xml:space="preserve">00012345</)
 assert.match(sheet,/r="C3" t="inlineStr"><is><t xml:space="preserve">FICTICIO-2026</)
 assert.match(sheet,/r="F3" t="inlineStr"><is><t xml:space="preserve">=1\+1</)
 assert.ok(!sheet.includes('<f>'))
 let called=0
 const sender=createResendSender({apiKey:'test-only',fetchImpl:async(url,init)=>{called++;assert.equal(url,'https://api.resend.com/emails');assert.equal(init.headers['Idempotency-Key'],'test-key');assert.deepEqual(JSON.parse(init.body),report);return new Response(JSON.stringify({id:'fake-id'}),{status:200})}})
 assert.deepEqual(await sender(report,{idempotencyKey:'test-key'}),{id:'fake-id'});assert.equal(called,1)
})
