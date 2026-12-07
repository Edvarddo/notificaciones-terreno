-- Read-only catalog assertions for isolated staging AFTER cutover. No DDL/DML.
do $$
declare r text; t record; p text; n integer;
begin
 foreach r in array array['anon','authenticated'] loop
  for t in select c.oid,c.relname,c.relkind,c.relrowsecurity from pg_class c join pg_namespace ns on ns.oid=c.relnamespace where ns.nspname='public' and (c.relname like 'terreno_%_v2%' or c.relname in ('notificaciones_terreno','cargas_terreno','users','daily_access_codes','auditoria_acciones','notificaciones_terreno_id_seq','auditoria_acciones_id_seq','daily_access_codes_id_seq')) and c.relkind in ('r','p','v','m','S') loop
   if t.relkind='S' then
    foreach p in array array['USAGE','SELECT','UPDATE'] loop
     if has_sequence_privilege(r,t.oid,p) then raise exception 'Secuencia accesible: % % %',r,t.relname,p; end if;
    end loop;
   else
    if t.relkind in ('r','p') and not t.relrowsecurity then raise exception 'RLS ausente: %',t.relname; end if;
    foreach p in array array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER','MAINTAIN'] loop
     if has_table_privilege(r,t.oid,p) then raise exception 'Tabla accesible: % % %',r,t.relname,p; end if;
    end loop;
    foreach p in array array['SELECT','INSERT','UPDATE','REFERENCES'] loop
     if has_any_column_privilege(r,t.oid,p) then raise exception 'Columna accesible: % % %',r,t.relname,p; end if;
    end loop;
   end if;
  end loop;
  for t in select f.oid,f.proname from pg_proc f join pg_namespace ns on ns.oid=f.pronamespace where ns.nspname='public' and (f.proname like 'terreno_%_v2' or f.proname in ('eliminar_notificacion_auditada','auditar_eliminacion_notificacion')) loop
   if has_function_privilege(r,t.oid,'EXECUTE') then raise exception 'RPC accesible: % %',r,t.proname; end if;
  end loop;
 end loop;
 -- A positive check prevents an empty or partial schema from passing the assertions.
 select count(*) into n from pg_class c join pg_namespace ns on ns.oid=c.relnamespace where ns.nspname='public' and c.relkind='r' and c.relname in ('notificaciones_terreno','cargas_terreno','users','daily_access_codes','auditoria_acciones','terreno_auditoria_v2','terreno_admin_auditoria_v2','terreno_reportes_v2','terreno_sesiones_v2','terreno_limites_acceso_v2','terreno_limites_global_v2','terreno_limites_ip_v2','terreno_offline_recibos_v2');
 if n<>13 then raise exception 'Esquema candidato incompleto: %/13',n; end if;
end $$;
