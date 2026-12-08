-- BORRADOR NO APLICADO. Probar junto al esquema real antes del corte.
begin;
create table public.terreno_reportes_v2 (
 carga_id uuid primary key references public.cargas_terreno(id),
 actor_id uuid not null references public.users(id),
 snapshot jsonb not null,
 estado text not null default 'pendiente' check (estado in ('pendiente','enviando','enviado','revision')),
 creado_en timestamptz not null default now(),
 intento_id uuid,
 iniciado_en timestamptz,
 enviado_en timestamptz,
 proveedor_id text
);
alter table public.terreno_reportes_v2 enable row level security;
revoke all on public.terreno_reportes_v2 from public,anon,authenticated;
grant select,insert,update on public.terreno_reportes_v2 to service_role;

create function public.terreno_carga_v2(p_actor uuid,p_action text,p_payload jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 v_role text; v_carga public.cargas_terreno%rowtype; v_job public.terreno_reportes_v2%rowtype;
 v_fecha date; v_registros jsonb; v_usuario jsonb;
begin
 select role into v_role from public.users where id=p_actor and active=true for share;
 if not found or v_role not in ('user','admin') then raise exception 'No autorizado' using errcode='42501'; end if;
 if p_action='listar_reportes' then
   v_fecha:=(p_payload->>'fecha')::date;
   if v_fecha is null then raise exception 'Fecha requerida' using errcode='22023'; end if;
   return (with cargas_visibles as (
     select c.*,row_number() over(order by c.creada_en asc,c.id asc) as numero_carga
     from public.cargas_terreno c
     where c.fecha_certificacion=v_fecha and (c.user_id=p_actor or v_role='admin')
   )
   select coalesce(jsonb_agg(jsonb_build_object(
     'carga_id',r.carga_id,'fecha',c.fecha_certificacion,'cerrada_en',c.cerrada_en,
     'numero_carga',c.numero_carga,'enviado_en',r.enviado_en,
     'notificaciones',case when jsonb_typeof(r.snapshot->'registros')='array' then jsonb_array_length(r.snapshot->'registros') else null end,
     'usuario',r.snapshot->'usuario'->>'initials',
     'estado',case when r.estado='enviando' and r.iniciado_en<clock_timestamp()-interval '10 minutes' then 'revision' else r.estado end,
     'proveedor_confirmado',r.proveedor_id is not null
   ) order by c.cerrada_en desc,c.id desc),'[]'::jsonb)
   from public.terreno_reportes_v2 r join cargas_visibles c on c.id=r.carga_id);
 elsif p_action='recuperar_reporte' then
   select * into v_carga from public.cargas_terreno where id=(p_payload->>'carga_id')::uuid for share;
   if not found or (v_carga.user_id is distinct from p_actor and v_role<>'admin') then raise exception 'No autorizado' using errcode='42501'; end if;
   select * into v_job from public.terreno_reportes_v2 where carga_id=v_carga.id;
   if not found then raise exception 'Reporte no encontrado' using errcode='P0002'; end if;
   -- Only a never-reserved report can be recovered. Ambiguous sends require provider reconciliation.
   return jsonb_build_object('carga_id',v_job.carga_id,'estado',case when v_job.estado='enviando' and v_job.iniciado_en<clock_timestamp()-interval '10 minutes' then 'revision' else v_job.estado end);
 elsif p_action='crear_carga' then
   v_fecha := (p_payload->>'fecha')::date;
   if v_fecha is null then raise exception 'Fecha requerida' using errcode='22023'; end if;
   insert into public.cargas_terreno(fecha_certificacion,user_id,estado)
   values(v_fecha,p_actor,'activa')
   on conflict (fecha_certificacion,user_id) where estado='activa' do nothing
   returning * into v_carga;
   if not found then
     select * into v_carga from public.cargas_terreno where fecha_certificacion=v_fecha and user_id=p_actor and estado='activa' for update;
     if not found then raise exception 'Reintentar carga' using errcode='40001'; end if;
   end if;
   return to_jsonb(v_carga);
 elsif p_action='cerrar_carga' then
   select * into v_carga from public.cargas_terreno where id=(p_payload->>'carga_id')::uuid for update;
   if not found then raise exception 'Carga no encontrada' using errcode='P0002'; end if;
   if v_carga.user_id is distinct from p_actor and v_role<>'admin' then raise exception 'No autorizado' using errcode='42501'; end if;
   if v_carga.fecha_certificacion is distinct from (p_payload->>'fecha')::date then raise exception 'Fecha inválida' using errcode='22023'; end if;
   select * into v_job from public.terreno_reportes_v2 where carga_id=v_carga.id;
   if found then return jsonb_build_object('carga_id',v_carga.id,'estado',v_job.estado,'reutilizado',true); end if;
   if v_carga.estado<>'activa' then raise exception 'Carga ya cerrada fuera de v2' using errcode='22023'; end if;
   select coalesce(jsonb_agg(to_jsonb(n) order by n.id desc),'[]'::jsonb) into v_registros
     from public.notificaciones_terreno n where n.carga_id=v_carga.id;
   update public.cargas_terreno set estado='cerrada',cerrada_en=clock_timestamp() where id=v_carga.id returning * into v_carga;
   select jsonb_build_object('id',id,'initials',initials,'email',email) into v_usuario from public.users where id=v_carga.user_id;
   insert into public.terreno_reportes_v2(carga_id,actor_id,snapshot)
     values(v_carga.id,p_actor,jsonb_build_object('carga',to_jsonb(v_carga),'registros',v_registros,'usuario',v_usuario)) returning * into v_job;
   return jsonb_build_object('carga_id',v_carga.id,'estado',v_job.estado,'reutilizado',false);
 end if;
 raise exception 'Operación inválida' using errcode='22023';
end $$;
revoke all on function public.terreno_carga_v2(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.terreno_carga_v2(uuid,text,jsonb) to service_role;

-- Worker interno: una sola reserva por reporte. Si hay resultado ambiguo, no reenviar automáticamente.
create function public.terreno_reservar_reporte_v2(p_carga uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_job public.terreno_reportes_v2%rowtype;
begin
 update public.terreno_reportes_v2 set estado='enviando',intento_id=gen_random_uuid(),iniciado_en=clock_timestamp()
 where carga_id=p_carga and estado='pendiente' returning * into v_job;
 if not found then return null; end if;
 return to_jsonb(v_job);
end $$;
create function public.terreno_resultado_reporte_v2(p_carga uuid,p_intento uuid,p_estado text,p_proveedor text)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if p_estado is null or p_estado not in ('enviado','revision') or (p_estado='enviado' and nullif(trim(p_proveedor),'') is null)
 then raise exception 'Resultado inválido' using errcode='22023'; end if;
 update public.terreno_reportes_v2 set estado=p_estado,proveedor_id=p_proveedor,
 enviado_en=case when p_estado='enviado' then clock_timestamp() else null end
 where carga_id=p_carga and intento_id=p_intento and estado='enviando';
 return found;
end $$;
revoke all on function public.terreno_reservar_reporte_v2(uuid),public.terreno_resultado_reporte_v2(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.terreno_reservar_reporte_v2(uuid),public.terreno_resultado_reporte_v2(uuid,uuid,text,text) to service_role;
commit;
