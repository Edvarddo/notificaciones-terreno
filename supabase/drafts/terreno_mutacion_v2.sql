-- BORRADOR. NO APLICADO. Requiere ensayo PostgreSQL aislado.
-- No altera las políticas ni funciones existentes. Solo el servidor puede invocar este RPC.
begin;
create or replace function public.terreno_mutacion_v2(p_actor uuid, p_action text, p_payload jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_role text;
  v_carga public.cargas_terreno%rowtype;
  v_old public.notificaciones_terreno%rowtype;
  v_new public.notificaciones_terreno%rowtype;
  v_fila jsonb;
  v_carga_id uuid;
  v_count integer := 0;
  v_guardado public.notificaciones_terreno%rowtype;
  v_eliminado jsonb;
begin
  select role into v_role from public.users where id=p_actor and active=true for share;
  if not found or v_role not in ('user','admin') then raise exception 'No autorizado' using errcode='42501'; end if;
  if p_action='insertar' then
    if jsonb_typeof(p_payload->'filas') is distinct from 'array' then raise exception 'Lote inválido' using errcode='22023'; end if;
    if jsonb_array_length(p_payload->'filas') not between 1 and 500 then raise exception 'Lote inválido' using errcode='22023'; end if;
    -- Lock all involved loads in deterministic order; ownership and state are checked inside the transaction.
    for v_carga_id in select distinct (value->>'carga_id')::uuid from jsonb_array_elements(p_payload->'filas') order by 1 loop
      select * into v_carga from public.cargas_terreno where id=v_carga_id for update;
      if not found or v_carga.estado<>'activa' or v_carga.user_id is distinct from p_actor then
        raise exception 'Carga no autorizada o cerrada' using errcode='42501';
      end if;
    end loop;
    for v_fila in select value from jsonb_array_elements(p_payload->'filas') loop
      v_new := jsonb_populate_record(null::public.notificaciones_terreno,v_fila);
      select * into v_carga from public.cargas_terreno where id=v_new.carga_id;
      if not found or v_new.fecha_certificacion is distinct from v_carga.fecha_certificacion then raise exception 'Fecha inválida' using errcode='22023'; end if;
      insert into public.notificaciones_terreno
      (id_notificacion,fecha_certificacion,hora,codigo,observacion,comentarios,es_no_urbana,geolocalizacion_fuente,latitud,longitud,codigo_lote,carga_id,rit,"año")
      values (v_new.id_notificacion,v_new.fecha_certificacion,v_new.hora,v_new.codigo,v_new.observacion,v_new.comentarios,v_new.es_no_urbana,v_new.geolocalizacion_fuente,v_new.latitud,v_new.longitud,v_new.codigo_lote,v_new.carga_id,v_new.rit,v_new."año") returning * into v_guardado;
      insert into public.terreno_auditoria_v2(actor_id,accion,registro_id,carga_id,despues)
      values(p_actor,'insertar',v_guardado.id,v_guardado.carga_id,to_jsonb(v_guardado));
      v_count := v_count+1;
    end loop;
    return jsonb_build_object('count',v_count);
  elsif p_action in ('actualizar','eliminar') then
    select * into v_old from public.notificaciones_terreno where id=(p_payload->>'id')::bigint;
    if not found then raise exception 'No encontrado' using errcode='P0002'; end if;
    select * into v_carga from public.cargas_terreno where id=v_old.carga_id for update;
    if not found or (v_carga.user_id is distinct from p_actor and v_role<>'admin') then raise exception 'No autorizado' using errcode='42501'; end if;
    -- Recheck record under lock after locking its load.
    select * into v_new from public.notificaciones_terreno where id=v_old.id for update;
    if not found or v_new.carga_id is distinct from v_carga.id then raise exception 'Registro cambió' using errcode='42501'; end if;
    if p_action='eliminar' then
      v_eliminado := public.eliminar_notificacion_auditada(v_new.id,p_payload->>'motivo',p_actor);
      insert into public.terreno_auditoria_v2(actor_id,accion,registro_id,carga_id,antes) values(p_actor,'eliminar',v_new.id,v_new.carga_id,to_jsonb(v_new));
      return v_eliminado;
    end if;
    v_old := v_new;
    v_new := jsonb_populate_record(v_new,p_payload->'cambios');
    update public.notificaciones_terreno set codigo=v_new.codigo,hora=v_new.hora,observacion=v_new.observacion,
      comentarios=v_new.comentarios,es_no_urbana=v_new.es_no_urbana,codigo_lote=v_new.codigo_lote where id=v_old.id returning * into v_guardado;
    insert into public.terreno_auditoria_v2(actor_id,accion,registro_id,carga_id,antes,despues) values(p_actor,'actualizar',v_old.id,v_old.carga_id,to_jsonb(v_old),to_jsonb(v_guardado));
    return jsonb_build_object('id',v_old.id);
  else raise exception 'Operación inválida' using errcode='22023';
  end if;
end;
$$;
revoke all on function public.terreno_mutacion_v2(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.terreno_mutacion_v2(uuid,text,jsonb) to service_role;
commit;
