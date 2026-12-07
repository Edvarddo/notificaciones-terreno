import test from 'node:test'
import assert from 'node:assert/strict'
import {PGlite} from '@electric-sql/pglite'
import {readFile} from 'node:fs/promises'
import {crearTokenV2,hashTokenV2,createSessionHandler,createAdminHandler} from '../supabase/functions/_shared/sesion-v2.js'
const A='10000000-0000-4000-8000-000000000001',B='10000000-0000-4000-8000-000000000002',origin='https://test.invalid'
test('sesiones y administración: tokens revocables, actor, auditoría y permisos SQL/HTTP',async()=>{
 const pg=new PGlite()
 try{
  await pg.exec(await readFile(new URL('./fixtures/esquema-publico.sql',import.meta.url),'utf8'))
  await pg.exec(await readFile(new URL('../supabase/drafts/sesiones_admin_v2.sql',import.meta.url),'utf8'))
  await pg.query("insert into public.users(id,initials,email,role) values($1,'ADM','admin@example.invalid','admin'),($2,'QA','qa@example.invalid','user')",[A,B])
  const query=async(sql,args)=>(await pg.query(sql,args)).rows[0].r
  const rpc=async(name,args)=>{
   try{
    const types={terreno_validar_sesion_v2:'$1::text',terreno_revocar_sesion_v2:'$1::text',terreno_admin_v2:'$1::uuid,$2::text,$3::jsonb'}
    return {data:await query('select public.'+name+'('+types[name]+') as r',Object.values(args).map(v=>typeof v==='object'?JSON.stringify(v):v))}
   }catch(e){return {error:{code:e.code}}}
  }
  const tokenA=crearTokenV2(),tokenB=crearTokenV2()
  assert.notEqual(tokenA,tokenB);assert.equal(await hashTokenV2('old.token'),null)
  const hashA=await hashTokenV2(tokenA),hashB=await hashTokenV2(tokenB)
  await pg.exec('set role service_role')
  const issue=(actor,hash)=>query("select public.terreno_crear_sesion_v2($1,$2,now()+interval '1 hour') as r",[actor,hash])
  await issue(A,hashA);await issue(B,hashB)
  const session=createSessionHandler({db:{rpc},origins:[origin]})
  const admin=createAdminHandler({db:{rpc},origins:[origin]})
  const request=(token,body={})=>new Request(origin+'/api',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)})
  assert.equal((await session(request(tokenA))).status,200)
  assert.equal((await session(request('old.token'))).status,401)
  assert.equal((await admin(request(tokenB,{action:'list'}))).status,403)
  assert.equal((await admin(request(tokenA,{action:'list',p_actor:B}))).status,400)
  assert.equal((await admin(request(tokenA,{action:'list'}))).status,200)
  assert.equal((await admin(request(tokenA,{action:'set_active',id:A,active:false}))).status,403)
  assert.equal((await admin(request(tokenA,{action:'set_role',id:B,role:'admin'}))).status,200)
  assert.equal((await session(request(tokenB))).status,401)
  const tokenB2=crearTokenV2();await issue(B,await hashTokenV2(tokenB2))
  assert.equal((await admin(request(tokenB2,{action:'me'}))).status,200)
  assert.equal((await admin(request(tokenA,{action:'set_active',id:B,active:false}))).status,200)
  assert.equal((await session(request(tokenB2))).status,401)
  await assert.rejects(issue(B,await hashTokenV2(crearTokenV2())),e=>e.code==='42501')
  assert.equal((await admin(request(tokenA,{action:'create',initials:'QA2',email:'qa2@example.invalid'}))).status,200)
  assert.equal(Number((await pg.query('select count(*) as n from public.terreno_admin_auditoria_v2')).rows[0].n),3)
  assert.equal((await session(request(tokenA,{action:'logout'}))).status,200)
  assert.equal((await session(request(tokenA))).status,401)
  assert.equal((await admin(request(tokenA,{action:'list'}))).status,401)
  await pg.exec('reset role; set role anon')
  await assert.rejects(pg.query('select * from public.terreno_sesiones_v2'),e=>e.code==='42501')
  await assert.rejects(pg.query('select public.terreno_validar_sesion_v2($1)',[hashA]),e=>e.code==='42501')
 }finally{await pg.close()}
})
