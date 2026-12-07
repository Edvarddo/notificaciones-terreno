// Generate two synthetic workbooks for an independent spreadsheet reader.
import {mkdir,writeFile} from 'node:fs/promises'
import {readFile} from 'node:fs/promises'
import {stripTypeScriptTypes} from 'node:module'
import {zipSync,strToU8} from 'fflate'
import {crearClaseWorkbook} from '../supabase/functions/_shared/xlsx-export-v2.js'
import {generarResumenExcel} from '../src/utils/resumenMensual/exportarResumenMensual.js'
const dir=process.argv[2]
if(!dir)throw Error('Specify a QA output directory')
await mkdir(dir,{recursive:true})
const date='2026-12-07'
const rows=[{id:1,id_notificacion:'00012345',fecha_certificacion:date,codigo_lote:'L1',codigo:'D2',hora:'0900',observacion:'=1+1',es_no_urbana:false,latitud:-22.46,longitud:-68.93},{id:2,id_notificacion:'00012346',fecha_certificacion:date,codigo_lote:'L2',codigo:'A1',hora:'0910',observacion:'Texto < & > ñ',es_no_urbana:true}]
const totals={cargaTotal:2,puntos:2,urbanas:1,rurales:1}
const {buffer}=await generarResumenExcel({dias:[{fecha:date,...totals}],total:totals,codigos:[{codigo:'D2',cantidad:1,porcentaje:.5},{codigo:'A1',cantidad:1,porcentaje:.5}],registros:rows},2026,12)
await writeFile(dir+'/mensual.xlsx',buffer)
const source=await readFile(new URL('../supabase/functions/_shared/render-reporte-v2.ts',import.meta.url),'utf8')
const {renderReporteV2}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source,{mode:'transform'})).toString('base64'))
const report=await renderReporteV2({carga:{id:'10000000-0000-4000-8000-000000000001',fecha_certificacion:date,estado:'cerrada',creada_en:date+'T12:00:00Z',cerrada_en:date+'T13:00:00Z'},usuario:{initials:'QA'},registros:rows},{Workbook:crearClaseWorkbook(zipSync,strToU8),from:'qa@example.invalid',to:['qa@example.invalid']})
await writeFile(dir+'/cierre.xlsx',Buffer.from(report.attachments[0].content,'base64'))
console.log('Two synthetic XLSX generated')
