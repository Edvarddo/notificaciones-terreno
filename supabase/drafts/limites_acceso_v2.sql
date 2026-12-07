-- BORRADOR NO APLICADO. Limita solicitudes e intentos de verificación atómicamente.
begin;
create table public.terreno_limites_acceso_v2 (
 usuario_id uuid not null references public.users(id),
 operacion text not null check(operacion in ('solicitar','verificar')),
 inicio timestamptz not null,
 intentos integer not null check(intentos>0),
 primary key(usuario_id,operacion)
);
alter table public.terreno_limites_acceso_v2 enable row level security;
revoke all on public.terreno_limites_acceso_v2 from public,anon,authenticated;
grant select,insert,update,delete on public.terreno_limites_acceso_v2 to service_role;
-- A single bounded row per operation limits abuse across accounts.
create table public.terreno_limites_global_v2 (
 operacion text primary key check(operacion in ('solicitar','verificar')),
 inicio timestamptz not null,
 intentos integer not null check(intentos>0)
);
alter table public.terreno_limites_global_v2 enable row level security;
revoke all on public.terreno_limites_global_v2 from public,anon,authenticated;
grant select,insert,update,delete on public.terreno_limites_global_v2 to service_role;
create table public.terreno_limites_ip_v2(
 ip_hash text not null check(ip_hash ~ '^[a-f0-9]{64}$'),
 operacion text not null check(operacion in ('solicitar','verificar')),
 inicio timestamptz not null,
 intentos integer not null check(intentos>0),
 primary key(ip_hash,operacion)
);
alter table public.terreno_limites_ip_v2 enable row level security;
revoke all on public.terreno_limites_ip_v2 from public,anon,authenticated;
grant select,insert,update,delete on public.terreno_limites_ip_v2 to service_role;
create index terreno_limites_ip_v2_inicio_idx on public.terreno_limites_ip_v2(inicio);
create function public.terreno_limitar_acceso_v2(p_usuario uuid,p_operacion text,p_ip_hash text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 v_max integer; v_ip_max integer; v_global integer; v_ventana interval; v_inicio timestamptz; v_n integer; v_now timestamptz;
begin
 if p_operacion='solicitar' then v_max:=1; v_ip_max:=5; v_global:=30; v_ventana:=interval '2 minutes';
 elsif p_operacion='verificar' then v_max:=5; v_ip_max:=20; v_global:=120; v_ventana:=interval '15 minutes';
 else raise exception 'Operación inválida' using errcode='22023'; end if;
 -- Ingress-only pseudonymous network limit. Direct callers cannot supply this RPC argument.
 if p_ip_hash is not null then
  if p_ip_hash !~ '^[a-f0-9]{64}$' then raise exception 'Identificador inválido' using errcode='22023'; end if;
  v_now:=clock_timestamp();
  insert into public.terreno_limites_ip_v2 as i(ip_hash,operacion,inicio,intentos) values(p_ip_hash,p_operacion,v_now,1)
  on conflict(ip_hash,operacion) do update
   set inicio=case when i.inicio+v_ventana<=clock_timestamp() then clock_timestamp() else i.inicio end,
       intentos=case when i.inicio+v_ventana<=clock_timestamp() then 1 else least(i.intentos+1,v_ip_max+1) end
  returning inicio,intentos into v_inicio,v_n;
  if v_n>v_ip_max then return jsonb_build_object('allowed',false,'retry_after',greatest(1,ceil(extract(epoch from(v_inicio+v_ventana-clock_timestamp())))::int)); end if;
 end if;
 -- Global ceiling counts every well-formed attempt, even unknown UUIDs.
 -- No IP header is trusted, and no per-IP data is stored here.
 v_now:=clock_timestamp();
 insert into public.terreno_limites_global_v2 as g(operacion,inicio,intentos)
 values(p_operacion,v_now,1)
 on conflict(operacion) do update
 set inicio=case when g.inicio+v_ventana<=clock_timestamp() then clock_timestamp() else g.inicio end,
 intentos=case when g.inicio+v_ventana<=clock_timestamp() then 1 else least(g.intentos+1,v_global+1) end
 returning inicio,intentos into v_inicio,v_n;
 if v_n>v_global then
  return jsonb_build_object('allowed',false,'retry_after',greatest(1,ceil(extract(epoch from(v_inicio+v_ventana-clock_timestamp())))::int));
 end if;
 -- Do not allocate per-user rows for arbitrary IDs; no public privileges.
 if not exists(select 1 from public.users where id=p_usuario and active=true) then
   return jsonb_build_object('allowed',false,'retry_after',120);
 end if;
 v_now:=clock_timestamp();
 insert into public.terreno_limites_acceso_v2 as l(usuario_id,operacion,inicio,intentos)
 values(p_usuario,p_operacion,v_now,1)
 on conflict(usuario_id,operacion) do update
 set inicio=case when l.inicio+v_ventana<=clock_timestamp() then clock_timestamp() else l.inicio end,
 intentos=case when l.inicio+v_ventana<=clock_timestamp() then 1 else least(l.intentos+1,v_max+1) end
 returning inicio,intentos into v_inicio,v_n;
 return jsonb_build_object('allowed',v_n<=v_max,'retry_after',
 case when v_n<=v_max then 0 else greatest(1,ceil(extract(epoch from(v_inicio+v_ventana-clock_timestamp())))::int) end);
end $$;
revoke all on function public.terreno_limitar_acceso_v2(uuid,text,text) from public,anon,authenticated;
grant execute on function public.terreno_limitar_acceso_v2(uuid,text,text) to service_role;
commit;
