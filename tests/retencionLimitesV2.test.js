import test from 'node:test'
import assert from 'node:assert/strict'
import {PGlite} from '@electric-sql/pglite'
import {readFile} from 'node:fs/promises'
const A='10000000-0000-4000-8000-000000000001',B='10000000-0000-4000-8000-000000000002'
const draft=name=>readFile(new URL('../supabase/drafts/'+name+'.sql',import.meta.url),'utf8')
test('límite global de OTP no permite saltarse el techo rotando IDs, ni crea filas por UUID inexistente',async()=>{
 const db=new PGlite()
 try{
  await db.exec(await readFile(new URL('./fixtures/esquema-publico.sql',import.meta.url),'utf8'))
  await db.exec(await draft('limites_acceso_v2'))
  await db.query("insert into public.users(id,initials,email) values($1,'QA','qa@example.invalid'),($2,'QB','qb@example.invalid')",[A,B])
  await db.exec('set role service_role')
  const limit=async id=>(await db.query("select public.terreno_limitar_acceso_v2($1,'solicitar') as r",[id])).rows[0].r
  for(let i=0;i<30;i++)assert.equal((await limit('20000000-0000-4000-8000-'+String(i).padStart(12,'0'))).allowed,false)
  assert.equal((await limit(A)).allowed,false)
  assert.equal((await db.query('select count(*)::int as n from public.terreno_limites_acceso_v2')).rows[0].n,0)
  assert.equal((await db.query('select intentos from public.terreno_limites_global_v2')).rows[0].intentos,31)
  await db.query("update public.terreno_limites_global_v2 set inicio=now()-interval '3 minutes'")
  assert.equal((await limit(A)).allowed,true)
  assert.equal((await limit(B)).allowed,true)
  assert.equal((await limit(A)).allowed,false)
  await db.exec('reset role;set role anon')
  await assert.rejects(db.query('select * from public.terreno_limites_global_v2'),e=>e.code==='42501')
 }finally{await db.close()}
})
test('retención de seguridad: simulación por defecto, lotes acotados, nunca borra códigos o auditoría',async()=>{
 const db=new PGlite()
 try{
  await db.exec(await readFile(new URL('./fixtures/esquema-publico.sql',import.meta.url),'utf8'))
  for(const name of ['limites_acceso_v2','sesiones_admin_v2','retencion_seguridad_v2'])await db.exec(await draft(name))
  await db.query("insert into public.users(id,initials,email) values($1,'QA','qa@example.invalid')",[A])
  await db.query("insert into public.terreno_sesiones_v2(token_hash,user_id,expira_en,revocada_en) values(repeat('a',64),$1,now()-interval '8 days',null),(repeat('b',64),$1,now()+interval '1 hour',null),(repeat('c',64),$1,now()-interval '1 hour',null),(repeat('d',64),$1,now()-interval '8 days',now()-interval '9 days')",[A])
  await db.query("insert into public.terreno_limites_acceso_v2 values($1,'solicitar',now()-interval '49 hours',1),($1,'verificar',now(),2)",[A])
  await db.query("insert into public.daily_access_codes(code_date,code_hash,expires_at,user_id) values(current_date-10,'synthetic',now()-interval '8 days',$1)",[A])
  await db.query("insert into public.terreno_limites_ip_v2 values(repeat('a',64),'solicitar',now()-interval '49 hours',2),(repeat('b',64),'solicitar',now(),1)")
  const count=async table=>(await db.query('select count(*)::int as n from public.'+table)).rows[0].n
  await db.exec('set role service_role')
  const preview=(await db.query('select public.terreno_retencion_seguridad_v2() as r')).rows[0].r
  assert.deepEqual(preview,{simulacion:true,sesiones_elegibles:2,limites_elegibles:1,limites_ip_elegibles:1,codigos_expirados_solo_conteo:1})
  assert.equal(await count('terreno_sesiones_v2'),4)
  assert.equal(await count('terreno_limites_acceso_v2'),2)
  const result=(await db.query('select public.terreno_retencion_seguridad_v2(false,1) as r')).rows[0].r
  assert.equal(result.sesiones_eliminadas,1);assert.equal(result.limites_eliminados,1)
  assert.equal(await count('terreno_sesiones_v2'),3)
  assert.equal(result.limites_ip_eliminados,1)
  assert.equal(await count('terreno_limites_ip_v2'),1)
  assert.equal(await count('daily_access_codes'),1)
  await assert.rejects(db.query('select public.terreno_retencion_seguridad_v2(false,1001)'),e=>e.code==='22023')
  await db.exec('reset role;set role anon')
  await assert.rejects(db.query('select public.terreno_retencion_seguridad_v2(false,1)'),e=>e.code==='42501')
 }finally{await db.close()}
})

test('límite por red impide que una IP agote por sí sola el límite global',async()=>{
 const db=new PGlite()
 try{
  await db.exec(await readFile(new URL('./fixtures/esquema-publico.sql',import.meta.url),'utf8'))
  await db.exec(await draft('limites_acceso_v2'))
  await db.query("insert into public.users(id,initials,email) values($1,'QA','qa@example.invalid')",[A])
  await db.exec('set role service_role')
  for(let i=0;i<15;i++)await db.query("select public.terreno_limitar_acceso_v2($1,'solicitar',$2)",[A,'a'.repeat(64)])
  assert.equal((await db.query("select intentos from public.terreno_limites_global_v2 where operacion='solicitar'")).rows[0].intentos,5)
  assert.equal((await db.query("select intentos from public.terreno_limites_ip_v2")).rows[0].intentos,6)
  await db.exec('reset role;set role anon')
  await assert.rejects(db.query('select * from public.terreno_limites_ip_v2'),e=>e.code==='42501')
 }finally{await db.close()}
})


test('límite exacto por red y recuperación: 5/2min y 20/15min',async()=>{
 const db=new PGlite()
 try{
  await db.exec(await readFile(new URL('./fixtures/esquema-publico.sql',import.meta.url),'utf8'))
  await db.exec(await draft('limites_acceso_v2'))
  const users=Array.from({length:21},(_,i)=>'30000000-0000-4000-8000-'+String(i).padStart(12,'0'))
  for(const [i,id] of users.entries())await db.query("insert into public.users(id,initials,email) values($1,$2,$3)",[id,'QA'+i,'qa'+i+'@example.invalid'])
  await db.exec('set role service_role')
  for(const [op,max,mins] of [['solicitar',5,2],['verificar',20,15]]){
   const limit=async(id,ip)=>(await db.query("select public.terreno_limitar_acceso_v2($1,$2,$3) r",[id,op,ip.repeat(64)])).rows[0].r
   for(let i=0;i<max;i++)assert.equal((await limit(users[i],'a')).allowed,true)
   const blocked=await limit(users[max],'a')
   assert.equal(blocked.allowed,false)
   assert.ok(blocked.retry_after>0&&blocked.retry_after<=mins*60)
   assert.equal((await limit(users[max],'b')).allowed,true)
   await db.query("update public.terreno_limites_ip_v2 set inicio=now()-($1::int+1)*interval '1 minute' where operacion=$2 and ip_hash=$3",[mins,op,'a'.repeat(64)])
   await db.query("update public.terreno_limites_acceso_v2 set inicio=now()-($1::int+1)*interval '1 minute' where operacion=$2",[mins,op])
   assert.equal((await limit(users[0],'a')).allowed,true)
  }
 }finally{await db.close()}
})
