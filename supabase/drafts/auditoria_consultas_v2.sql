-- BORRADOR NO APLICADO. Instalar antes de terreno_mutacion_v2.
begin;
create table public.terreno_auditoria_v2 (
 id bigint generated always as identity primary key,
 actor_id uuid not null references public.users(id),
 accion text not null check(accion in ('insertar','actualizar','eliminar')),
 registro_id bigint not null,
 carga_id uuid,
 antes jsonb,
 despues jsonb,
 creado_en timestamptz not null default clock_timestamp()
);
alter table public.terreno_auditoria_v2 enable row level security;
revoke all on public.terreno_auditoria_v2 from public,anon,authenticated;
grant select,insert on public.terreno_auditoria_v2 to service_role;
revoke all on sequence public.terreno_auditoria_v2_id_seq from public,anon,authenticated;
grant usage on sequence public.terreno_auditoria_v2_id_seq to service_role;
create function public.terreno_consulta_v2(p_actor uuid,p_action text,p_payload jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_role text; v_ini date; v_fin date; v_offset int; v_limit int; v_data jsonb; v_count bigint; v_carga uuid;
begin
 select role into v_role from public.users where id=p_actor and active=true for share;
 if not found or v_role not in ('user','admin') then raise exception 'No autorizado' using errcode='42501'; end if;
 if p_action='consultar_carga_id' then
   select to_jsonb(c) into v_data from public.cargas_terreno c
    where c.id=(p_payload->>'carga_id')::uuid and (c.user_id=p_actor or v_role='admin');
   return v_data;
 elsif p_action='existe_notificacion' then
   -- Preserve global uniqueness check; do not return any matching record or identity.
   return jsonb_build_object('existe',exists(select 1 from public.notificaciones_terreno
    where id_notificacion=p_payload->>'id_notificacion' and fecha_certificacion=(p_payload->>'fecha')::date));
 end if;
 v_ini:=(p_payload->>'inicio')::date; v_fin:=(p_payload->>'fin')::date;
 v_offset:=coalesce((p_payload->>'offset')::int,0); v_limit:=coalesce((p_payload->>'limit')::int,500);
 if v_ini is null or v_fin is null or v_fin<v_ini or v_fin-v_ini>366 or v_offset<0 or v_limit not between 1 and 500 then
   raise exception 'Rango inválido' using errcode='22023';
 end if;
 if p_action='consultar_registros' then
   v_carga:=(p_payload->>'carga_id')::uuid;
   with visible as materialized (
     select n.* from public.notificaciones_terreno n left join public.cargas_terreno c on c.id=n.carga_id
     where n.fecha_certificacion between v_ini and v_fin
       and (v_carga is null or n.carga_id=v_carga) and (c.user_id=p_actor or v_role='admin')
   ), page as (select * from visible order by id desc offset v_offset limit v_limit)
   select (select count(*) from visible),coalesce((select jsonb_agg(to_jsonb(page) order by id desc) from page),'[]'::jsonb) into v_count,v_data;
 elsif p_action='consultar_cargas' then
   with visible as materialized (
     select id,fecha_certificacion,estado,user_id,creada_en,cerrada_en from public.cargas_terreno
     where fecha_certificacion between v_ini and v_fin and (user_id=p_actor or v_role='admin')
   ), page as (select * from visible order by creada_en desc,id desc offset v_offset limit v_limit)
   select (select count(*) from visible),coalesce((select jsonb_agg(to_jsonb(page) order by creada_en desc,id desc) from page),'[]'::jsonb) into v_count,v_data;
 else raise exception 'Operación inválida' using errcode='22023'; end if;
 return jsonb_build_object('data',v_data,'count',v_count);
end $$;
revoke all on function public.terreno_consulta_v2(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.terreno_consulta_v2(uuid,text,jsonb) to service_role;
-- Candidate projection, not yet exposed to public monitor.
create function public.terreno_resumen_publico_v2(p_inicio date,p_fin date)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_data jsonb;
begin
 if p_inicio is null or p_fin is null or p_fin<p_inicio or p_fin-p_inicio>31 then
   raise exception 'Rango inválido' using errcode='22023';
 end if;
 select coalesce(jsonb_agg(to_jsonb(d) order by fecha),'[]'::jsonb) into v_data from (
   select fecha_certificacion as fecha,count(*) as notificaciones,
   count(distinct nullif(trim(codigo_lote),'')) as puntos
   from public.notificaciones_terreno where fecha_certificacion between p_inicio and p_fin
   group by fecha_certificacion
 ) d;
 return v_data;
end $$;
revoke all on function public.terreno_resumen_publico_v2(date,date) from public,anon,authenticated;
grant execute on function public.terreno_resumen_publico_v2(date,date) to service_role;
commit;
