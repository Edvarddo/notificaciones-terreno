#!/usr/bin/env python3
# Application data export via CLI read-only transaction. No PostgreSQL password, no production writes.
# A logical data snapshot, NOT a full Supabase platform backup or exact production pg_dump.
import datetime,hashlib,json,os,pathlib,subprocess,tempfile,shutil
os.umask(0o077)
ROOT=pathlib.Path(__file__).resolve().parents[1]
REF='xshskpzrkiieyfowalxz'
BIN=pathlib.Path(os.environ.get('PG17_BIN','/opt/homebrew/opt/postgresql@17/bin'))
TABLES=['users','cargas_terreno','notificaciones_terreno','daily_access_codes','auditoria_acciones']
SEQS=['notificaciones_terreno_id_seq','daily_access_codes_id_seq','auditoria_acciones_id_seq']
DIR=pathlib.Path.home()/'Projects/notificaciones-terreno-backup-seguridad-20261207'/'datos'
DIR.mkdir(mode=0o700,parents=True,exist_ok=True);DIR.chmod(0o700)
stamp=datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
prefix=DIR/('snapshot-cli-'+stamp)
parts=[]
for t in TABLES:
 parts.append("'"+t+"',(select jsonb_build_object('count',count(*),'hash',md5(coalesce(jsonb_agg(to_jsonb(t) order by id),'[]'::jsonb)::text),'rows',coalesce(jsonb_agg(to_jsonb(t) order by id),'[]'::jsonb)) from public."+t+" t)")
seqparts=["'"+s+"',(select jsonb_build_object('last_value',last_value,'is_called',is_called) from public."+s+")" for s in SEQS]
q="select jsonb_build_object('read_only',current_setting('transaction_read_only'),'captured_at',clock_timestamp(),'tables',jsonb_build_object("+','.join(parts)+"),'sequences',jsonb_build_object("+','.join(seqparts)+")) as snapshot"
raw=prefix.with_suffix('.json')
tmp=raw.with_suffix('.tmp')
try:
 with tmp.open('wb') as f:
  r=subprocess.run(['supabase','db','query','--remote='+REF,'--read-only','--output','json',q],stdout=f,stderr=subprocess.PIPE,timeout=120)
 if r.returncode:raise RuntimeError('CLI no pudo exportar los datos: código '+str(r.returncode))
 blob=tmp.read_bytes()
 response=json.loads(blob)
 snap=response[0]['snapshot']
 if snap['read_only']!='on':raise RuntimeError('Transacción no confirmada de solo lectura')
 for t in TABLES:
  obj=snap['tables'][t]
  assert len(obj['rows'])==obj['count'], 'Conteo no coincide: '+t
 if not all(s in snap['sequences'] for s in SEQS):raise RuntimeError('Faltan secuencias')
 tmp.replace(raw)
 checksum=hashlib.sha256(blob).hexdigest()
 raw.with_suffix('.json.sha256').write_text(checksum+'  '+raw.name+'\n')
 print('Exportación privada consistente: '+str(raw),flush=True)
 print('Conteos:',{t:snap['tables'][t]['count'] for t in TABLES},flush=True)
finally:
 if tmp.exists():tmp.unlink()
# Restore only in a private local cluster, with no TCP listener or production connection.
with tempfile.TemporaryDirectory(prefix='terreno-restore-private-') as path:
 t=pathlib.Path(path);data=t/'data';sock=t/'sock';sock.mkdir(mode=0o700)
 env={k:v for k,v in os.environ.items() if not k.startswith('PG')}
 env.update(PGHOST=str(sock),PGPORT='55439',PGDATABASE='postgres',PGUSER='postgres',PGTZ='UTC')
 def run(exe,*args,input=None):
  r=subprocess.run([str(BIN/exe),*map(str,args)],env=env,input=input,capture_output=True,text=True)
  if r.returncode:raise RuntimeError(exe+' falló ('+str(r.returncode)+'); detalles no impresos para proteger datos')
  return r.stdout.strip()
 run('initdb','-D',data,'-U','postgres','--auth-local=trust','--auth-host=reject','--no-locale','-E','UTF8')
 started=False
 try:
  run('pg_ctl','-D',data,'-l',t/'postgres.log','-o',"-c listen_addresses='' -k "+str(sock)+" -p 55439 -c shared_buffers=32MB",'start','-w');started=True
  run('psql','-X','-q','-v','ON_ERROR_STOP=1','-f',ROOT/'tests/fixtures/esquema-publico.sql')
  import secrets
  tag='$qa_'+secrets.token_hex(16)+'$'
  content=blob.decode('utf-8')
  if tag in content:raise RuntimeError('Separador inesperado')
  sql='begin; create temp table export_snapshot (doc jsonb); insert into export_snapshot values ('+tag+content+tag+'::jsonb);\n'
  for name in TABLES:
   sql+='insert into public.'+name+' overriding system value select r.* from export_snapshot e cross join lateral jsonb_populate_recordset(null::public.'+name+",e.doc->0->'snapshot'->'tables'->'"+name+"'->'rows') r;\n"
  for name in SEQS:
   sql+="select setval('public."+name+"',(doc->0->'snapshot'->'sequences'->'"+name+"'->>'last_value')::bigint,(doc->0->'snapshot'->'sequences'->'"+name+"'->>'is_called')::boolean) from export_snapshot;\n"
  sql+='commit;'
  run('psql','-X','-qAt','-v','ON_ERROR_STOP=1',input=sql)
  for name in TABLES:
   result=json.loads(run('psql','-X','-qAt','-v','ON_ERROR_STOP=1','-c',"select jsonb_build_object('count',count(*),'hash',md5(coalesce(jsonb_agg(to_jsonb(t) order by id),'[]'::jsonb)::text)) from public."+name+" t"))
   assert result['count']==snap['tables'][name]['count'] and result['hash']==snap['tables'][name]['hash'],'Restauración no coincide: '+name
  dump=prefix.with_suffix('.dump')
  run('pg_dump','--format=custom','--schema=public','--schema=auth','--file',dump,'postgres')
  run('createdb','restauracion')
  run('psql','-X','-q','-v','ON_ERROR_STOP=1','-d','restauracion','-c','drop schema public')
  run('pg_restore','--exit-on-error','-d','restauracion',dump)
  for name in TABLES:
   result=json.loads(run('psql','-X','-qAt','-v','ON_ERROR_STOP=1','-d','restauracion','-c',"select jsonb_build_object('count',count(*),'hash',md5(coalesce(jsonb_agg(to_jsonb(t) order by id),'[]'::jsonb)::text)) from public."+name+" t"))
   assert result['count']==snap['tables'][name]['count'] and result['hash']==snap['tables'][name]['hash'],'pg_restore no coincide: '+name
  for name in SEQS:
   actual=json.loads(run('psql','-X','-qAt','-v','ON_ERROR_STOP=1','-d','restauracion','-c',"select jsonb_build_object('last_value',last_value,'is_called',is_called) from public."+name))
   assert actual==snap['sequences'][name],'Secuencia no coincide: '+name
  dump.with_suffix('.dump.sha256').write_text(hashlib.sha256(dump.read_bytes()).hexdigest()+'  '+dump.name+'\n')
  report={'captured_at':snap['captured_at'],'read_only':True,'counts':{n:snap['tables'][n]['count'] for n in TABLES},'row_hashes_match':True,'sequences_match':True,'restore_verified':True,'schema':'reconstructed fixture, not exact live DDL','scope':'public application tables; no platform settings or secrets'}
  prefix.with_suffix('.verification.json').write_text(json.dumps(report,indent=2)+'\n')
  print('PASS: 5 tablas verificadas por conteo y hash de todas las filas, 3 secuencias iguales, pg_dump/pg_restore local correctos.',flush=True)
  print('Archivos privados:',str(dump),flush=True)
 finally:
  if started:subprocess.run([str(BIN/'pg_ctl'),'-D',str(data),'stop','-m','fast','-w'],env=env,capture_output=True)
