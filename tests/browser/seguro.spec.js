import {readFile} from 'node:fs/promises'
import {test,expect} from '@playwright/test'
const A='10000000-0000-4000-8000-000000000001',C='20000000-0000-4000-8000-000000000001',fecha='2026-12-07'
const token='fake.token'
const rows=[
 {id:1,id_notificacion:'12345678',fecha_certificacion:fecha,codigo_lote:'L1',codigo:'D2',hora:'0900',observacion:'.',es_no_urbana:false,latitud:-22.46,longitud:-68.93,carga_id:C},
 {id:2,id_notificacion:'12345679',fecha_certificacion:fecha,codigo_lote:'L2',codigo:'E1',hora:'0910',observacion:'.',es_no_urbana:true,latitud:-22.48,longitud:-68.95,carga_id:C}]
async function mock(page,{loggedIn=false}={}){
 const requests={rest:[],secure:[]}
 await page.clock.setFixedTime(new Date(fecha+'T15:00:00Z'))
 if(loggedIn)await page.addInitScript(({A,token})=>{localStorage.setItem('daily_access_user_id',A);localStorage.setItem('daily_access_token',token)},{A,token})
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url())
  if(u.hostname==='127.0.0.1'||u.hostname==='localhost')return route.continue()
  if(u.hostname!=='notificaciones-test.invalid')return route.abort()
  const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'}
  if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers})
  if(u.pathname.includes('/rest/v1/')){requests.rest.push(u.pathname);return route.fulfill({status:403,json:{message:'No public grants'},headers})}
  const reply=(json,status=200)=>route.fulfill({status,json,headers})
  if(u.pathname.endsWith('/get-access-users-v2'))return reply({ok:true,users:[{id:A,initials:'QA'}]})
  if(u.pathname.endsWith('/validate-access-session'))return reply({ok:true,user_id:A,session_expires_at:fecha+'T19:00:00Z'})
  if(u.pathname.endsWith('/admin-users'))return reply({ok:true,isAdmin:false})
  if(u.pathname.endsWith('/terreno-seguro-v2')){
    const p=route.request().postDataJSON()
    requests.secure.push(p.action)
    if(route.request().headers().authorization!=='Bearer '+token)return reply({ok:false,error:'Sesión requerida'},401)
    if(p.action==='consultar_registros')return reply({ok:true,data:{data:rows,count:rows.length}})
    if(p.action==='consultar_cargas')return reply({ok:true,data:{data:[{id:C,estado:'activa',fecha_certificacion:fecha,creada_en:fecha+'T12:00:00Z',user_id:A}],count:1}})
    if(p.action==='consultar_carga_id')return reply({ok:true,data:{id:C,estado:'activa'}})
  }
  return reply({ok:false,error:'No mock'},404)
 })
 return requests
}
test('selector v2 sin sesión: no accede a tabla de usuarios ni a detalle público',async({page})=>{
 const req=await mock(page)
 await page.goto('/monitoreo-publico')
 await expect(page.getByRole('heading',{name:'Acceso a terreno'})).toBeVisible()
 await page.locator('.auth-user-current').click()
 await expect(page.locator('.auth-user-item')).toHaveCount(1)
 expect(req.rest).toEqual([]);expect(req.secure).toEqual([])
})
test('resumen y exportación protegidos utilizan API v2, sin REST público',async({page})=>{
 const req=await mock(page,{loggedIn:true})
 await page.goto('/resumen-mensual')
 await expect(page.getByRole('heading',{name:'Resumen mensual'})).toBeVisible()
 await expect(page.locator('.rm-kpi strong')).toHaveText(['2','2','1','1'])
 for(const [name,ext] of [['Descargar PDF','pdf'],['Descargar Excel','xlsx']]){
  const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name}).click()])
  expect(download.suggestedFilename()).toBe('resumen-notificaciones-2026-12.'+ext)
  expect(await download.failure()).toBeNull()
 }
 expect(req.secure).toContain('consultar_registros');expect(req.rest).toEqual([])
})
test('monitor protegido conserva mapa y registros sin REST público',async({page})=>{
 const req=await mock(page,{loggedIn:true})
 await page.goto('/monitoreo-publico')
 await expect(page.getByRole('heading',{name:'Monitoreo público'})).toBeVisible()
 await expect(page.locator('.leaflet-container')).toBeVisible()
 await expect(page.getByText('12345678',{exact:true}).first()).toBeVisible()
 expect(req.secure).toContain('consultar_registros');expect(req.rest).toEqual([])
})


test('IndexedDB conserva propietario y UUID después de recarga; solo borra con recibo',async({page})=>{
 await mock(page)
 const sources={}
 for(const [name,path] of [['queue','../../src/lib/offlineQueue.js'],['guard','../../src/utils/offlineSeguro.js']]){
  sources[name]=await readFile(new URL(path,import.meta.url),'utf8')
  await page.route('**/__qa/'+name+'.js',route=>route.fulfill({contentType:'application/javascript',body:sources[name]}))
 }
 await page.goto('/')
 await expect(page.getByRole('heading',{name:'Acceso a terreno'})).toBeVisible()
 const op=await page.evaluate(async({A,C,fecha})=>{
  const q=await import('/__qa/queue.js'),g=await import('/__qa/guard.js')
  const item=g.prepararOperacionOffline({tipo:'guardarRegistro',payload:{carga_id:C,fecha_certificacion:fecha,id_notificacion:'QA-001'}},A)
  await q.agregarOperacionPendiente(item)
  return {operacion_id:item.operacion_id,propietario:item.propietario}
 },{A,C,fecha})
 await page.reload()
 const r=await page.evaluate(async({A,op})=>{
  const q=await import('/__qa/queue.js'),g=await import('/__qa/guard.js')
  const item=(await q.obtenerOperacionesPendientes())[0]
  let calls=0
  const other=await g.sincronizarOperacionSegura(item,'30000000-0000-4000-8000-000000000001',async()=>{calls++})
  let failed=false
  try{await g.sincronizarOperacionSegura(item,A,async()=>{throw Error('red interrumpida')})}catch{failed=true}
  const pendingBefore=(await q.obtenerOperacionesPendientes()).length
  const confirmed=await g.sincronizarOperacionSegura(item,A,async(action,p)=>{if(action!=='replay_offline'||p.operacion_id!==op.operacion_id)throw Error('ID cambiado');return {resultado:{count:1},reutilizado:true}})
  if(confirmed.estado==='confirmado')await q.eliminarOperacionPendiente(item.id)
  return {same:item.operacion_id===op.operacion_id&&item.propietario===A,other:other.estado,calls,failed,pendingBefore,pendingAfter:(await q.obtenerOperacionesPendientes()).length}
 },{A,op})
 expect(r).toEqual({same:true,other:'otro_usuario',calls:0,failed:true,pendingBefore:1,pendingAfter:0})
})
