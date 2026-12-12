import {readFile} from 'node:fs/promises'
import {test,expect} from '@playwright/test'
const A='10000000-0000-4000-8000-000000000001',C='20000000-0000-4000-8000-000000000001',fecha='2026-12-07'
const token='v2.'+'a'.repeat(64)
const rows=[
 {id:1,id_notificacion:'12345678',fecha_certificacion:fecha,codigo_lote:'L1',codigo:'D2',hora:'0900',observacion:'.',es_no_urbana:false,latitud:-22.46,longitud:-68.93,carga_id:C},
 {id:2,id_notificacion:'12345679',fecha_certificacion:fecha,codigo_lote:'L2',codigo:'E1',hora:'0910',observacion:'.',es_no_urbana:true,latitud:-22.48,longitud:-68.95,carga_id:C}]
async function mock(page,{loggedIn=false,initialActive=true,admin=false,initialRows=rows,enforceUnique=false}={}){
 const requests={rest:[],secure:[],auth:[],payloads:[]}
 let revoked=false,reportStatus='pendiente',active=initialActive
 const newLoad='20000000-0000-4000-8000-000000000002'
 let activeId=C
 const registros=initialActive?structuredClone(initialRows):[]
 await page.clock.setFixedTime(new Date(fecha+'T15:00:00Z'))
 await page.addInitScript(()=>localStorage.setItem('gps_inicializado','true'))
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
  if(u.pathname.endsWith('/request-daily-code-v2')){requests.auth.push('request');return reply({ok:true,message:'Código enviado (simulación)'})}
  if(u.pathname.endsWith('/verify-daily-code-v2')){
    requests.auth.push('verify')
    const body=route.request().postDataJSON()
    if(body.code!=='123456'||body.user_id!==A)return reply({ok:false,error:'Código incorrecto'},401)
    return reply({ok:true,user_id:A,access_token:token,session_expires_at:fecha+'T19:00:00Z'})
  }
  if(u.pathname.endsWith('/validate-access-session-v2')){
    if(route.request().postData()?.includes('logout')){revoked=true;requests.auth.push('logout');return reply({ok:true})}
    requests.auth.push('validate')
    return !revoked&&route.request().headers().authorization==='Bearer '+token?reply({ok:true,user_id:A,session_expires_at:fecha+'T19:00:00Z'}):reply({ok:false,error:'Sesión inválida'},401)
  }
  if(u.pathname.endsWith('/admin-users-v2')){
   const p=route.request().postDataJSON()
   if(!admin)return p.action==='me'?reply({ok:true,isAdmin:false}):reply({ok:false,error:'Acceso no autorizado'},403)
   if(p.action==='me')return reply({ok:true,isAdmin:true})
   if(p.action==='list')return reply({ok:true,users:[{id:A,initials:'QA',email:'qa@example.invalid',active:true,role:'admin'}]})
   if(p.action==='diagnostico')return reply({ok:true,diagnostico:{consultado_en:fecha+'T15:00:00Z',sesiones_activas:1,cargas_activas:1,reportes_pendientes:2,reportes_en_revision:1,reportes_en_proceso:0,reportes_aceptados_24h:5,bloqueos_globales:[]}})
   if(p.action==='auditoria'){
    if(p.tipo==='usuarios')return reply({ok:true,eventos:[{id:1,creado_en:fecha+'T13:00:00Z',actor:'ADM',objetivo:'QA',accion:'set_role',rol_anterior:'user',rol_nuevo:'admin'}],siguiente:null})
    if(p.antes_id)return reply({ok:true,eventos:[{id:1,creado_en:fecha+'T13:00:00Z',actor:'QA',accion:'insertar',registro_id:11,campos:[]}],siguiente:null})
    return reply({ok:true,eventos:[{id:2,creado_en:fecha+'T14:00:00Z',actor:'QA',accion:'actualizar',registro_id:12,campos:['codigo']}],siguiente:2})
   }
  }
  if(u.pathname.endsWith('/terreno-seguro-v2')){
    const p=route.request().postDataJSON()
    requests.secure.push(p.action);requests.payloads.push(p)
    if(route.request().headers().authorization!=='Bearer '+token)return reply({ok:false,error:'Sesión requerida'},401)
    if(p.action==='consultar_registros')return reply({ok:true,data:{data:registros,count:registros.length}})
    if(p.action==='consultar_cargas'){
      const data=[{id:C,estado:active&&activeId===C?'activa':'cerrada',fecha_certificacion:fecha,creada_en:fecha+'T12:00:00Z',user_id:A}]
      if(active&&activeId!==C)data.unshift({id:activeId,estado:'activa',fecha_certificacion:fecha,creada_en:fecha+'T15:00:00Z',user_id:A})
      return reply({ok:true,data:{data,count:data.length}})
    }
    if(p.action==='consultar_carga_id')return reply({ok:true,data:{id:p.payload.id||C,estado:active?'activa':'cerrada',user_id:A,fecha_certificacion:fecha}})
    if(p.action==='existe_notificacion')return reply({ok:true,data:{existe:registros.some(r=>r.id_notificacion===p.payload.id_notificacion)}})
    if(p.action==='crear_carga')return reply({ok:true,data:{id:C,estado:'activa',user_id:A,fecha_certificacion:fecha}})
    if(p.action==='replay_offline'){
      if(enforceUnique&&p.payload.filas.some(f=>f.id_notificacion&&registros.some(r=>r.id_notificacion===f.id_notificacion&&r.fecha_certificacion===f.fecha_certificacion)))return reply({ok:false,error:'Registro duplicado',code:'23505'},409)
      if(p.payload.asignar_carga===true&&!active){active=true;activeId=newLoad}
      for(const row of p.payload.filas)registros.unshift({...row,carga_id:row.carga_id||activeId,id:registros.length+1})
      return reply({ok:true,data:{resultado:{count:p.payload.filas.length,...(p.payload.asignar_carga?{carga_id:activeId}:{})},reutilizado:false}})
    }
    if(p.action==='listar_reportes')return reply({ok:true,data:[{carga_id:C,fecha,numero_carga:1,notificaciones:2,usuario:'QA',cerrada_en:fecha+'T15:00:00Z',enviado_en:reportStatus==='enviado'?fecha+'T15:00:01Z':null,estado:reportStatus}]})
    if(p.action==='recuperar_reporte'){reportStatus='enviado';return reply({ok:true,data:{carga_id:C,estado:reportStatus}})}
    if(p.action==='cerrar_carga'){requests.snapshot=structuredClone(registros);active=false;reportStatus='enviado';return reply({ok:true,data:{carga_id:C,estado:reportStatus}})}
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


test('inicio real mediante código y revocación desde interfaz (proveedor simulado)',async({page})=>{
 const req=await mock(page)
 await page.goto('/resumen-mensual')
 await page.locator('.auth-user-current').click()
 await page.locator('.auth-user-item').click()
 await page.getByRole('button',{name:'Solicitar',exact:true}).click()
 await expect(page.locator('.auth-code-slot')).toHaveCount(6)
 await page.locator('.auth-code-slot').first().evaluate(el=>{
  const data=new DataTransfer();data.setData('text/plain','123456')
  el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}))
 })
 await expect(page.getByRole('heading',{name:'Resumen mensual'})).toBeVisible()
 await expect(page.locator('.rm-kpi strong')).toHaveText(['2','2','1','1'])
 expect(req.auth).toContain('request');expect(req.auth.filter(x=>x==='verify')).toHaveLength(1);expect(req.auth).toContain('validate')
 await page.getByRole('button',{name:'Abrir sesión'}).click()
 page.once('dialog',d=>d.accept())
 await page.getByRole('button',{name:'Cerrar sesión',exact:true}).click()
 await expect(page.getByRole('heading',{name:'Acceso a terreno'})).toBeVisible()
 await expect.poll(()=>req.auth.includes('logout')).toBe(true)
 expect(req.rest).toEqual([])
})

test('registro individual y recuperación del panel de reportes en la interfaz segura',async({page,context})=>{
 await context.grantPermissions(['geolocation'])
 await context.setGeolocation({latitude:-22.46,longitude:-68.93,accuracy:10})
 const req=await mock(page,{loggedIn:true})
 await page.goto('/')
 await expect(page.getByPlaceholder('Ej: 18099912')).toBeVisible()
 await page.getByPlaceholder('Ej: 18099912').fill('87654321')
 await page.getByPlaceholder('Ej: D2').fill('D2')
 await page.getByRole('button',{name:'Guardar',exact:true}).click()
 await expect.poll(()=>req.secure.includes('replay_offline')).toBe(true)
 const saved=req.payloads.find(p=>p.action==='replay_offline').payload
 expect(saved.propietario).toBe(A);expect(saved.filas[0].id_notificacion).toBe('87654321');expect(saved.filas[0].carga_id).toBe(C)
 await page.getByRole('button',{name:'Reportes enviados por correo Historial de cargas finalizadas'}).click()
 await expect(page.getByText('Pendiente de envío',{exact:true})).toBeVisible()
 await page.getByRole('button',{name:'Procesar reporte pendiente'}).click()
 await expect(page.getByText('Enviado',{exact:true})).toBeVisible()
 await expect(page.getByText('Enviado',{exact:true})).toHaveClass(/estado-enviado/)
 await expect(page.getByText('Carga N.º 1 · QA',{exact:true})).toBeVisible()
 await expect(page.getByText('2 notificaciones · Archivo Excel',{exact:true})).toBeVisible()
 await expect(page.getByText(/Correo enviado:/)).toBeVisible()
 await expect(page.getByRole('button',{name:'Actualizar reportes'})).toBeVisible()
 await page.setViewportSize({width:390,height:844})
 await expect(page.getByRole('button',{name:'Actualizar reportes'})).toBeVisible()
 const geometry=await page.locator('.reportes-cierre').evaluate(el=>({width:el.clientWidth,scroll:el.scrollWidth,refresh:el.querySelector('.reportes-cierre-actualizar').getBoundingClientRect().height}))
 expect(geometry.scroll).toBeLessThanOrEqual(geometry.width+1)
 expect(geometry.refresh).toBeGreaterThanOrEqual(44)
 await page.getByRole('button',{name:'Reportes enviados por correo Historial de cargas finalizadas'}).click()
 await expect(page.getByText('Enviado',{exact:true})).toBeHidden()
 expect(req.rest).toEqual([])
})


test('pantalla móvil: dos registros sin carga se sincronizan automáticamente en una nueva carga al recuperar internet',async({page,context})=>{
 await page.setViewportSize({width:390,height:844})
 await context.grantPermissions(['geolocation'])
 await context.setGeolocation({latitude:-22.46,longitude:-68.93,accuracy:10})
 const req=await mock(page,{loggedIn:true,initialActive:false})
 await page.goto('/')
 await expect(page.getByPlaceholder('Ej: 18099912')).toBeVisible()
 await expect.poll(()=>req.secure.includes('consultar_cargas')).toBe(true)
 await context.setOffline(true)
 for(const id of ['87654320','87654321']){
  await page.getByPlaceholder('Ej: 18099912').fill(id)
  await page.getByPlaceholder('Ej: D2').fill('D2')
  await page.getByRole('button',{name:'Guardar',exact:true}).click()
  await expect(page.getByText('Registro '+id,{exact:true})).toBeVisible({timeout:10000})
 }
 expect(req.secure).not.toContain('replay_offline')
 await expect(page.getByRole('button',{name:'Asignar carga de '+fecha})).toHaveCount(0)
 await context.setOffline(false)
 await expect.poll(()=>req.payloads.filter(p=>p.action==='replay_offline'&&p.payload.asignar_carga===true).length).toBe(2)
 const requests=req.payloads.filter(p=>p.action==='replay_offline')
 expect(requests.map(r=>r.payload.filas[0].id_notificacion)).toEqual(['87654320','87654321'])
 expect(requests.every(r=>r.payload.filas[0].carga_id===null&&r.payload.propietario===A)).toBe(true)
 await expect(page.getByText('Cola de sincronización',{exact:true})).toHaveCount(0)
 await expect(page.getByText('87654320',{exact:true}).first()).toBeVisible()
 await expect(page.getByText('87654321',{exact:true}).first()).toBeVisible()
 expect(req.rest).toEqual([])
})



test('administrador consulta diagnóstico, auditoría y cursor sin REST público',async({page,context})=>{
 await page.setViewportSize({width:1440,height:900})
 await context.grantPermissions(['geolocation'])
 await context.setGeolocation({latitude:-22.46,longitude:-68.93,accuracy:10})
 const req=await mock(page,{loggedIn:true,admin:true})
 await page.goto('/')
 await page.getByRole('button',{name:'Gestión de usuarios'}).click()
 await page.getByRole('button',{name:'Auditoría y diagnóstico'}).click()
 await expect(page.getByRole('heading',{name:'Estado operativo'})).toBeVisible()
 await expect(page.getByText('Alertas operativas',{exact:true})).toBeVisible()
 await expect(page.getByText('Atención: Hay reportes que requieren conciliación antes de cualquier reenvío.')).toBeVisible()
 await expect(page.getByText('Registro modificado',{exact:true})).toBeVisible()
 await expect(page.getByText('codigo',{exact:true})).toBeVisible()
 await page.getByRole('button',{name:'Cargar más eventos'}).click()
 await expect(page.getByText('Registro creado',{exact:true})).toBeVisible()
 await page.getByLabel('Tipo',{exact:true}).selectOption('usuarios')
 await page.getByRole('button',{name:'Consultar auditoría'}).click()
 await expect(page.getByText('Cambio de rol',{exact:true})).toBeVisible()
 await expect(page.getByText('Registro creado',{exact:true})).toHaveCount(0)
 expect(req.rest).toEqual([])
})


test('cambio de sesión en otra pestaña cierra vista anterior sin borrar el token nuevo',async({page,context})=>{
 const req=await mock(page,{loggedIn:true})
 await page.goto('/resumen-mensual')
 await expect(page.getByRole('heading',{name:'Resumen mensual'})).toBeVisible()
 const other=await context.newPage()
 await other.route('**/*',route=>route.fulfill({status:200,contentType:'text/html',body:'<!doctype html><title>QA local</title>'}))
 await other.goto('http://127.0.0.1:4179/qa-storage')
 const newToken='v2.'+'b'.repeat(64)
 await other.evaluate(t=>localStorage.setItem('daily_access_token',t),newToken)
 await expect(page.getByRole('heading',{name:'Acceso a terreno'})).toBeVisible()
 expect(await page.evaluate(()=>localStorage.getItem('daily_access_token'))).toBe(newToken)
 expect(req.rest).toEqual([])
 await other.close()
})

test('doble pulsación rápida en Guardar lote solo genera una operación',async({page,context})=>{
 await context.grantPermissions(['geolocation'])
 await context.setGeolocation({latitude:-22.46,longitude:-68.93,accuracy:10})
 const req=await mock(page,{loggedIn:true})
 await page.goto('/')
 await page.getByRole('button',{name:'Escaneo multiple',exact:true}).click()
 const dialogo=page.locator('.dialogo-lote')
 await dialogo.getByRole('button',{name:'Tribunal en lote'}).click()
 await dialogo.getByPlaceholder('Ej: 12-2024-00123').fill('12345')
 await dialogo.getByPlaceholder('Ej: 2024').fill('2026')
 await dialogo.getByPlaceholder('Ej: D2').fill('D2')
 await dialogo.getByRole('button',{name:'Guardar lote',exact:true}).evaluate(el=>{
  el.dispatchEvent(new MouseEvent('click',{bubbles:true}))
  el.dispatchEvent(new MouseEvent('click',{bubbles:true}))
 })
 await expect.poll(()=>req.payloads.filter(p=>p.action==='replay_offline').length).toBe(1)
 await expect(dialogo).toBeHidden()
 expect(req.payloads.filter(p=>p.action==='replay_offline')).toHaveLength(1)
})

test('conflicto persistente se revisa sin reinsertar ni borrar registros del servidor',async({page})=>{
 const req=await mock(page,{loggedIn:true})
 const queue=await readFile(new URL('../../src/lib/offlineQueue.js',import.meta.url),'utf8')
 await page.route('**/__qa/queue.js',route=>route.fulfill({contentType:'application/javascript',body:queue}))
 await page.goto('/')
 await expect(page.getByPlaceholder('Ej: 18099912')).toBeVisible()
 await page.evaluate(async({A,rows})=>{
  const q=await import('/__qa/queue.js')
  const id=await q.agregarOperacionPendiente({tipo:'guardarLote',propietario:A,operacion_id:crypto.randomUUID(),payload:{filas:[{...rows[0],observacion:'otra observación'}]}})
  await q.actualizarOperacionPendiente(id,{lastError:'Registro duplicado',attempts:173})
 },{A,rows})
 await page.reload()
 await expect(page.getByText('Intentos: 173')).toBeVisible()
 expect(req.payloads.filter(p=>p.action==='replay_offline')).toHaveLength(0)
 page.once('dialog',d=>d.accept())
 await page.getByRole('button',{name:'Revisar registros ya guardados'}).click()
 await expect(page.getByText('Cola de sincronización',{exact:true})).toHaveCount(0)
 expect(req.payloads.filter(p=>['replay_offline','insertar','eliminar','actualizar'].includes(p.action))).toHaveLength(0)
})

for(const diferente of [false,true]){
 test('incidente D2: tres registros '+(diferente?'con diferencias':'equivalentes')+' y cierre sin pérdida',async({page})=>{
  const originales=Array.from({length:3},(_,i)=>({...rows[0],id:i+1,id_notificacion:String(88000001+i),codigo_lote:'original-D2'}))
  const req=await mock(page,{loggedIn:true,initialRows:originales,enforceUnique:true})
  const queue=await readFile(new URL('../../src/lib/offlineQueue.js',import.meta.url),'utf8')
  await page.route('**/__qa/queue.js',route=>route.fulfill({contentType:'application/javascript',body:queue}))
  await page.goto('/')
  await expect(page.getByPlaceholder('Ej: 18099912')).toBeVisible()
  await page.evaluate(async({A,originales,diferente})=>{
   const q=await import('/__qa/queue.js')
   await q.agregarOperacionPendiente({tipo:'guardarLote',propietario:A,operacion_id:crypto.randomUUID(),payload:{filas:originales.map(({id,...r})=>({...r,codigo_lote:'nuevo-D2',...(diferente?{latitud:-22.5}: {})}))}})
  },{A,originales,diferente})
  await page.reload()
  await expect.poll(()=>req.payloads.filter(p=>p.action==='replay_offline').length).toBe(1)
  if(diferente){
   await expect(page.getByRole('button',{name:'Revisar registros ya guardados'})).toBeVisible()
   await page.evaluate(()=>window.dispatchEvent(new Event('focus')))
   await page.evaluate(()=>window.dispatchEvent(new Event('online')))
   await page.waitForTimeout(1800)
   expect(req.payloads.filter(p=>p.action==='replay_offline')).toHaveLength(1)
   page.once('dialog',async d=>{expect(d.message()).toContain('latitud');await d.accept()})
   await page.getByRole('button',{name:'Revisar registros ya guardados'}).click()
  }
  await expect(page.getByText('Cola de sincronización',{exact:true})).toHaveCount(0)
  await page.getByRole('button',{name:'Finalizar carga',exact:true}).click()
  await page.getByRole('button',{name:'Finalizar',exact:true}).click()
  await expect.poll(()=>req.payloads.filter(p=>p.action==='cerrar_carga').length).toBe(1)
  expect(req.snapshot).toEqual(originales)
  expect(req.payloads.filter(p=>['insertar','eliminar','actualizar'].includes(p.action))).toHaveLength(0)
 })
}
