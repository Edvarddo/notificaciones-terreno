import { test, expect } from '@playwright/test'

const fecha = '2026-12-07'
const filas = [
  {id:1,id_notificacion:'12345678',fecha_certificacion:fecha,codigo_lote:'L1',codigo:'D2',hora:'0900',observacion:'.',es_no_urbana:false,latitud:-22.46,longitud:-68.93,carga_id:'carga-1'},
  {id:2,id_notificacion:'12345679',fecha_certificacion:fecha,codigo_lote:'L2',codigo:'E1',hora:'0910',observacion:'.',es_no_urbana:true,latitud:-22.48,longitud:-68.95,carga_id:'carga-1'},
]
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(fecha+'T15:00:00Z'))
  await page.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (url.hostname === '127.0.0.1' || url.hostname === 'localhost') return route.continue()
    if (url.hostname !== 'notificaciones-test.invalid') return route.abort()
    const cors = {'access-control-allow-origin':'*','access-control-allow-headers':'authorization, apikey, x-client-info, content-type, range, range-unit, prefer, accept, accept-profile, content-profile','access-control-allow-methods':'*','access-control-expose-headers':'content-range'}
    if(route.request().method()==='OPTIONS') return route.fulfill({status:204,headers:cors})
    let data = []
    if(url.pathname.endsWith('/users')) data=[{id:'test-user',initials:'QA'}]
    if(url.pathname.endsWith('/notificaciones_terreno')) data=filas
    if(url.pathname.endsWith('/cargas_terreno')) data=[{id:'carga-1',estado:'activa',fecha_certificacion:fecha,creada_en:fecha+'T12:00:00Z',user_id:'test-user',numero_carga:1}]
    if(url.pathname.includes('/functions/v1/')) return route.fulfill({json:{ok:false,error:'Sesión requerida'},headers:cors})
    return route.fulfill({json:data,headers:{...cors,'content-range':data.length?'0-'+(data.length-1)+'/'+data.length:'*/0'}})
  })
})
test('entrada sin sesión muestra acceso diario y mantiene estilos', async ({page})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message))
  await page.goto('/')
  await expect(page.getByRole('heading',{name:'Acceso a terreno'})).toBeVisible()
  await expect(page.locator('.auth-card')).toBeVisible()
  await expect(page.getByText('Selecciona usuario',{exact:true})).toBeVisible()
  await page.locator('.auth-user-current').click()
  await expect(page.locator('.auth-user-item')).toHaveCount(1)
  await page.locator('.auth-user-item').click()
  await expect(page.locator('.auth-user-name')).toHaveText('QA')
  expect(errors).toEqual([])
})
test('resumen mensual calcula totales y mantiene botones de exportación',async({page})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message))
  await page.goto('/resumen-mensual')
  await expect(page.getByRole('heading',{name:'Resumen mensual'})).toBeVisible()
  await expect(page.locator('.rm-kpi strong')).toHaveText(['2','2','1','1'])
  await expect(page.getByRole('button',{name:'Descargar Excel'})).toBeEnabled()
  await expect(page.getByRole('button',{name:'Descargar PDF'})).toBeEnabled()
  expect(errors).toEqual([])
})
test('monitoreo público carga el mapa y los registros sin errores',async({page})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message))
  await page.goto('/monitoreo-publico')
  await expect(page.getByRole('heading',{name:'Monitoreo público'})).toBeVisible()
  await expect(page.locator('.leaflet-container')).toBeVisible()
  await expect(page.getByText('12345678',{exact:true}).first()).toBeVisible()
  expect(errors).toEqual([])
})

test('exporta PDF y Excel con datos simulados', async ({page})=>{
  await page.goto('/resumen-mensual')
  await expect(page.locator('.rm-kpi strong')).toHaveText(['2','2','1','1'])
  for (const [boton,extension] of [['Descargar PDF','pdf'],['Descargar Excel','xlsx']]) {
    const [descarga]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:boton}).click()])
    expect(descarga.suggestedFilename()).toBe('resumen-notificaciones-2026-12.'+extension)
    expect(await descarga.failure()).toBeNull()
  }
})
