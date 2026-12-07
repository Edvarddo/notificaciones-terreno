import test from 'node:test'
import assert from 'node:assert/strict'
import { calcularEstadisticas } from '../src/utils/estadisticas.js'
import { leerPaginas } from '../src/utils/paginacion.js'
import { ejecutarActualizacionesLote } from '../src/utils/actualizacionesLote.js'
import { puntoEnPoligono } from '../src/utils/geolocalizacion.js'
import { POLIGONO_URBANO } from '../src/data/poligonoCalama.js'
import booleanPointInPolygon from '@turf/boolean-point-in-polygon'
import { point, polygon } from '@turf/helpers'

// Reference from main@2825c812, independent from the extracted implementation.
function estadisticasOriginal(registros) {
  const lotes = new Map()
  for (const registro of registros || []) {
    const k = String(registro?.codigo_lote ?? '').trim().toUpperCase()
    if (!k) continue
    lotes.set(k, Boolean(registro?.es_no_urbana) || Boolean(lotes.get(k)))
  }
  const rurales = [...lotes.values()].filter(Boolean).length
  return { cargaTotal: (registros || []).length, puntos: lotes.size, rurales, urbanas: Math.max(lotes.size-rurales,0) }
}
const filas = [
  {id: 1,codigo_lote:' a ',es_no_urbana:false},
  {id: 2,codigo_lote:'A',es_no_urbana:true},
  {id: 3,codigo_lote:'B',es_no_urbana:false},
  {id: 4,codigo_lote:null,es_no_urbana:true},
  {id: 5,codigo_lote:' ',es_no_urbana:false},
]
test('estadísticas vacías y nulas', () => {
  for (const x of [[],null,undefined]) assert.deepEqual(calcularEstadisticas(x),estadisticasOriginal(x))
})
test('estadísticas: normalización, puntos y zona rural de lote mixto', () => {
  assert.deepEqual(calcularEstadisticas(filas),{cargaTotal:5,puntos:2,rurales:1,urbanas:1})
  assert.deepEqual(calcularEstadisticas(filas),estadisticasOriginal(filas))
})
test('paridad estadística en 100 conjuntos deterministas', () => {
  for(let i=0;i<100;i++){
    const x=Array.from({length:i},(_,j)=>({codigo_lote:j%5===0?null:' L'+((i+j)%11)+' ',es_no_urbana:(i*j)%7===0}))
    assert.deepEqual(calcularEstadisticas(x),estadisticasOriginal(x))
  }
})
const datos=Array.from({length:1500},(_,i)=>({id:i+1}))
test('paginación 1500 registros: 3 llamadas, orden y contenido intactos',async()=>{
  let n=0
  const r=await leerPaginas(async(a,b)=>{n++;return {data:datos.slice(a,b+1),count:datos.length}})
  assert.equal(n,3);assert.deepEqual(r,datos)
})
test('paginación cero registros',async()=>assert.deepEqual(await leerPaginas(async()=>({data:[],count:0})),[]))
test('paginación responde al límite inferior del servidor',async()=>{
  const r=await leerPaginas(async(a,b)=>({data:datos.slice(a,Math.min(b+1,a+250)),count:datos.length}))
  assert.deepEqual(r,datos)
})
test('paginación propaga error de red',async()=>assert.rejects(leerPaginas(async()=>({error:new Error('red')})),/red/))
test('paginación falla ante página vacía prematura',async()=>assert.rejects(leerPaginas(async()=>({data:[],count:1})),/incompleta/))
test('paginación falla ante recuento cambiante',async()=>{
  let n=0
  await assert.rejects(leerPaginas(async()=>({data:[{id:++n}],count:3+n}),1),/total cambió/)
})
test('paginación detecta IDs repetidos',async()=>assert.rejects(leerPaginas(async()=>({data:[{id:1}],count:2}),1),/registros cambiaron/))
test('paginación exige recuento',async()=>assert.rejects(leerPaginas(async()=>({data:[],count:null})),/total/))
test('GPS conserva exactamente el criterio original en bordes y cuadrícula',()=>{
  const p=polygon([POLIGONO_URBANO])
  const muestras=[...POLIGONO_URBANO]
  for(let x=-69;x<=-68.8;x+=.01)for(let y=-22.6;y<=-22.3;y+=.01)muestras.push([x,y])
  for(const coords of muestras)assert.equal(puntoEnPoligono(coords),booleanPointInPolygon(point(coords),p,{ignoreBoundary:false}))
})
test('lote mantiene orden, campos y una sola recarga',async()=>{
  const escritos=[];let recargas=0
  const entradas=[{id:1,codigo:'A1'},{id:2,codigo:'D2'}]
  const resultados=await ejecutarActualizacionesLote(entradas,async f=>{escritos.push(f);return {ok:true}},async()=>{recargas++})
  assert.deepEqual(escritos,entradas.map(f=>({...f,recargar:false})))
  assert.equal(recargas,1);assert.equal(resultados.length,2)
})
test('lote conserva errores individuales sin recargar si nada cambió',async()=>{
  let recargas=0
  const resultados=await ejecutarActualizacionesLote([{id:1},{id:2}],async()=>({ok:false}),async()=>{recargas++})
  assert.equal(resultados.length,2);assert.equal(recargas,0)
})
test('lote recarga aun si falla inesperadamente después de guardar una fila',async()=>{
  let recargas=0
  await assert.rejects(ejecutarActualizacionesLote([{id:1},{id:2}],async f=>{if(f.id===2)throw new Error('red');return {ok:true}},async()=>{recargas++}),/red/)
  assert.equal(recargas,1)
})

import { validarIdNotificacion } from '../src/utils/validation.js'
import { extraerIdDesdeQr } from '../src/utils/qr.js'
test('QR: ID directo, URL y mayúsculas del parámetro',()=>{
  for(const x of ['12345678','https://example.invalid/?id=12345678','https://example.invalid/?ID=12345678']) assert.equal(extraerIdDesdeQr(x),'12345678')
})
test('validación: conserva las reglas de ID de 8 y 9 dígitos',()=>{
  assert.equal(validarIdNotificacion('12345678').ok,true)
  assert.equal(validarIdNotificacion('123456789').ok,true)
  assert.equal(validarIdNotificacion('1234567').ok,false)
  assert.equal(validarIdNotificacion('ID: 1234-5678').valor,'12345678')
})
