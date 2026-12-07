import test from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { readFile } from 'node:fs/promises'
import { createHandler, rpcForAction } from '../supabase/functions/terreno-seguro-v2/handler.js'
import { createReportProcessor } from '../supabase/functions/_shared/procesar-reporte-v2.js'
import { createAccessGuard } from '../supabase/functions/_shared/limitar-acceso-v2.js'
const A='10000000-0000-4000-8000-000000000001',B='10000000-0000-4000-8000-000000000002',ADMIN='10000000-0000-4000-8000-000000000003'
const OP='20000000-0000-4000-8000-000000000001',DAY='2026-12-07',origin='https://test.invalid'
const draft=name=>readFile(new URL('../supabase/drafts/'+name+'.sql',import.meta.url),'utf8')
const tokens=new Map([['token-a',A],['token-b',B],['token-admin',ADMIN]])
test('integración API, SQL y trigger real, corte de permisos y reversión sin datos reales',async()=>{
 const db=new PGlite()
 try{
  await db.exec(await readFile(new URL('./fixtures/esquema-publico.sql',import.meta.url),'utf8'))
  for(const name of ['auditoria_consultas_v2','terreno_mutacion_v2','cargas_seguras_v2','limites_acceso_v2','offline_seguro_v2'])await db.exec(await draft(name))
  await db.query("insert into public.users(id,initials,email,role) values($1,'QA1','qa1@example.invalid','user'),($2,'QA2','qa2@example.invalid','user'),($3,'ADM','adm@example.invalid','admin')",[A,B,ADMIN])
  const query=async(name,args,params)=>{
    const r=await db.query('select public.'+name+'('+args+') as result',params)
    return r.rows[0].result
  }
  const route=rpcForAction
  const handler=createHandler({
   origins:[origin],
   verifySession:async bearer=>{
    const id=tokens.get(bearer.replace(/^Bearer /,''))
    if(!id)return {ok:false}
    const {rows}=await db.query('select active from public.users where id=$1',[id])
    return {ok:rows[0]?.active===true,user_id:id,session_expires_at:new Date(Date.now()+60000).toISOString()}
   },
   execute:async(actor,action,payload)=>{
    try{return {data:await query(route(action),'$1::uuid,$2,$3::jsonb',[actor,action,JSON.stringify(payload)])}}
    catch(error){return {error:{code:error.code,message:error.message}}}
   }
  })
  async function call(token,action,payload,expected=200){
   const r=await handler(new Request(origin+'/api',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify({action,payload})}))
   const body=await r.json();assert.equal(r.status,expected,JSON.stringify(body));return body.data
  }
  await db.exec('set role anon')
  assert.equal(Number((await db.query('select count(*) as n from public.users')).rows[0].n),3)
  await db.exec('reset role; set role service_role')
  await call(null,'crear_carga',{fecha:DAY},401)
  const c=await call('token-a','crear_carga',{fecha:DAY})
  assert.equal(c.user_id,A)
  assert.equal((await call('token-a','crear_carga',{fecha:DAY})).id,c.id)
  const fila={id_notificacion:'123456789',carga_id:c.id,fecha_certificacion:DAY,hora:'0930',codigo:'D1',observacion:'.',comentarios:'Prueba ficticia',es_no_urbana:false,rit:'FICTICIO',año:2026,codigo_lote:'QA'}
  await call('token-b','insertar',{filas:[fila]},403)
  assert.equal((await call('token-a','insertar',{filas:[fila]})).count,1)
  const range={inicio:DAY,fin:DAY,offset:0,limit:500}
  assert.equal((await call('token-a','consultar_carga_id',{carga_id:c.id})).id,c.id)
  assert.equal(await call('token-b','consultar_carga_id',{carga_id:c.id}),null)
  assert.deepEqual(await call('token-b','existe_notificacion',{id_notificacion:fila.id_notificacion,fecha:DAY}),{existe:true})
  assert.deepEqual(await call('token-a','existe_notificacion',{id_notificacion:'inexistente',fecha:DAY}),{existe:false})
  const rows=await call('token-a','consultar_registros',range)
  assert.equal(rows.count,1);const id=Number(rows.data[0].id)
  assert.equal((await call('token-b','consultar_registros',range)).count,0)
  assert.equal((await call('token-admin','consultar_registros',range)).count,1)
  const cambios={codigo:'D2',hora:'0931',observacion:'.',comentarios:'Editada',es_no_urbana:false,codigo_lote:'QA'}
  await call('token-b','actualizar',{id,cambios},403)
  await call('token-a','actualizar',{id,cambios})
  const op={propietario:A,operacion_id:OP,filas:[{...fila,id_notificacion:'987654321'}]}
  await call('token-b','replay_offline',op,403)
  assert.equal((await call('token-a','replay_offline',op)).reutilizado,false)
  assert.equal((await call('token-a','replay_offline',op)).reutilizado,true)
  assert.equal((await call('token-a','consultar_registros',range)).count,2)
  await call('token-admin','eliminar',{id,motivo:'Prueba de auditoría'})
  const audit=(await db.query('select accion,actor_user_id,actor_initials,datos_anteriores from public.auditoria_acciones')).rows
  assert.equal(audit.length,1);assert.equal(audit[0].actor_user_id,ADMIN);assert.equal(audit[0].actor_initials,'ADM');assert.equal(audit[0].datos_anteriores.codigo,'D2')
  assert.equal(Number((await db.query('select count(*) as n from public.terreno_auditoria_v2')).rows[0].n),4)
  await call('token-b','cerrar_carga',{fecha:DAY,carga_id:c.id},403)
  assert.equal((await call('token-a','cerrar_carga',{fecha:DAY,carga_id:c.id})).estado,'pendiente')
  assert.equal((await call('token-a','cerrar_carga',{fecha:DAY,carga_id:c.id})).reutilizado,true)
  assert.equal((await call('token-a','listar_reportes',{fecha:DAY}))[0].estado,'pendiente')
  await call('token-b','recuperar_reporte',{carga_id:c.id},403)
  let mails=0
  const worker=createReportProcessor({
    reserve:id=>query('terreno_reservar_reporte_v2','$1::uuid',[id]),
    render:async snapshot=>{assert.equal(snapshot.registros.length,1);return {count:1}},
    send:async()=>{mails++;return {id:'fake-resend-id'}},
    finish:(id,attempt,state,provider)=>query('terreno_resultado_reporte_v2','$1::uuid,$2::uuid,$3,$4',[id,attempt,state,provider])
  })
  assert.equal((await worker(c.id)).status,'sent')
  assert.equal((await worker(c.id)).status,'not_reserved');assert.equal(mails,1)
  const guard=createAccessGuard({consume:async(user,operation)=>({data:await query('terreno_limitar_acceso_v2','$1::uuid,$2',[user,operation])})})
  assert.equal((await guard(A,'solicitar')).allowed,true);assert.equal((await guard(A,'solicitar')).status,429)
  for(let i=0;i<5;i++)assert.equal((await guard(A,'verificar')).allowed,true)
  assert.equal((await guard(A,'verificar')).status,429)
  await db.exec('reset role')
  await db.exec(await draft('corte_permisos_v2'))
  for(const role of ['anon','authenticated']){
   await db.exec('set role '+role)
   for(const table of ['users','notificaciones_terreno','cargas_terreno','daily_access_codes','auditoria_acciones'])await assert.rejects(db.query('select count(*) from public.'+table),e=>e.code==='42501')
   await assert.rejects(db.query("select public.eliminar_notificacion_auditada($1,'no',$2::uuid)",[id,A]),e=>e.code==='42501')
   await db.exec('reset role')
  }
  await db.exec('set role service_role')
  assert.equal((await call('token-a','consultar_registros',range)).count,1)
  const next=await call('token-a','crear_carga',{fecha:DAY});assert.notEqual(next.id,c.id)
  await call('token-a','insertar',{filas:[{...fila,carga_id:next.id,id_notificacion:'111111111'}]})
  const latest=await call('token-a','consultar_registros',range)
  await call('token-a','eliminar',{id:Number(latest.data[0].id),motivo:'Prueba después del corte'})
  assert.equal(Number((await db.query('select count(*) as n from public.auditoria_acciones')).rows[0].n),2)
  await db.exec('reset role')
  await db.exec(await draft('revertir_corte_permisos_v2'))
  await db.exec('set role anon')
  assert.equal(Number((await db.query('select count(*) as n from public.users')).rows[0].n),3)
  assert.equal(Number((await db.query('select count(*) as n from public.notificaciones_terreno')).rows[0].n),1)

  const diaOffline='2026-12-06'
  const sinCarga={...fila,id_notificacion:'QA-RECUPERADO',fecha_certificacion:diaOffline,carga_id:null}
  const recuperar={propietario:A,operacion_id:'20000000-0000-4000-8000-000000000099',filas:[sinCarga],asignar_carga:true}
  await db.exec('reset role;set role service_role')
  await call('token-b','replay_offline',recuperar,403)
  await call('token-a','replay_offline',{...recuperar,asignar_carga:false},400)
  const rec=await call('token-a','replay_offline',recuperar)
  assert.equal(rec.reutilizado,false);assert.ok(rec.resultado.carga_id)
  assert.equal((await call('token-a','replay_offline',recuperar)).resultado.carga_id,rec.resultado.carga_id)
  assert.equal(Number((await db.query("select count(*) as n from public.notificaciones_terreno where id_notificacion='QA-RECUPERADO'")).rows[0].n),1)
 }finally{await db.close()}
})
