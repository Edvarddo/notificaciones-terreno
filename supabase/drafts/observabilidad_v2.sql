-- BORRADOR NO APLICADO. Después de sesiones_admin_v2 y retencion_seguridad_v2.
begin;
create index terreno_auditoria_v2_fecha_idx on public.terreno_auditoria_v2(creado_en desc,id desc);
create index terreno_admin_auditoria_v2_fecha_idx on public.terreno_admin_auditoria_v2(creado_en desc,id desc);
create index terreno_reportes_v2_estado_idx on public.terreno_reportes_v2(estado,creado_en);
create function public.terreno_diagnostico_v2(p_actor uuid,p_action text,p_payload jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_ini date; v_fin date; v_limit integer; v_before bigint; v_tipo text; v_data jsonb; v_now timestamptz:=clock_timestamp();
begin
 perform 1 from public.users where id=p_actor and active and role='admin' for share;
 if not found then raise exception 'No autorizado' using errcode='42501'; end if;
 if p_action='diagnostico' then
  -- Only operational counters: no tokens, hashes, email addresses, GPS or record contents.
  return jsonb_build_object('ok',true,'diagnostico',jsonb_build_object(
   'consultado_en',v_now,
   'sesiones_activas',(select count(*) from public.terreno_sesiones_v2 s join public.users u on u.id=s.user_id where s.revocada_en is null and s.expira_en>v_now and u.active),
   'cargas_activas',(select count(*) from public.cargas_terreno where estado='activa'),
   'reportes_pendientes',(select count(*) from public.terreno_reportes_v2 where estado='pendiente'),
   'reportes_pendientes_antiguos',(select count(*) from public.terreno_reportes_v2 where estado='pendiente' and creado_en<v_now-interval '10 minutes'),
   'reportes_en_revision',(select count(*) from public.terreno_reportes_v2 where estado='revision' or (estado='enviando' and iniciado_en<v_now-interval '10 minutes')),
   'reportes_en_proceso',(select count(*) from public.terreno_reportes_v2 where estado='enviando' and iniciado_en>=v_now-interval '10 minutes'),
   'reportes_aceptados_24h',(select count(*) from public.terreno_reportes_v2 where estado='enviado' and enviado_en>=v_now-interval '24 hours'),
   'bloqueos_globales',coalesce((select jsonb_agg(operacion order by operacion) from public.terreno_limites_global_v2 where (operacion='solicitar' and intentos>30 and inicio+interval '2 minutes'>v_now) or (operacion='verificar' and intentos>120 and inicio+interval '15 minutes'>v_now)),'[]'::jsonb)
  ));
 elsif p_action='auditoria' then
  v_ini:=(p_payload->>'inicio')::date;v_fin:=(p_payload->>'fin')::date;
  v_limit:=(p_payload->>'limit')::int;v_before:=(p_payload->>'antes_id')::bigint;v_tipo:=p_payload->>'tipo';
  if v_ini is null or v_fin is null or v_fin<v_ini or v_fin-v_ini>30 or v_limit is null or v_limit not between 1 and 100 or (v_before is not null and v_before<=0) or v_tipo is null or v_tipo not in ('registros','usuarios') then raise exception 'Rango inválido' using errcode='22023'; end if;
  if v_tipo='registros' then
   select coalesce(jsonb_agg(to_jsonb(p) order by id desc),'[]'::jsonb) into v_data from (
    select a.id,a.creado_en,a.accion,u.initials as actor,a.registro_id,
     case when a.accion='actualizar' then coalesce((select jsonb_agg(k order by k) from jsonb_object_keys(coalesce(a.despues,'{}'::jsonb)||coalesce(a.antes,'{}'::jsonb)) k where a.antes->k is distinct from a.despues->k),'[]'::jsonb) else '[]'::jsonb end as campos
    from public.terreno_auditoria_v2 a join public.users u on u.id=a.actor_id
    where a.creado_en>=v_ini::timestamp at time zone 'America/Santiago' and a.creado_en<(v_fin+1)::timestamp at time zone 'America/Santiago'
      and (v_before is null or a.id<v_before)
    order by a.id desc limit v_limit+1
   ) p;
  else
   select coalesce(jsonb_agg(to_jsonb(p) order by id desc),'[]'::jsonb) into v_data from (
    select a.id,a.creado_en,a.accion,u.initials as actor,o.initials as objetivo,
     a.antes->>'role' as rol_anterior,a.despues->>'role' as rol_nuevo,
     a.antes->'active' as activo_anterior,a.despues->'active' as activo_nuevo
    from public.terreno_admin_auditoria_v2 a join public.users u on u.id=a.actor_id join public.users o on o.id=a.objetivo_id
    where a.creado_en>=v_ini::timestamp at time zone 'America/Santiago' and a.creado_en<(v_fin+1)::timestamp at time zone 'America/Santiago'
      and (v_before is null or a.id<v_before)
    order by a.id desc limit v_limit+1
   ) p;
  end if;
  return jsonb_build_object('ok',true,'eventos',case when jsonb_array_length(v_data)>v_limit then v_data-v_limit else v_data end,
   'siguiente',case when jsonb_array_length(v_data)>v_limit then (v_data->(v_limit-1)->>'id')::bigint else null end);
 end if;
 raise exception 'Acción inválida' using errcode='22023';
end $$;
revoke all on function public.terreno_diagnostico_v2(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.terreno_diagnostico_v2(uuid,text,jsonb) to service_role;
commit;
