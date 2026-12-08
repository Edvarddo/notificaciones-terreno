#!/usr/bin/env python3
# Start a temporary, loopback-only PostgreSQL + PostgREST + Deno staging test.
import base64, hashlib, hmac, json, os, pathlib, secrets, shutil, socket, subprocess, tempfile, time, urllib.parse, urllib.request
ROOT=pathlib.Path(__file__).resolve().parents[1]
BIN=pathlib.Path(os.environ.get('PG17_BIN','/opt/homebrew/opt/postgresql@17/bin'))
for exe in ['initdb','pg_ctl','psql']:
 if not (BIN/exe).is_file():raise SystemExit('Falta PostgreSQL 17')
postgrest=shutil.which('postgrest');deno=shutil.which('deno')
if not postgrest or not deno:raise SystemExit('Falta PostgREST o Deno')
with tempfile.TemporaryDirectory(prefix='terreno-staging-') as temp:
 t=pathlib.Path(temp);data=t/'data';sock=t/'sock';sock.mkdir(mode=0o700)
 # Allow only basic process variables; never forward local production credentials.
 env={k:os.environ[k] for k in ('PATH','HOME','LANG','LC_ALL','TMPDIR','USER') if k in os.environ}
 env.update(PGHOST=str(sock),PGPORT='55438',PGDATABASE='postgres',PGUSER='postgres')
 def run(exe,*args,check=True):
  r=subprocess.run([str(BIN/exe),*map(str,args)],env=env,capture_output=True,text=True)
  if check and r.returncode:raise RuntimeError(exe+': '+r.stderr[-2000:])
  return r
 def sql(q):return run('psql','-X','-qAt','-v','ON_ERROR_STOP=1','-c',q).stdout.strip()
 def file(path):run('psql','-X','-q','-v','ON_ERROR_STOP=1','-f',ROOT/path)
 run('initdb','-D',data,'-U','postgres','--auth-local=trust','--auth-host=reject','--no-locale','-E','UTF8')
 started=False;rest=None
 try:
  run('pg_ctl','-D',data,'-l',t/'pg.log','-o',"-c listen_addresses='' -k "+str(sock)+" -p 55438 -c max_connections=20 -c shared_buffers=32MB",'start','-w')
  started=True
  file('tests/fixtures/esquema-publico.sql')
  file('tests/fixtures/default-grants-supabase.sql')
  for name in ['auditoria_consultas_v2','terreno_mutacion_v2','cargas_seguras_v2','limites_acceso_v2','offline_seguro_v2','sesiones_admin_v2','retencion_seguridad_v2','observabilidad_v2','corte_permisos_v2']:file('supabase/drafts/'+name+'.sql')
  file('scripts/comprobar-permisos-candidato.sql')
  sql("insert into public.users(id,initials,email,role) values ('10000000-0000-4000-8000-000000000001','QA','qa@example.invalid','user'),('10000000-0000-4000-8000-000000000002','ADM','admin@example.invalid','admin')")
  sql('create role authenticator noinherit login; grant anon,authenticated,service_role to authenticator; grant usage on schema public to anon,authenticated,service_role;')
  with socket.socket() as s:s.bind(('127.0.0.1',0));port=s.getsockname()[1]
  secret=secrets.token_hex(32)
  def b64(x):return base64.urlsafe_b64encode(x).decode().rstrip('=')
  unsigned=b64(b'{"alg":"HS256","typ":"JWT"}')+'.'+b64(json.dumps({'role':'service_role','exp':int(time.time())+600},separators=(',',':')).encode())
  jwt=unsigned+'.'+b64(hmac.new(secret.encode(),unsigned.encode(),hashlib.sha256).digest())
  cfg=t/'postgrest.conf'
  uri='postgresql://authenticator@/postgres?host='+urllib.parse.quote(str(sock),safe='')+'&port=55438'
  cfg.write_text('db-uri = "'+uri+'"\ndb-schemas = "public"\ndb-anon-role = "anon"\nserver-host = "127.0.0.1"\nserver-port = '+str(port)+'\njwt-secret = "'+secret+'"\ndb-pool = 5\n')
  cfg.chmod(0o600)
  class NoRedirect(urllib.request.HTTPRedirectHandler):
   def redirect_request(self,*args,**kwargs):return None
  opener=urllib.request.build_opener(urllib.request.ProxyHandler({}),NoRedirect())
  with (t/'rest.log').open('w') as log:
   rest=subprocess.Popen([postgrest,str(cfg)],env=env,stdout=log,stderr=log)
   ready=False
   for i in range(100):
    if rest.poll() is not None:break
    try:
     req=urllib.request.Request('http://127.0.0.1:'+str(port)+'/users?select=id',headers={'Authorization':'Bearer '+jwt})
     with opener.open(req,timeout=1) as r:
      ready=r.status==200
     if ready:break
    except Exception:time.sleep(0.1)
   if not ready:raise RuntimeError('PostgREST no disponible: '+(t/'rest.log').read_text()[-1500:])
   result=subprocess.run([deno,'run','--cached-only','--no-config','--node-modules-dir=none','--lock='+str(ROOT/'deno.lock'),'--frozen-lockfile','--allow-net=127.0.0.1','--allow-env','--allow-read='+str(ROOT)+','+str(pathlib.Path.home()/'Library/Caches/deno'),str(ROOT/'scripts/validar-edge-local.ts'),str(port)],env={**env,'QA_SERVICE_JWT':jwt},capture_output=True,text=True,timeout=90,cwd=ROOT)
   if result.returncode:raise RuntimeError('Deno QA: '+result.stderr[:5000])
   print(result.stdout.strip())
   assert sql('select count(*) from public.notificaciones_terreno')=='3'
   assert sql("select count(*) from public.terreno_auditoria_v2 where accion='insertar'")=='4'
   assert sql("select count(*) from public.terreno_auditoria_v2 where accion='actualizar'")=='1'
   assert sql("select count(*) from public.terreno_auditoria_v2 where accion='eliminar'")=='1'
   assert sql('select count(*) from public.auditoria_acciones')=='1'
   assert sql("select jsonb_array_length(snapshot->'registros') from public.terreno_reportes_v2")=='3'
   assert sql("select count(*) from public.terreno_reportes_v2 where estado='enviado'")=='1'
   assert sql('select count(*) from public.terreno_admin_auditoria_v2')=='1'
   assert sql("select count(*) from public.terreno_sesiones_v2 where revocada_en is not null")=='1'
   print('PASS: conteos y auditoría en PostgreSQL real; todas las instancias se apagan.')
 finally:
  if rest is not None:
   rest.terminate()
   try:rest.wait(timeout=5)
   except subprocess.TimeoutExpired:rest.kill();rest.wait()
  if started:run('pg_ctl','-D',data,'stop','-m','fast','-w',check=False)
