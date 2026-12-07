import test from 'node:test'
import assert from 'node:assert/strict'
import {evaluarAlertasOperativas} from '../src/utils/alertasOperativas.js'
import {resumirEventos} from '../scripts/evaluar-alertas-v2.mjs'
test('alertas operativas distinguen pendientes, revisión y bloqueo global',()=>{
 assert.deepEqual(evaluarAlertasOperativas({reportes_en_revision:0,reportes_pendientes_antiguos:0,bloqueos_globales:[]}),[])
 assert.equal(evaluarAlertasOperativas({reportes_en_revision:1,reportes_pendientes_antiguos:2,bloqueos_globales:['verificar']}).length,3)
})
test('analizador de logs deduplica y nunca devuelve campos sensibles',()=>{
 const logs=Array.from({length:10},(_,i)=>({event:'terreno.request.v2',endpoint:'terreno-seguro-v2',request_id:'10000000-0000-4000-8000-'+String(i).padStart(12,'0'),status:i<3?503:200,duration_ms:12,body:'secreto'}))
 const r=resumirEventos([...logs,logs[0],{...logs[1],endpoint:'invalid'}])
 assert.equal(r.estado,'alerta');assert.equal(r.resumen[0].total,10);assert.equal(r.resumen[0].errores5xx,3)
 assert.ok(!JSON.stringify(r).includes('secreto'));assert.equal(resumirEventos([]).estado,'sin_datos')
})
