-- BORRADOR, NO APLICADO. Retención candidata de metadatos efímeros.
-- No toca notificaciones, cargas, auditorías, códigos legados ni recibos offline.
-- Requiere aprobación explícita antes de activar ejecución periódica.
begin;
create index terreno_sesiones_v2_expira_idx on public.terreno_sesiones_v2(expira_en);
create index terreno_limites_acceso_v2_inicio_idx on public.terreno_limites_acceso_v2(inicio);
grant delete on public.terreno_sesiones_v2 to service_role;
create function public.terreno_retencion_seguridad_v2(p_simular boolean default true,p_limite integer default 500)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 v_now timestamptz:=clock_timestamp(); v_s integer; v_l integer; v_ip integer; v_c integer;
begin
 if p_simular is null or p_limite is null or p_limite not between 1 and 1000 then raise exception 'Parámetros inválidos' using errcode='22023'; end if;
 -- Expiration/revocation must be at least seven days old.
 select count(*) into v_s from public.terreno_sesiones_v2
 where expira_en<v_now-interval '7 days' or revocada_en<v_now-interval '7 days';
 select count(*) into v_l from public.terreno_limites_acceso_v2 where inicio<v_now-interval '48 hours';
 select count(*) into v_ip from public.terreno_limites_ip_v2 where inicio<v_now-interval '48 hours';
 -- Legacy codes: count only, pending an agreed retention policy.
 select count(*) into v_c from public.daily_access_codes where expires_at<v_now-interval '7 days';
 if p_simular then return jsonb_build_object('simulacion',true,'sesiones_elegibles',v_s,'limites_elegibles',v_l,'limites_ip_elegibles',v_ip,'codigos_expirados_solo_conteo',v_c); end if;
 with targets as (
  select token_hash from public.terreno_sesiones_v2
  where expira_en<v_now-interval '7 days' or revocada_en<v_now-interval '7 days'
  order by expira_en,token_hash limit p_limite for update skip locked
 )
 delete from public.terreno_sesiones_v2 s using targets t where s.token_hash=t.token_hash;
 get diagnostics v_s=row_count;
 with targets as (
  select usuario_id,operacion from public.terreno_limites_acceso_v2
  where inicio<v_now-interval '48 hours'
  order by inicio,usuario_id,operacion limit p_limite for update skip locked
 )
 delete from public.terreno_limites_acceso_v2 l using targets t where l.usuario_id=t.usuario_id and l.operacion=t.operacion;
 get diagnostics v_l=row_count;
 with targets as (
  select ip_hash,operacion from public.terreno_limites_ip_v2 where inicio<v_now-interval '48 hours'
  order by inicio,ip_hash,operacion limit p_limite for update skip locked
 )
 delete from public.terreno_limites_ip_v2 i using targets t where i.ip_hash=t.ip_hash and i.operacion=t.operacion;
 get diagnostics v_ip=row_count;
 return jsonb_build_object('simulacion',false,'sesiones_eliminadas',v_s,'limites_eliminados',v_l,'limites_ip_eliminados',v_ip,'codigos_expirados_solo_conteo',v_c);
end $$;
revoke all on function public.terreno_retencion_seguridad_v2(boolean,integer) from public,anon,authenticated;
grant execute on function public.terreno_retencion_seguridad_v2(boolean,integer) to service_role;
commit;
