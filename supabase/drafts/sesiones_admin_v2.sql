-- BORRADOR NO APLICADO. Tokens aleatorios; solo sus hashes se guardan.
begin;
create table public.terreno_sesiones_v2 (
 token_hash text primary key check(token_hash ~ '^[a-f0-9]{64}$'),
 user_id uuid not null references public.users(id),
 creada_en timestamptz not null default clock_timestamp(),
 expira_en timestamptz not null,
 revocada_en timestamptz
);
create index terreno_sesiones_v2_user_idx on public.terreno_sesiones_v2(user_id);
alter table public.terreno_sesiones_v2 enable row level security;
revoke all on public.terreno_sesiones_v2 from public,anon,authenticated;
grant select,insert,update on public.terreno_sesiones_v2 to service_role;
create function public.terreno_crear_sesion_v2(p_usuario uuid,p_hash text,p_expira timestamptz)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 perform 1 from public.users where id=p_usuario and active=true for share;
 if not found then raise exception 'No autorizado' using errcode='42501'; end if;
 if p_hash is null or p_hash !~ '^[a-f0-9]{64}$' or p_expira is null or p_expira<=clock_timestamp() or p_expira>clock_timestamp()+interval '4 hours' then
  raise exception 'Sesión inválida' using errcode='22023';
 end if;
 insert into public.terreno_sesiones_v2(token_hash,user_id,expira_en) values(p_hash,p_usuario,p_expira);
 return true;
end $$;
create function public.terreno_validar_sesion_v2(p_hash text)
returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce((select jsonb_build_object('ok',true,'user_id',u.id,'session_expires_at',s.expira_en)
 from public.terreno_sesiones_v2 s join public.users u on u.id=s.user_id
 where s.token_hash=p_hash and s.revocada_en is null and s.expira_en>statement_timestamp() and u.active=true),
 jsonb_build_object('ok',false))
$$;
create function public.terreno_revocar_sesion_v2(p_hash text)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 update public.terreno_sesiones_v2 set revocada_en=clock_timestamp() where token_hash=p_hash and revocada_en is null;
 return true;
end $$;
create table public.terreno_admin_auditoria_v2 (
 id bigint generated always as identity primary key,actor_id uuid not null references public.users(id),
 objetivo_id uuid not null references public.users(id),accion text not null,
 antes jsonb,despues jsonb,creado_en timestamptz not null default clock_timestamp()
);
alter table public.terreno_admin_auditoria_v2 enable row level security;
revoke all on public.terreno_admin_auditoria_v2 from public,anon,authenticated;
grant select,insert on public.terreno_admin_auditoria_v2 to service_role;
revoke all on sequence public.terreno_admin_auditoria_v2_id_seq from public,anon,authenticated;
grant usage on sequence public.terreno_admin_auditoria_v2_id_seq to service_role;
create function public.terreno_admin_v2(p_actor uuid,p_action text,p_payload jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_target public.users%rowtype; v_after public.users%rowtype; v_id uuid; v_data jsonb; v_initials text; v_email text;
begin
 if p_action not in ('me','list','create','set_active','set_role') or p_action is null then raise exception 'Acción inválida' using errcode='22023'; end if;
 if p_action not in ('me','list') then lock table public.users in share row exclusive mode; end if;
 perform 1 from public.users where id=p_actor and active and role='admin' for share;
 if not found then raise exception 'No autorizado' using errcode='42501'; end if;
 if p_action='me' then return jsonb_build_object('ok',true,'isAdmin',true); end if;
 if p_action='list' then
  select coalesce(jsonb_agg(to_jsonb(u) order by created_at desc),'[]'::jsonb) into v_data from (
    select id,initials,email,active,role,created_at from public.users
  ) u;
  return jsonb_build_object('ok',true,'users',v_data);
 end if;
 if p_action='create' then
  v_initials:=upper(trim(p_payload->>'initials'));v_email:=lower(trim(p_payload->>'email'));
  if v_initials is null or v_initials !~ '^[A-Z0-9]{2,10}$' or v_email is null or length(v_email)>255 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
   raise exception 'Datos inválidos' using errcode='22023';
  end if;
  insert into public.users(initials,email,active,role) values(v_initials,v_email,true,'user') returning * into v_after;
 else
  v_id:=(p_payload->>'id')::uuid;
  select * into v_target from public.users where id=v_id for update;
  if not found then raise exception 'Usuario no encontrado' using errcode='P0002'; end if;
  if p_action='set_role' then
   if p_payload->>'role' is null or p_payload->>'role' not in ('user','admin') then raise exception 'Rol inválido' using errcode='22023'; end if;
   if v_id=p_actor and p_payload->>'role'='user' then raise exception 'No puedes quitar tu acceso' using errcode='42501'; end if;
   update public.users set role=p_payload->>'role' where id=v_id returning * into v_after;
  else
   if jsonb_typeof(p_payload->'active') is distinct from 'boolean' then raise exception 'Estado inválido' using errcode='22023'; end if;
   if v_id=p_actor and (p_payload->>'active')::boolean=false then raise exception 'No puedes quitar tu acceso' using errcode='42501'; end if;
   update public.users set active=(p_payload->>'active')::boolean where id=v_id returning * into v_after;
  end if;
  if not exists(select 1 from public.users where active and role='admin') then raise exception 'Debe permanecer un administrador' using errcode='42501'; end if;
  if v_after.role is distinct from v_target.role or v_after.active is distinct from v_target.active then
   update public.terreno_sesiones_v2 set revocada_en=clock_timestamp() where user_id=v_id and revocada_en is null;
  end if;
 end if;
 insert into public.terreno_admin_auditoria_v2(actor_id,objetivo_id,accion,antes,despues)
 values(p_actor,v_after.id,p_action,case when p_action='create' then null else jsonb_build_object('role',v_target.role,'active',v_target.active) end,
 jsonb_build_object('role',v_after.role,'active',v_after.active));
 return jsonb_build_object('ok',true);
end $$;
revoke all on function public.terreno_crear_sesion_v2(uuid,text,timestamptz),public.terreno_validar_sesion_v2(text),public.terreno_revocar_sesion_v2(text),public.terreno_admin_v2(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.terreno_crear_sesion_v2(uuid,text,timestamptz),public.terreno_validar_sesion_v2(text),public.terreno_revocar_sesion_v2(text),public.terreno_admin_v2(uuid,text,jsonb) to service_role;
commit;
