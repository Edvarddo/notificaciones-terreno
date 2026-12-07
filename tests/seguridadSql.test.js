import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
const A='10000000-0000-4000-8000-000000000001'
const B='10000000-0000-4000-8000-000000000002'
const ADMIN='10000000-0000-4000-8000-000000000003'
const DISABLED='10000000-0000-4000-8000-000000000004'
const C='20000000-0000-4000-8000-000000000001'
const OTHER='20000000-0000-4000-8000-000000000002'
const CLOSED='20000000-0000-4000-8000-000000000003'
const day='2026-12-07'
const fixture=`
create role anon; create role authenticated; create role service_role bypassrls;
create table public.users(id uuid primary key, active boolean not null, role text not null);
create table public.cargas_terreno(id uuid primary key, user_id uuid references public.users, estado text not null, fecha_certificacion date not null, creada_en timestamptz default now(), cerrada_en timestamptz);
create table public.notificaciones_terreno(
 id bigint generated always as identity primary key, id_notificacion text, fecha_certificacion date not null,
 hora char(4) not null, codigo text not null, observacion text not null, comentarios text,
 es_no_urbana boolean not null, geolocalizacion_fuente text, latitud double precision, longitud double precision,
 codigo_lote text, carga_id uuid references public.cargas_terreno, rit varchar, "año" integer,
 unique(id_notificacion,fecha_certificacion));
create table public.auditoria_acciones(id bigint generated always as identity primary key, actor_user_id uuid, registro_id bigint, motivo text);
create function public.eliminar_notificacion_auditada(p_id bigint,p_motivo text,p_usuario_id uuid) returns jsonb language plpgsql as $$
declare v public.notificaciones_terreno%rowtype;
begin
 delete from public.notificaciones_terreno where id=p_id returning * into v;
 insert into public.auditoria_acciones(actor_user_id,registro_id,motivo) values(p_usuario_id,p_id,p_motivo);
 return to_jsonb(v);
end $$;
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;
grant usage,select on all sequences in schema public to service_role;
`
const rpcSql=await readFile(new URL('../supabase/drafts/terreno_mutacion_v2.sql',import.meta.url),'utf8')
const row=(id,carga=C)=>({id_notificacion:id,carga_id:carga,fecha_certificacion:day,hora:'0900',codigo:'D1',observacion:'.',es_no_urbana:false})
test('RPC real en PostgreSQL aislado: grants, propietario, lote atómico y auditoría',async()=>{
 const db=new PGlite()
 try{
  await db.exec(fixture)
  await db.query("insert into public.users values ($1,true,'user'),($2,true,'user'),($3,true,'admin'),($4,false,'user')",[A,B,ADMIN,DISABLED])
  await db.query("insert into public.cargas_terreno(id,user_id,estado,fecha_certificacion) values ($1,$2,'activa',$5),($3,$4,'activa',$5),($6,$2,'cerrada',$5)",[C,A,OTHER,B,day,CLOSED])
  await db.exec(await readFile(new URL('../supabase/drafts/auditoria_consultas_v2.sql',import.meta.url),'utf8'))
  await db.exec(rpcSql)
  await db.exec(await readFile(new URL('../supabase/drafts/offline_seguro_v2.sql',import.meta.url),'utf8'))
  const rpc=(actor,action,payload)=>db.query('select public.terreno_mutacion_v2($1::uuid,$2,$3::jsonb) as result',[actor,action,JSON.stringify(payload)])
  const count=async()=>Number((await db.query('select count(*) as n from public.notificaciones_terreno')).rows[0].n)
  for(const role of ['anon','authenticated']){
   await db.exec('set role '+role)
   await assert.rejects(rpc(A,'insertar',{filas:[row('001')]}),e=>e.code==='42501')
   await db.exec('reset role')
  }
  await db.exec('set role service_role')
  assert.equal((await rpc(A,'insertar',{filas:[row('001')]})).rows[0].result.count,1)
  assert.equal(await count(),1)
  for(const [actor,carga] of [[A,OTHER],[A,CLOSED],[DISABLED,C]]){
    await assert.rejects(rpc(actor,'insertar',{filas:[row('002',carga)]}),e=>e.code==='42501')
  }
  await assert.rejects(rpc(A,'insertar',{filas:[row('002'),row('003',OTHER)]}),e=>e.code==='42501')
  await assert.rejects(rpc(A,'insertar',{filas:[row('002'),row('001')]}),e=>e.code==='23505')
  await assert.rejects(rpc(A,'insertar',{filas:[{...row('004'),fecha_certificacion:'2026-12-06'}]}),e=>e.code==='22023')
  assert.equal(await count(),1)
  const id=Number((await db.query('select id from public.notificaciones_terreno')).rows[0].id)
  await assert.rejects(rpc(B,'eliminar',{id,motivo:'x'}),e=>e.code==='42501')
  await assert.rejects(rpc(B,'actualizar',{id,cambios:{codigo:'D2'}}),e=>e.code==='42501')
  await rpc(A,'actualizar',{id,cambios:{codigo:'D2'}})
  assert.equal((await db.query('select codigo from public.notificaciones_terreno')).rows[0].codigo,'D2')
  await rpc(ADMIN,'eliminar',{id,motivo:'Prueba administrativa'})
  assert.equal(await count(),0)
  assert.deepEqual((await db.query('select actor_user_id,motivo from public.auditoria_acciones')).rows,[{actor_user_id:ADMIN,motivo:'Prueba administrativa'}])
  const audit=(await db.query('select actor_id,accion,antes,despues from public.terreno_auditoria_v2 order by id')).rows
  assert.equal(audit.length,3);assert.equal(audit[0].accion,'insertar');assert.equal(audit[1].antes.codigo,'D1');assert.equal(audit[1].despues.codigo,'D2');assert.equal(audit[2].actor_id,ADMIN)
  const replay=async(actor,p)=>(await db.query('select public.terreno_replay_v2($1,$2,$3::jsonb) as r',[actor,'replay_offline',JSON.stringify(p)])).rows[0].r
  const op={propietario:A,operacion_id:'30000000-0000-4000-8000-000000000001',filas:[row('005')]}
  await assert.rejects(replay(B,op),e=>e.code==='42501')
  assert.equal((await replay(A,op)).reutilizado,false)
  assert.equal((await replay(A,op)).reutilizado,true)
  assert.equal(await count(),1)
  await assert.rejects(replay(A,{...op,filas:[row('006')]}),e=>e.code==='22023')
  await assert.rejects(replay(A,{...op,operacion_id:'30000000-0000-4000-8000-000000000002'}),e=>e.code==='23505')
  assert.equal(Number((await db.query('select count(*) as n from public.terreno_offline_recibos_v2')).rows[0].n),1)
  const read=async(actor,action,p)=>(await db.query('select public.terreno_consulta_v2($1,$2,$3::jsonb) as r',[actor,action,JSON.stringify(p)])).rows[0].r
  const range={inicio:day,fin:day,offset:0,limit:500}
  assert.equal((await read(A,'consultar_registros',range)).count,1)
  assert.equal((await read(B,'consultar_registros',range)).count,0)
  assert.equal((await read(ADMIN,'consultar_registros',range)).count,1)
  await assert.rejects(read(DISABLED,'consultar_registros',range),e=>e.code==='42501')
  const agg=(await db.query('select public.terreno_resumen_publico_v2($1,$1) as r',[day])).rows[0].r
  assert.deepEqual(Object.keys(agg[0]).sort(),['fecha','notificaciones','puntos'])
  await db.exec('reset role; set role anon')
  await assert.rejects(read(A,'consultar_registros',range),e=>e.code==='42501')
  await assert.rejects(db.query('select * from public.terreno_auditoria_v2'),e=>e.code==='42501')
  await assert.rejects(replay(A,op),e=>e.code==='42501')
 }finally{await db.close()}
})
