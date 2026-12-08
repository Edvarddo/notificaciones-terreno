#!/usr/bin/env python3
# Catalog snapshot via the explicitly read-only management API.
# Store privately; never print function definitions, connection strings, or data.
import os, pathlib, subprocess, json, datetime, hashlib
os.umask(0o077)
directory=pathlib.Path.home()/'Projects/notificaciones-terreno-backup-seguridad-20261207'/'datos'
directory.mkdir(mode=0o700,parents=True,exist_ok=True)
q="""select jsonb_build_object(
'captured_at',clock_timestamp(),'read_only',current_setting('transaction_read_only'),
'server_version',current_setting('server_version'),
'relations',(select coalesce(jsonb_agg(jsonb_build_object('name',c.relname,'kind',c.relkind,'owner',pg_get_userbyid(c.relowner),'rls',c.relrowsecurity,'force_rls',c.relforcerowsecurity,'acl',c.relacl,'options',c.reloptions) order by c.relname),'[]') from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','p','S','v','m')),
'columns',(select coalesce(jsonb_agg(jsonb_build_object('table',c.relname,'name',a.attname,'position',a.attnum,'type',format_type(a.atttypid,a.atttypmod),'not_null',a.attnotnull,'identity',a.attidentity,'generated',a.attgenerated,'default',pg_get_expr(d.adbin,d.adrelid),'acl',a.attacl) order by c.relname,a.attnum),'[]') from pg_class c join pg_namespace n on n.oid=c.relnamespace join pg_attribute a on a.attrelid=c.oid left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum where n.nspname='public' and c.relkind in ('r','p') and a.attnum>0 and not a.attisdropped),
'constraints',(select coalesce(jsonb_agg(jsonb_build_object('table',c.relname,'name',k.conname,'definition',pg_get_constraintdef(k.oid),'validated',k.convalidated) order by c.relname,k.conname),'[]') from pg_constraint k join pg_class c on c.oid=k.conrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='public'),
'indexes',(select coalesce(jsonb_agg(to_jsonb(i) order by tablename,indexname),'[]') from pg_indexes i where schemaname='public'),
'policies',(select coalesce(jsonb_agg(to_jsonb(p) order by tablename,policyname),'[]') from pg_policies p where schemaname='public'),
'functions',(select coalesce(jsonb_agg(jsonb_build_object('name',p.proname,'args',pg_get_function_identity_arguments(p.oid),'definition',pg_get_functiondef(p.oid),'owner',pg_get_userbyid(p.proowner),'acl',p.proacl,'security_definer',p.prosecdef,'config',p.proconfig) order by p.proname,pg_get_function_identity_arguments(p.oid)),'[]') from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prokind='f' and not exists(select 1 from pg_depend d where d.classid='pg_proc'::regclass and d.objid=p.oid and d.deptype='e')),
'triggers',(select coalesce(jsonb_agg(jsonb_build_object('table',c.relname,'name',t.tgname,'definition',pg_get_triggerdef(t.oid),'enabled',t.tgenabled) order by c.relname,t.tgname),'[]') from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and not t.tgisinternal),
'sequences',(select coalesce(jsonb_agg(jsonb_build_object('name',c.relname,'type',format_type(s.seqtypid,null),'start',s.seqstart,'increment',s.seqincrement,'min',s.seqmin,'max',s.seqmax,'cache',s.seqcache,'cycle',s.seqcycle) order by c.relname),'[]') from pg_sequence s join pg_class c on c.oid=s.seqrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='public'),
'default_acl',(select coalesce(jsonb_agg(jsonb_build_object('role',pg_get_userbyid(d.defaclrole),'schema',coalesce(n.nspname,'GLOBAL'),'kind',d.defaclobjtype,'acl',d.defaclacl) order by pg_get_userbyid(d.defaclrole),coalesce(n.nspname,'GLOBAL'),d.defaclobjtype),'[]') from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace where d.defaclnamespace=0 or n.nspname='public'),
'schema_acl',(select jsonb_build_object('owner',pg_get_userbyid(n.nspowner),'acl',n.nspacl) from pg_namespace n where n.nspname='public'),
'public_privileges',(select coalesce(jsonb_agg(to_jsonb(x) order by name,role,privilege),'[]') from (select c.relname as name,r.role,v.privilege from pg_class c join pg_namespace n on n.oid=c.relnamespace cross join (values ('anon'),('authenticated'),('service_role')) r(role) cross join (values ('SELECT'),('INSERT'),('UPDATE'),('DELETE'),('TRUNCATE'),('REFERENCES'),('TRIGGER'),('MAINTAIN')) v(privilege) where n.nspname='public' and c.relkind='r' and has_table_privilege(r.role,c.oid,v.privilege)) x)
) as catalog"""
r=subprocess.run(['supabase','db','query','--remote=xshskpzrkiieyfowalxz','--read-only','--output','json',q],capture_output=True,text=True,check=True)
j=json.loads(r.stdout)[0]['catalog']
assert j['read_only']=='on'
assert len([i for i in j['relations'] if i['kind']=='r'])==5 and len(j['columns'])==52
assert len(j['functions'])==2 and len(j['sequences'])==3
stamp=datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
p=directory/('catalogo-publico-'+stamp+'.json')
b=(json.dumps(j,ensure_ascii=False,indent=2)+'\n').encode()
p.write_bytes(b);p.with_suffix('.json.sha256').write_text(hashlib.sha256(b).hexdigest()+'  '+p.name+'\n')
print('Catálogo privado:',p)
for k in ('relations','columns','constraints','indexes','policies','functions','triggers','sequences','default_acl','public_privileges'): print(k,len(j[k]))
print('PASS: transacción de solo lectura, catálogo y SHA256 guardados. No se modificó producción.')
