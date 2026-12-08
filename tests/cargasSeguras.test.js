import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { createHandler,validateAction } from '../supabase/functions/terreno-seguro-v2/handler.js'
import { createAccessGuard } from '../supabase/functions/_shared/limitar-acceso-v2.js'
const a='10000000-0000-4000-8000-000000000001',b='10000000-0000-4000-8000-000000000002'
const disabled='10000000-0000-4000-8000-000000000003',day='2026-12-07'
const sql=async name=>readFile(new URL('../supabase/drafts/'+name,import.meta.url),'utf8')
test('creación y cierre SQL: identidad, idempotencia, snapshot, outbox y permisos',async()=>{
 const db=new PGlite()
 try{
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
  create table public.users(id uuid primary key,active boolean not null,role text not null,initials text,email text);
  create table public.cargas_terreno(id uuid primary key default gen_random_uuid(),user_id uuid references public.users,fecha_certificacion date not null,estado text not null,creada_en timestamptz default now(),cerrada_en timestamptz);
  create unique index carga_activa on public.cargas_terreno(fecha_certificacion,user_id) where estado='activa';
  create table public.notificaciones_terreno(id bigint primary key,carga_id uuid references public.cargas_terreno,codigo text);
  grant all on all tables in schema public to service_role;`)
  await db.query("insert into public.users(id,active,role) values($1,true,'user'),($2,true,'user'),($3,false,'user')",[a,b,disabled])
  await db.exec(await sql('cargas_seguras_v2.sql'))
  await db.exec(await sql('limites_acceso_v2.sql'))
  const rpc=async(actor,action,payload)=>(await db.query('select public.terreno_carga_v2($1::uuid,$2,$3::jsonb) as r',[actor,action,JSON.stringify(payload)])).rows[0].r
  const limit=async(user,operation)=>(await db.query('select public.terreno_limitar_acceso_v2($1::uuid,$2) as r',[user,operation])).rows[0].r
  for(const role of ['anon','authenticated']){
   await db.exec('set role '+role)
   await assert.rejects(rpc(a,'crear_carga',{fecha:day}),e=>e.code==='42501')
   await assert.rejects(limit(a,'verificar'),e=>e.code==='42501')
   await assert.rejects(db.query('select snapshot from public.terreno_reportes_v2'),e=>e.code==='42501')
   await db.exec('reset role')
  }
  await db.exec('set role service_role')
  await assert.rejects(rpc(disabled,'crear_carga',{fecha:day}),e=>e.code==='42501')
  const c=await rpc(a,'crear_carga',{fecha:day})
  assert.equal(c.user_id,a)
  assert.equal((await rpc(a,'crear_carga',{fecha:day})).id,c.id)
  await db.query("insert into public.notificaciones_terreno values(1,$1,'D1')",[c.id])
  await assert.rejects(rpc(b,'cerrar_carga',{fecha:day,carga_id:c.id}),e=>e.code==='42501')
  await assert.rejects(rpc(a,'cerrar_carga',{fecha:'2026-12-06',carga_id:c.id}),e=>e.code==='22023')
  assert.equal((await db.query('select estado from public.cargas_terreno')).rows[0].estado,'activa')
  const close=await rpc(a,'cerrar_carga',{fecha:day,carga_id:c.id})
  assert.equal(close.estado,'pendiente');assert.equal(close.reutilizado,false)
  assert.equal((await rpc(a,'cerrar_carga',{fecha:day,carga_id:c.id})).reutilizado,true)
  const reserve=async()=>(await db.query('select public.terreno_reservar_reporte_v2($1) as r',[c.id])).rows[0].r
  const report=(await rpc(a,'listar_reportes',{fecha:day}))[0]
  assert.equal(report.estado,'pendiente');assert.equal(report.numero_carga,1);assert.equal(report.notificaciones,1)
  assert.equal(report.enviado_en,null);assert.ok(report.cerrada_en);assert.equal('snapshot' in report,false)
  assert.equal('proveedor_id' in report,false)
  assert.deepEqual(await rpc(b,'listar_reportes',{fecha:day}),[])
  await assert.rejects(rpc(b,'recuperar_reporte',{carga_id:c.id}),e=>e.code==='42501')
  assert.equal((await rpc(a,'recuperar_reporte',{carga_id:c.id})).estado,'pendiente')
  const job=await reserve();assert.equal(job.snapshot.registros.length,1);assert.equal(await reserve(),null)
  assert.equal((await rpc(a,'recuperar_reporte',{carga_id:c.id})).estado,'enviando')
  await db.query("update public.terreno_reportes_v2 set iniciado_en=now()-interval '11 minutes' where carga_id=$1",[c.id])
  assert.equal((await rpc(a,'recuperar_reporte',{carga_id:c.id})).estado,'revision')
  assert.equal((await rpc(a,'listar_reportes',{fecha:day}))[0].estado,'revision')
  assert.equal(await reserve(),null)
  const result=async(id,state,provider)=>(await db.query('select public.terreno_resultado_reporte_v2($1,$2,$3,$4) as r',[c.id,id,state,provider])).rows[0].r
  assert.equal(await result(a,'enviado','fake'),false)
  assert.equal(await result(job.intento_id,'enviado','fake-provider'),true)
  assert.equal(await result(job.intento_id,'revision',null),false)
  assert.equal((await rpc(a,'cerrar_carga',{fecha:day,carga_id:c.id})).estado,'enviado')
  const second=await rpc(a,'crear_carga',{fecha:day})
  assert.notEqual(second.id,c.id)
  await db.query("update public.cargas_terreno set creada_en=now()+interval '1 second' where id=$1",[second.id])
  await rpc(a,'cerrar_carga',{fecha:day,carga_id:second.id})
  await db.exec('reset role')
  await db.exec(await sql('actualizar_resumen_reportes_v2.sql'))
  await db.exec('set role service_role')
  const reports=await rpc(a,'listar_reportes',{fecha:day})
  assert.equal(reports.length,2);assert.equal(reports[0].numero_carga,2);assert.equal(reports[0].notificaciones,0)
  assert.equal(reports[1].numero_carga,1);assert.equal(reports[1].notificaciones,1);assert.ok(reports[1].enviado_en)
  assert.deepEqual(await rpc(b,'listar_reportes',{fecha:day}),[])
  assert.equal((await limit(a,'solicitar')).allowed,true)
  assert.equal((await limit(a,'solicitar')).allowed,false)
  for(let i=0;i<5;i++)assert.equal((await limit(a,'verificar')).allowed,true)
  const blocked=await limit(a,'verificar');assert.equal(blocked.allowed,false);assert.ok(blocked.retry_after>0)
  assert.equal((await limit(b,'verificar')).allowed,true)
  assert.equal((await limit(disabled,'verificar')).allowed,false)
  await db.query("update public.terreno_limites_acceso_v2 set inicio=now()-interval '16 minutes' where usuario_id=$1 and operacion='verificar'",[a])
  assert.equal((await limit(a,'verificar')).allowed,true)
 }finally{await db.close()}
})
test('API de cargas rechaza actor inyectado, fecha inválida y carga sin ID',()=>{
 assert.equal(validateAction({action:'crear_carga',payload:{fecha:day,user_id:b}}),null)
 assert.equal(validateAction({action:'crear_carga',payload:{fecha:'2026-02-30'}}),null)
 assert.equal(validateAction({action:'cerrar_carga',payload:{fecha:day}}),null)
 assert.ok(validateAction({action:'crear_carga',payload:{fecha:day}}))
})
test('limitador en Edge falla cerrado ante error y devuelve 429 al alcanzar límite',async()=>{
 const make=consume=>createAccessGuard({consume})
 assert.equal((await make(async()=>({error:{}}))(a,'verificar')).status,503)
 assert.equal((await make(async()=>{throw Error('network')})(a,'verificar')).status,503)
 assert.deepEqual(await make(async()=>({data:{allowed:false,retry_after:90}}))(a,'solicitar'),{allowed:false,status:429,retryAfter:90})
 assert.equal((await make(async()=>({data:{allowed:true}}))(a,'verificar')).allowed,true)
})
