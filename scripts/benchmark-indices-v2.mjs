// Reproducible local benchmark. No credentials, network or production data.
import {PGlite} from '@electric-sql/pglite'
import {readFile} from 'node:fs/promises'
const db=new PGlite()
try {
 await db.exec(await readFile(new URL('../tests/fixtures/esquema-publico.sql',import.meta.url),'utf8'))
 await db.exec(`insert into public.users(id,initials,email,role) select ('00000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,'QA'||i,'qa'||i||'@example.invalid','user' from generate_series(1,5) i;
 insert into public.cargas_terreno(id,fecha_certificacion,user_id,estado)
 select ('10000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,date '2026-01-01'+(i/5),('00000000-0000-4000-8000-'||lpad((i%5+1)::text,12,'0'))::uuid,'cerrada' from generate_series(1,122) i;
 insert into public.notificaciones_terreno(id_notificacion,fecha_certificacion,carga_id,hora,codigo,observacion,codigo_lote,es_no_urbana)
 select 'QA-'||g,c.fecha_certificacion,c.id,'0900','D1','.', 'LOTE-'||g/2,false
 from generate_series(1,6504) g join public.cargas_terreno c on c.id=('10000000-0000-4000-8000-'||lpad((g%122+1)::text,12,'0'))::uuid;
 insert into public.daily_access_codes(user_id,code_date,code_hash,expires_at,created_at)
 select ('00000000-0000-4000-8000-'||lpad((i%5+1)::text,12,'0'))::uuid,date '2026-01-01'+(i/5),'fake-hash-'||i, timestamptz '2026-01-01 00:00:00+00'+i*interval '1 hour',timestamptz '2026-01-01 00:00:00+00'+i*interval '1 hour' from generate_series(1,333) i;
 analyze;`)
 const queries={
  carga:"select * from public.notificaciones_terreno where carga_id='10000000-0000-4000-8000-000000000042' order by id desc",
  dia:"select * from public.notificaciones_terreno where fecha_certificacion=date '2026-01-09' order by id desc",
  usuario:"select * from public.cargas_terreno where user_id='00000000-0000-4000-8000-000000000003'",
  solicitud:"select id from public.daily_access_codes where user_id='00000000-0000-4000-8000-000000000003' and created_at>timestamptz '2026-01-13 00:00:00+00' limit 1",
  codigo:"select code_hash,expires_at from public.daily_access_codes where user_id='00000000-0000-4000-8000-000000000003' and code_date=date '2026-01-09' order by expires_at desc"
 }
 async function collect(){
  const out={}
  for(const [name,query] of Object.entries(queries)){
   const plans=[]
   for(let i=0;i<7;i++){const r=await db.query('explain (analyze,buffers,format json) '+query);plans.push(r.rows[0]['QUERY PLAN'][0])}
   const last=plans.at(-1),times=plans.map(x=>x['Execution Time']).sort((a,b)=>a-b)
   function nodes(p){return [p['Node Type']+(p['Index Name']?' '+p['Index Name']:''),...(p.Plans||[]).flatMap(nodes)]}
   out[name]={medianMs:times[3],plan:nodes(last.Plan),rows:last.Plan['Actual Rows']}
  }return out
 }
 const before=await collect()
 const indexes=(await readFile(new URL('../supabase/drafts/indices_v2.sql',import.meta.url),'utf8')).replaceAll('create index concurrently','create index')
 await db.exec(indexes);await db.exec('analyze')
 const after=await collect()
 console.log(JSON.stringify({rows:6504,cargas:122,codes:333,before,after},null,2))
}finally{await db.close()}
