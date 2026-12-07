#!/usr/bin/env python3
# Ephemeral PostgreSQL 17. Only synthetic data; no network connection or production credentials.
import concurrent.futures, json, os, pathlib, shutil, subprocess, tempfile, time
ROOT=pathlib.Path(__file__).resolve().parents[1]
BIN=pathlib.Path(os.environ.get('PG17_BIN','/opt/homebrew/opt/postgresql@17/bin'))
for exe in ('initdb','pg_ctl','psql','pg_dump','pg_restore','createdb'):
 if not (BIN/exe).is_file(): raise SystemExit('Falta PostgreSQL 17: '+str(BIN/exe))
A='10000000-0000-4000-8000-000000000001'
B='10000000-0000-4000-8000-000000000002'
C='10000000-0000-4000-8000-000000000003'
OP='20000000-0000-4000-8000-000000000001'
DATE='2026-12-07'
with tempfile.TemporaryDirectory(prefix='terreno-pg17-') as temp:
 t=pathlib.Path(temp); data=t/'data'; sock=t/'sock';sock.mkdir(mode=0o700)
 env={k:v for k,v in os.environ.items() if not k.startswith('PG')}
 env.update(PGHOST=str(sock),PGPORT='55437',PGDATABASE='postgres',PGUSER='postgres')
 def run(exe,*args,check=True):
  r=subprocess.run([str(BIN/exe),*map(str,args)],env=env,capture_output=True,text=True,check=False)
  if check and r.returncode:raise RuntimeError(exe+': '+r.stderr[-1500:])
  return r
 def sql(q,db='postgres',check=True):return run('psql','-X','-qAt','-v','ON_ERROR_STOP=1','-d',db,'-c',q,check=check)
 def scalar(q,db='postgres'):return sql(q,db).stdout.strip()
 def file(path):run('psql','-X','-q','-v','ON_ERROR_STOP=1','-f',ROOT/path)
 def j(v):return "'"+json.dumps(v,separators=(',',':')).replace("'","''")+"'::jsonb"
 def rpc(name,actor,action,payload,check=True):
  return sql("set role service_role; select public."+name+"('"+actor+"'::uuid,'"+action+"',"+j(payload)+")",check=check)
 def par(f,n=8):
  with concurrent.futures.ThreadPoolExecutor(max_workers=n) as pool:return list(pool.map(lambda _:f(),range(n)))
 run('initdb','-D',data,'-U','postgres','--auth-local=trust','--auth-host=reject','--no-locale','-E','UTF8')
 started=False
 try:
  run('pg_ctl','-D',data,'-l',t/'postgres.log','-o',"-c listen_addresses='' -k "+str(sock)+" -p 55437 -c max_connections=30 -c shared_buffers=32MB",'start','-w')
  started=True
  assert scalar('show server_version').startswith('17.')
  file('tests/fixtures/esquema-publico.sql')
  file('tests/fixtures/default-grants-supabase.sql')
  acl_query="select coalesce(jsonb_agg(to_jsonb(x) order by name,role,privilege),'[]') from (select c.relname as name,r.role,p.privilege from pg_class c join pg_namespace ns on ns.oid=c.relnamespace cross join (values ('anon'),('authenticated')) r(role) cross join (values ('SELECT'),('INSERT'),('UPDATE'),('DELETE'),('TRUNCATE'),('REFERENCES'),('TRIGGER'),('MAINTAIN')) p(privilege) where ns.nspname='public' and c.relkind='r' and c.relname in ('notificaciones_terreno','cargas_terreno','users','daily_access_codes','auditoria_acciones') and has_table_privilege(r.role,c.oid,p.privilege)) x"
  seq_query="select coalesce(jsonb_agg(to_jsonb(x) order by name,role,privilege),'[]') from (select c.relname as name,r.role,p.privilege from pg_class c join pg_namespace ns on ns.oid=c.relnamespace cross join (values ('anon'),('authenticated')) r(role) cross join (values ('SELECT'),('USAGE'),('UPDATE')) p(privilege) where ns.nspname='public' and c.relkind='S' and c.relname in ('notificaciones_terreno_id_seq','auditoria_acciones_id_seq','daily_access_codes_id_seq') and has_sequence_privilege(r.role,c.oid,p.privilege)) x"
  before_acl=scalar(acl_query);before_seq=scalar(seq_query)
  for name in ['auditoria_consultas_v2','terreno_mutacion_v2','cargas_seguras_v2','limites_acceso_v2','offline_seguro_v2','sesiones_admin_v2','retencion_seguridad_v2','observabilidad_v2']:
   file('supabase/drafts/'+name+'.sql')
  sql("insert into public.users(id,initials,email,role) values ('"+A+"','QA','qa@example.invalid','user'),('"+B+"','AD1','admin1@example.invalid','admin'),('"+C+"','AD2','admin2@example.invalid','admin')")
  def load():return json.loads(rpc('terreno_carga_v2',A,'crear_carga',{'fecha':DATE}).stdout)
  loads=par(load)
  assert len({x['id'] for x in loads})==1
  loadid=loads[0]['id']
  row={'id_notificacion':'12345678','carga_id':loadid,'fecha_certificacion':DATE,'hora':'0900','codigo':'D1','observacion':'.','es_no_urbana':False}
  payload={'propietario':A,'operacion_id':OP,'filas':[row]}
  def replay():return json.loads(rpc('terreno_replay_v2',A,'replay_offline',payload).stdout)
  replies=par(replay)
  assert sum(not x['reutilizado'] for x in replies)==1
  assert scalar('select count(*) from public.notificaciones_terreno')=='1'
  assert scalar('select count(*) from public.terreno_auditoria_v2')=='1'
  def limit():return json.loads(scalar("set role service_role; select public.terreno_limitar_acceso_v2('"+A+"','verificar')"))
  assert sum(x['allowed'] for x in par(limit,12))==5
  def close():return json.loads(rpc('terreno_carga_v2',A,'cerrar_carga',{'fecha':DATE,'carga_id':loadid}).stdout)
  assert sum(not x['reutilizado'] for x in par(close))==1
  def reserve():return scalar("set role service_role;select coalesce(public.terreno_reservar_reporte_v2('"+loadid+"')::text,'null')")
  assert sum(x!='null' for x in par(reserve))==1
  assert scalar('select count(*) from public.terreno_reportes_v2')=='1'
  # Competing writes and close: each accepted row must be present in the frozen snapshot.
  race_date='2026-12-08'
  race_load=json.loads(rpc('terreno_carga_v2',A,'crear_carga',{'fecha':race_date}).stdout)['id']
  base_row={**row,'fecha_certificacion':race_date,'carga_id':race_load}
  rpc('terreno_mutacion_v2',A,'insertar',{'filas':[{**base_row,'id_notificacion':'10000000'}]})
  import threading
  barrier=threading.Barrier(9)
  def race_insert(i):
   barrier.wait()
   return rpc('terreno_mutacion_v2',A,'insertar',{'filas':[{**base_row,'id_notificacion':str(10000001+i)}]},False)
  def race_close():
   barrier.wait()
   return rpc('terreno_carga_v2',A,'cerrar_carga',{'fecha':race_date,'carga_id':race_load})
  with concurrent.futures.ThreadPoolExecutor(max_workers=9) as pool:
   writers=[pool.submit(race_insert,i) for i in range(8)]
   closer=pool.submit(race_close)
   assert closer.result().returncode==0
   results=[job.result() for job in writers]
  accepted=1+sum(r.returncode==0 for r in results)
  assert int(scalar("select count(*) from public.notificaciones_terreno where carga_id='"+race_load+"'"))==accepted
  assert int(scalar("select jsonb_array_length(snapshot->'registros') from public.terreno_reportes_v2 where carga_id='"+race_load+"'"))==accepted
  assert rpc('terreno_mutacion_v2',A,'insertar',{'filas':[{**base_row,'id_notificacion':'10000099'}]},False).returncode!=0
  print('PASS: 8 escrituras simultáneas contra cierre: snapshot consistente, sin inserciones tardías.')
  # Global limit must survive concurrency and rotation of unknown identifiers.
  def global_attempt():return json.loads(scalar("set role service_role;select public.terreno_limitar_acceso_v2('"+B+"','solicitar')"))
  par(global_attempt,32)
  assert scalar("select intentos from public.terreno_limites_global_v2 where operacion='solicitar'")=='31'
  assert json.loads(scalar("set role service_role;select public.terreno_limitar_acceso_v2('"+A+"','solicitar')"))['allowed']==False
  print('PASS: techo OTP global bajo 32 solicitudes concurrentes.')
  # Two admins trying to disable one another; only one may succeed.
  with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
   jobs=[pool.submit(rpc,'terreno_admin_v2',B,'set_active',{'id':C,'active':False},False),pool.submit(rpc,'terreno_admin_v2',C,'set_active',{'id':B,'active':False},False)]
   results=[job.result() for job in jobs]
  assert sum(r.returncode==0 for r in results)==1
  assert scalar("select count(*) from public.users where role='admin' and active")=='1'
  assert scalar('select count(*) from public.terreno_admin_auditoria_v2')=='1'
  file('supabase/drafts/corte_permisos_v2.sql')
  file('scripts/comprobar-permisos-candidato.sql')
  assert scalar(acl_query)=='[]' and scalar(seq_query)=='[]'
  print('PASS: comprobación de tablas, columnas, secuencias, funciones y RLS con grants por defecto permisivos.')
  for role in ['anon','authenticated']:
   for table in ['users','notificaciones_terreno','cargas_terreno','terreno_sesiones_v2','terreno_reportes_v2']:
    assert sql('set role '+role+'; select count(*) from public.'+table,check=False).returncode!=0
  # Exercise actual pg_dump and pg_restore, in a different database of this temporary cluster.
  dump=t/'synthetic.dump'
  run('pg_dump','--format=custom','--schema=public','--schema=auth','-f',dump,'postgres')
  run('createdb','restauracion')
  sql('drop schema public','restauracion') # freshly created synthetic DB only
  run('pg_restore','--exit-on-error','-d','restauracion',dump)
  for table in ['users','notificaciones_terreno','cargas_terreno','terreno_reportes_v2','terreno_offline_recibos_v2','terreno_auditoria_v2','terreno_admin_auditoria_v2']:
   assert scalar('select count(*) from public.'+table)==scalar('select count(*) from public.'+table,'restauracion')
  assert sql('set role anon;select count(*) from public.notificaciones_terreno','restauracion',False).returncode!=0
  file('supabase/drafts/revertir_corte_permisos_v2.sql')
  assert scalar(acl_query)==before_acl and scalar(seq_query)==before_seq
  print('PASS: reversión reproduce permisos originales de tablas y secuencias, incluido MAINTAIN.')
  assert int(scalar('set role anon;select count(*) from public.notificaciones_terreno'))==accepted+1
  print('PASS: PostgreSQL 17 real; 8 altas concurrentes, 8 reintentos, 12 verificaciones, 8 cierres, 8 reservas, carrera de administradores, revocación y restauración sintética.')
  print('PASS: pg_dump + pg_restore; conteos y permisos verificados. No datos de producción.')
 finally:
  if started:run('pg_ctl','-D',data,'stop','-m','fast','-w',check=False)
