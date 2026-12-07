import {firmarIngreso} from '../supabase/functions/_shared/ingreso-otp-v2.js'
// Actual Deno runtime + real PostgREST + native PostgreSQL, with loopback only.
// The runner supplies a temporary local JWT and intercepts all external email requests.
const restPort=Number(Deno.args[0])
const serviceJWT=Deno.env.get('QA_SERVICE_JWT')||''
const qaOrigin='https://qa.invalid'
const ingressSecret='qa-ingress-secret-only-for-synthetic-tests'
if(!Number.isInteger(restPort)||restPort<1024||restPort>65535||!serviceJWT)throw Error('Configuración QA inválida')
const nativeFetch=globalThis.fetch.bind(globalThis)
const mails:any[]=[]
globalThis.fetch=(async(input:any,init?:RequestInit)=>{
 const url=typeof input==='string'?input:input instanceof URL?input.href:input.url
 if(url==='https://api.resend.com/emails'){
  const body=JSON.parse(String(init?.body||'{}'))
  const to=Array.isArray(body.to)?body.to:[body.to]
  if(!to.length||to.some((x:any)=>typeof x!=='string'||!x.endsWith('@example.invalid')))throw Error('Destino de correo no ficticio')
  mails.push(body)
  return new Response(JSON.stringify({id:'qa-mail-'+mails.length}),{status:200,headers:{'Content-Type':'application/json'}})
 }
 const parsed=new URL(url)
 if(parsed.hostname!=='127.0.0.1')throw Error('Red externa bloqueada en QA')
 return nativeFetch(input,init)
}) as typeof fetch
const handlers=new Map<string,(req:Request)=>Response|Promise<Response>>()
const nativeServe=Deno.serve
const server=nativeServe({hostname:'127.0.0.1',port:0,onListen:()=>{}},async req=>{
 const path=new URL(req.url)
 if(path.pathname.startsWith('/rest/v1/')){
  const headers=new Headers(req.headers);headers.delete('host');headers.delete('content-length')
  const resp=await nativeFetch('http://127.0.0.1:'+restPort+path.pathname.slice('/rest/v1'.length)+path.search,{
   method:req.method,headers,body:['GET','HEAD'].includes(req.method)?undefined:await req.arrayBuffer()
  })
  return resp
 }
 const slug=path.pathname.split('/').at(-1)||''
 const handler=handlers.get(slug)
 return handler?handler(req):new Response('QA route not found',{status:404})
})
const base='http://127.0.0.1:'+(server.addr as Deno.NetAddr).port
for(const [key,value] of Object.entries({
 SUPABASE_URL:base,SUPABASE_SERVICE_ROLE_KEY:serviceJWT,DAILY_CODE_SIGNING_SECRET:'qa-secret-only-not-production',
 ACCESS_CODE_FROM_EMAIL:'qa-sender@example.invalid',ACCESS_CODE_RECIPIENT_EMAILS:'qa-recipient@example.invalid',
 RESEND_API_KEY:'qa-resend-not-real',TERRENO_V2_ALLOWED_ORIGINS:qaOrigin,ACCESS_SESSION_HOURS:'4',TERRENO_TRUSTED_INGRESS:'true',TERRENO_INGRESS_SECRET:ingressSecret
}))Deno.env.set(key,value)
try{
 for(const slug of ['request-daily-code-v2','verify-daily-code-v2','validate-access-session-v2','get-access-users-v2','admin-users-v2','terreno-seguro-v2']){
  // Capture the same exported entrypoint's Deno.serve callback; all requests still pass through native HTTP.
  ;(Deno as any).serve=(fn:any)=>{handlers.set(slug,fn);return {}}
  await import('../supabase/functions/'+slug+'/index.ts')
  if(!handlers.has(slug))throw Error('Handler no registrado: '+slug)
 }
 ;(Deno as any).serve=nativeServe
 const A='10000000-0000-4000-8000-000000000001',B='10000000-0000-4000-8000-000000000002'
 const date=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
 const check=(value:any,msg:string)=>{if(!value)throw Error(msg)}
 async function call(slug:string,body:any=null,token='',status=200,origin=qaOrigin){
  const ingress=['request-daily-code-v2','verify-daily-code-v2'].includes(slug)?await firmarIngreso(ingressSecret,'203.0.113.8',slug,body):{}
  const response=await fetch(base+'/functions/v1/'+slug,{method:body===null?'GET':'POST',headers:{Origin:origin,'Content-Type':'application/json',...ingress,...(token?{Authorization:'Bearer '+token}:{})},...(body!==null?{body:JSON.stringify(body)}:{})})
  if(!/^[a-f0-9-]{36}$/.test(response.headers.get('X-Request-Id')||''))throw Error('Falta correlación de solicitud')
  const json=await response.json()
  if(response.status!==status)throw Error(slug+': HTTP '+response.status+' esperado '+status+' '+JSON.stringify({error:json.error,code:json.code}))
  return json
 }
 const directOtp=await fetch(base+'/functions/v1/request-daily-code-v2',{method:'POST',headers:{'Content-Type':'application/json','CF-Connecting-IP':'203.0.113.8'},body:JSON.stringify({userId:A})})
 check(directOtp.status===403,'OTP directo elude ingreso confiable')
 const list=await call('get-access-users-v2')
 check(list.users.length===2&&list.users.every((u:any)=>Object.keys(u).sort().join(',')==='id,initials'),'selector no mínimo')
 async function login(user:string){
  const count=mails.length
  await call('request-daily-code-v2',{userId:user})
  check(mails.length===count+1,'correo OTP no generado')
  const code=String(mails.at(-1).text||'').match(/\b\d{6}\b/)?.[0]
  check(code,'código ficticio no encontrado')
  await call('request-daily-code-v2',{userId:user},'',429)
  await call('verify-daily-code-v2',{user_id:user,code:code==='000000'?'111111':'000000'},'',401)
  const session=await call('verify-daily-code-v2',{user_id:user,code})
  check(/^v2[.][a-f0-9]{64}$/.test(session.access_token),'token inválido')
  const verified=await call('validate-access-session-v2',{},session.access_token)
  check(verified.user_id===user,'sesión no corresponde')
  return session.access_token as string
 }
 const ta=await login(A),tb=await login(B)
 await call('admin-users-v2',{action:'list'},ta,403)
 const admin=await call('admin-users-v2',{action:'list'},tb)
 check(admin.users.length===2,'administración no disponible')
 const rpc=async(action:string,payload:any,token=ta,status=200)=>(await call('terreno-seguro-v2',{action,payload},token,status)).data
 const load=await rpc('crear_carga',{fecha:date})
 check(load.user_id===A,'carga ajena')
 const fila={id_notificacion:'87654321',fecha_certificacion:date,carga_id:load.id,hora:'0910',codigo:'D1',observacion:'.',comentarios:'',es_no_urbana:false,geolocalizacion_fuente:'manual',codigo_lote:'QA'}
 const op={propietario:A,operacion_id:crypto.randomUUID(),filas:[fila]}
 await rpc('replay_offline',op,tb,403)
 const first=await rpc('replay_offline',op),again=await rpc('replay_offline',op)
 check(first.reutilizado===false&&again.reutilizado===true,'recibo no idempotente')
 const rows=await rpc('consultar_registros',{inicio:date,fin:date,offset:0,limit:500})
 check(rows.count===1&&rows.data[0].id_notificacion===fila.id_notificacion,'registro no visible')
 const rec={propietario:A,operacion_id:crypto.randomUUID(),asignar_carga:true,filas:[{...fila,id_notificacion:'87654322',carga_id:null}]}
 const recovered=await rpc('replay_offline',rec)
 check(recovered.resultado.carga_id===load.id,'recuperación sin carga incorrecta')
 // Atomic batch: the second row is a duplicate; the first and audit must roll back.
 const lote={propietario:A,operacion_id:crypto.randomUUID(),filas:[{...fila,id_notificacion:'87654323'},{...fila,id_notificacion:'87654321'}]}
 await rpc('replay_offline',lote,ta,409)
 const afterFailure=await rpc('consultar_registros',{inicio:date,fin:date,offset:0,limit:500})
 check(afterFailure.count===2,'lote fallido insertó registros parciales')
 const batch={...lote,operacion_id:crypto.randomUUID(),filas:[{...fila,id_notificacion:'87654323'},{...fila,id_notificacion:'87654324'}]}
 check((await rpc('replay_offline',batch)).resultado.count===2,'lote incompleto')
 check((await rpc('replay_offline',batch)).reutilizado===true,'lote duplicado')
 const allRows=await rpc('consultar_registros',{inicio:date,fin:date,offset:0,limit:500})
 check(allRows.count===4,'conteo de lote incorrecto')
 const id=Number(allRows.data.find((r:any)=>r.id_notificacion==='87654323').id)
 const cambios={codigo:'D2',hora:'0920',observacion:'.',comentarios:'QA edición',es_no_urbana:true,codigo_lote:'QA'}
 await rpc('actualizar',{id,cambios},ta)
 const updated=await rpc('consultar_registros',{inicio:date,fin:date,offset:0,limit:500})
 check(updated.data.find((r:any)=>Number(r.id)===id).codigo==='D2','edición no aplicada')
 await rpc('eliminar',{id,motivo:'Prueba QA'},ta)
 const afterDelete=await rpc('consultar_registros',{inicio:date,fin:date,offset:0,limit:500})
 check(afterDelete.count===3,'eliminación no aplicada')
 const report=await rpc('cerrar_carga',{fecha:date,carga_id:load.id})
 check(report.estado==='enviado','reporte no aceptado')
 await rpc('replay_offline',{...op,operacion_id:crypto.randomUUID(),filas:[{...fila,id_notificacion:'87654325'}]},ta,403)
 check(mails.length===3&&mails.at(-1).attachments?.[0]?.filename.endsWith('.xlsx'),'adjunto XLSX faltante')
 const reportAgain=await rpc('cerrar_carga',{fecha:date,carga_id:load.id})
 check(reportAgain.estado==='enviado'&&mails.length===3,'correo duplicado')
 const diag=await call('admin-users-v2',{action:'diagnostico'},tb)
 check(diag.diagnostico.reportes_aceptados_24h===1,'diagnóstico no refleja reporte')
 await call('admin-users-v2',{action:'diagnostico'},ta,403)
 const filter={action:'auditoria',inicio:date,fin:date,tipo:'registros',limit:2}
 const page=await call('admin-users-v2',filter,tb)
 check(page.eventos.length===2&&page.siguiente!=null,'paginación auditoría incorrecta')
 const next=await call('admin-users-v2',{...filter,antes_id:page.siguiente},tb)
 check(next.eventos.length===2&&next.eventos.every((r:any)=>r.id<page.siguiente),'cursor auditoría incorrecto')
 await call('admin-users-v2',filter,ta,403)
 const direct=await fetch(base+'/rest/v1/notificaciones_terreno?select=id')
 check(!direct.ok,'REST anónimo expuesto')
 await call('validate-access-session-v2',{action:'logout'},ta)
 await rpc('consultar_registros',{inicio:date,fin:date,offset:0,limit:500},ta,401)
 await call('admin-users-v2',{action:'set_active',id:A,active:false},tb)
 await call('request-daily-code-v2',{userId:A},'',429)
 await call('get-access-users-v2',null,'',403,'https://unexpected.invalid')
 console.log('PASS: 6 handlers reales Deno / HTTP / Supabase JS / PostgREST / PostgreSQL; acceso OTP con ingreso firmado, permisos, admin, registro, lote atómico, edición, eliminación, replay, recuperación, cierre, XLSX, revocación, diagnóstico y auditoría paginada. 3 correos simulados; cero red externa.')
}finally{
 ;(Deno as any).serve=nativeServe
 await server.shutdown()
}
