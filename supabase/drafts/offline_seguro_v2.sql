-- BORRADOR NO APLICADO. Ejecutar después de auditoria_consultas_v2, terreno_mutacion_v2 y cargas_seguras_v2.
begin;
create table public.terreno_offline_recibos_v2 (
 actor_id uuid not null references public.users(id),
 operacion_id uuid not null,
 payload jsonb not null,
 resultado jsonb,
 creado_en timestamptz not null default clock_timestamp(),
 primary key(actor_id,operacion_id)
);
alter table public.terreno_offline_recibos_v2 enable row level security;
revoke all on public.terreno_offline_recibos_v2 from public,anon,authenticated;
grant select,insert,update on public.terreno_offline_recibos_v2 to service_role;
create function public.terreno_replay_v2(p_actor uuid,p_action text,p_payload jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_id uuid; v_rows jsonb; v_receipt public.terreno_offline_recibos_v2%rowtype; v_result jsonb; v_fecha date; v_carga uuid; v_efectivas jsonb;
begin
 if p_action is distinct from 'replay_offline' or (p_payload->>'propietario')::uuid is distinct from p_actor then
   raise exception 'No autorizado' using errcode='42501';
 end if;
 perform 1 from public.users where id=p_actor and active=true and role in ('user','admin') for share;
 if not found then raise exception 'No autorizado' using errcode='42501'; end if;
 v_id:=(p_payload->>'operacion_id')::uuid;
 v_rows:=p_payload->'filas';
 if v_id is null or jsonb_typeof(v_rows) is distinct from 'array' then raise exception 'Operación inválida' using errcode='22023'; end if;
 if jsonb_array_length(v_rows) not between 1 and 500 then raise exception 'Lote inválido' using errcode='22023'; end if;
 v_efectivas:=v_rows;
 if p_payload->'asignar_carga'='true'::jsonb then
   v_fecha:=(v_rows->0->>'fecha_certificacion')::date;
   if v_fecha is null or exists(select 1 from jsonb_array_elements(v_rows) f where f->>'carga_id' is not null or (f->>'fecha_certificacion')::date is distinct from v_fecha) then
     raise exception 'No se permite reasignar cargas ni mezclar fechas' using errcode='22023';
   end if;
 elsif p_payload ? 'asignar_carga' or exists(select 1 from jsonb_array_elements(v_rows) f where f->>'carga_id' is null) then
   raise exception 'Asignación explícita requerida' using errcode='22023';
 end if;
 insert into public.terreno_offline_recibos_v2(actor_id,operacion_id,payload)
 values(p_actor,v_id,v_rows) on conflict(actor_id,operacion_id) do nothing;
 select * into v_receipt from public.terreno_offline_recibos_v2 where actor_id=p_actor and operacion_id=v_id for update;
 if v_receipt.payload is distinct from v_rows then raise exception 'Operación reutilizada con otros datos' using errcode='22023'; end if;
 if v_receipt.resultado is not null then return jsonb_build_object('resultado',v_receipt.resultado,'reutilizado',true); end if;
 if p_payload->'asignar_carga'='true'::jsonb then
   v_carga:=(public.terreno_carga_v2(p_actor,'crear_carga',jsonb_build_object('fecha',v_fecha))->>'id')::uuid;
   select jsonb_agg(f||jsonb_build_object('carga_id',v_carga) order by ord) into v_efectivas
   from jsonb_array_elements(v_rows) with ordinality as f(f,ord);
 end if;
 v_result:=public.terreno_mutacion_v2(p_actor,'insertar',jsonb_build_object('filas',v_efectivas));
 if v_carga is not null then v_result:=v_result||jsonb_build_object('carga_id',v_carga); end if;
 update public.terreno_offline_recibos_v2 set resultado=v_result where actor_id=p_actor and operacion_id=v_id;
 return jsonb_build_object('resultado',v_result,'reutilizado',false);
end $$;
revoke all on function public.terreno_replay_v2(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.terreno_replay_v2(uuid,text,jsonb) to service_role;
commit;
