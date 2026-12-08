#!/usr/bin/env python3
# Restore a verified private snapshot locally, rehearse additive migration and ACL cut.
# No network listeners; no external emails; never print personal rows or raw SQL errors.
import sys, pathlib, os, tempfile, subprocess, json, hashlib
os.umask(0o077)
root=pathlib.Path(__file__).resolve().parents[1]
private=(pathlib.Path.home()/'Projects/notificaciones-terreno-backup-seguridad-20261207/datos').resolve()
dump=pathlib.Path(sys.argv[1]).resolve()
assert dump.parent==private and dump.suffix=='.dump'
assert hashlib.sha256(dump.read_bytes()).hexdigest()==dump.with_suffix('.dump.sha256').read_text().split()[0]
snap=json.loads(dump.with_suffix('.json').read_text())[0]['snapshot']
assert snap['read_only']=='on'
tables=['users','cargas_terreno','notificaciones_terreno','daily_access_codes','auditoria_acciones']
seqs=['notificaciones_terreno_id_seq','auditoria_acciones_id_seq','daily_access_codes_id_seq']
bin=pathlib.Path('/opt/homebrew/opt/postgresql@17/bin')
with tempfile.TemporaryDirectory(prefix='terreno-cut-private-') as temp:
 t=pathlib.Path(temp);sock=t/'sock';sock.mkdir(mode=0o700);data=t/'data'
 env={k:v for k,v in os.environ.items() if not k.startswith('PG')}
 env.update(PGHOST=str(sock),PGPORT='55445',PGDATABASE='postgres',PGUSER='postgres',PGTZ='UTC')
 def run(exe,*args):
  r=subprocess.run([str(bin/exe),*map(str,args)],env=env,capture_output=True,text=True)
  if r.returncode:raise RuntimeError(exe+' falló, código '+str(r.returncode)+'; detalles privados no impresos')
  return r.stdout.strip()
 def sql(q):return run('psql','-X','-qAt','-v','ON_ERROR_STOP=1','-c',q)
 def file(p):run('psql','-X','-q','-v','ON_ERROR_STOP=1','-f',root/p)
 def verify_rows():
  for n in tables:
   actual=json.loads(sql("select jsonb_build_object('count',count(*),'hash',md5(coalesce(jsonb_agg(to_jsonb(t) order by id),'[]'::jsonb)::text)) from public."+n+" t"))
   assert actual=={k:snap['tables'][n][k] for k in ['count','hash']},n
  for n in seqs:
   actual=json.loads(sql("select jsonb_build_object('last_value',last_value,'is_called',is_called) from public."+n))
   assert actual==snap['sequences'][n],n
 run('initdb','-D',data,'-U','postgres','--auth-local=trust','--auth-host=reject','--no-locale','-E','UTF8')
 started=False
 try:
  run('pg_ctl','-D',data,'-l',t/'pg.log','-o',"-c listen_addresses='' -k "+str(sock)+" -p 55445",'start','-w');started=True
  sql('create role anon;create role authenticated;create role service_role bypassrls;drop schema public')
  run('pg_restore','--exit-on-error','-d','postgres',dump)
  verify_rows()
  file('tests/fixtures/default-grants-supabase.sql')
  acl="select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace cross join (values ('anon'),('authenticated')) r(role) cross join (values ('SELECT'),('INSERT'),('UPDATE'),('DELETE'),('TRUNCATE'),('REFERENCES'),('TRIGGER'),('MAINTAIN')) p(priv) where n.nspname='public' and c.relkind='r' and c.relname in ('users','cargas_terreno','notificaciones_terreno','daily_access_codes','auditoria_acciones') and has_table_privilege(r.role,c.oid,p.priv)"
  before=sql(acl)
  for n in ['auditoria_consultas_v2','terreno_mutacion_v2','cargas_seguras_v2','limites_acceso_v2','offline_seguro_v2','sesiones_admin_v2','retencion_seguridad_v2','observabilidad_v2','actualizar_resumen_reportes_v2','indices_v2','corte_permisos_v2']:
   file('supabase/drafts/'+n+'.sql')
   print('PASS SQL:',n,flush=True)
  file('scripts/comprobar-permisos-candidato.sql')
  verify_rows()
  assert sql(acl)=='0'
  print('PASS: todas las filas históricas, hashes y secuencias intactos después del corte.',flush=True)
  file('supabase/drafts/revertir_corte_permisos_v2.sql')
  assert sql(acl)==before
  verify_rows()
  print('PASS: reversión de ACL ensayada sobre copia privada local; datos intactos. No producción ni staging.',flush=True)
 finally:
  if started:subprocess.run([str(bin/'pg_ctl'),'-D',str(data),'stop','-m','fast','-w'],env=env,capture_output=True)
