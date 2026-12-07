import test from 'node:test'
import assert from 'node:assert/strict'
import {PGlite} from '@electric-sql/pglite'
import {readFile} from 'node:fs/promises'
import {observarV2} from '../supabase/functions/_shared/observabilidad-v2.js'
const A='10000000-0000-4000-8000-000000000001',B='10000000-0000-4000-8000-000000000002'
test('telemetría no incluye credenciales, datos personales o excepciones; correlación generada por servidor',async()=>{
 const logs=[]
 const req=new Request('https://qa.invalid/private?email=qa@example.invalid',{method:'POST',headers:{Authorization:'Bearer secreto','X-Request-Id':'injected'},body:'RIT-FICTICIO'})
 const ok=observarV2('qa-v2',async()=>new Response('secreto',{status:201,headers:{'X-Request-Id':'fake'}}),e=>logs.push(e))
 const r=await ok(req)
 assert.equal(r.status,201);assert.equal(await r.text(),'secreto')
 assert.equal(r.headers.get('X-Request-Id'),logs[0].request_id)
 assert.notEqual(logs[0].request_id,'injected')
 assert.match(logs[0].request_id,/^[a-f0-9-]{36}$/)
 assert.deepEqual(Object.keys(logs[0]).sort(),['duration_ms','endpoint','event','level','request_id','status'])
 const fail=observarV2('qa-v2',async()=>{throw Error('password secreto qa@example.invalid')},e=>logs.push(e))
 const failure=await fail(req)
 assert.equal(failure.status,503);assert.equal(logs[1].level,'error')
 for(const secret of ['secreto','qa@example.invalid','RIT-FICTICIO','injected','password'])assert.ok(!JSON.stringify(logs).includes(secret))
 assert.ok(!(await failure.text()).includes('password'))
 const safe=observarV2('qa-v2',async()=>new Response(null,{status:204}),()=>{throw Error('logger failure')})
 assert.equal((await safe(req)).status,204)
})
test('diagnóstico y auditoría solo para administradores, paginación sin datos brutos',async()=>{
 const db=new PGlite()
 try{
  const draft=name=>readFile(new URL('../supabase/drafts/'+name+'.sql',import.meta.url),'utf8')
  await db.exec(await readFile(new URL('./fixtures/esquema-publico.sql',import.meta.url),'utf8'))
  for(const name of ['auditoria_consultas_v2','cargas_seguras_v2','limites_acceso_v2','sesiones_admin_v2','retencion_seguridad_v2','observabilidad_v2'])await db.exec(await draft(name))
  await db.query("insert into public.users(id,initials,email,role) values($1,'ADM','admin@example.invalid','admin'),($2,'QA','qa@example.invalid','user')",[A,B])
  await db.query("insert into public.terreno_auditoria_v2(actor_id,accion,registro_id,antes,despues) values($1,'insertar',11,null,'{\"rit\":\"QA PRIVADO\"}'),($1,'actualizar',12,'{\"codigo\":\"D1\",\"latitud\":1234}','{\"codigo\":\"D2\",\"latitud\":1234}'),($1,'eliminar',13,'{\"observacion\":\"SECRETO\"}',null)",[B])
  await db.query("insert into public.terreno_admin_auditoria_v2(actor_id,objetivo_id,accion,antes,despues) values($1,$2,'set_role','{\"role\":\"user\"}','{\"role\":\"admin\"}')",[A,B])
  await db.query("insert into public.terreno_sesiones_v2(token_hash,user_id,expira_en) values(repeat('a',64),$1,now()+interval '1 hour')",[B])
  await db.query("insert into public.terreno_limites_global_v2 values('solicitar',now(),31)")
  const rpc=async(actor,action,p)=>(await db.query('select public.terreno_diagnostico_v2($1,$2,$3::jsonb) as r',[actor,action,JSON.stringify(p)])).rows[0].r
  await db.exec('set role service_role')
  await assert.rejects(rpc(B,'diagnostico',{}),e=>e.code==='42501')
  const d=(await rpc(A,'diagnostico',{})).diagnostico
  assert.equal(d.sesiones_activas,1);assert.deepEqual(d.bloqueos_globales,['solicitar'])
  const day=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
  const range={inicio:day,fin:day,tipo:'registros',limit:2}
  await assert.rejects(rpc(B,'auditoria',range),e=>e.code==='42501')
  const page=await rpc(A,'auditoria',range)
  assert.equal(page.eventos.length,2);assert.equal(page.eventos[0].registro_id,13)
  assert.deepEqual(page.eventos[1].campos,['codigo'])
  const next=await rpc(A,'auditoria',{...range,antes_id:page.siguiente})
  assert.equal(next.eventos.length,1);assert.equal(next.eventos[0].registro_id,11);assert.equal(next.siguiente,null)
  const admin=await rpc(A,'auditoria',{...range,tipo:'usuarios'})
  assert.equal(admin.eventos[0].rol_nuevo,'admin')
  for(const secret of ['QA PRIVADO','SECRETO','1234','@example.invalid','D1','D2'])assert.ok(!JSON.stringify([page,next,admin,d]).includes(secret))
  await assert.rejects(rpc(A,'auditoria',{...range,limit:101}),e=>e.code==='22023')
  await db.exec('reset role;set role anon')
  await assert.rejects(rpc(A,'diagnostico',{}),e=>e.code==='42501')
 }finally{await db.close()}
})
