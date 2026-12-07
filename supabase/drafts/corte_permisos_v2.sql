-- BORRADOR NO APLICADO. SOLO DESPUES DE MIGRAR TODOS LOS CLIENTES Y ENDPOINTS.
-- El API seguro usa service_role. El selector debe usar get-access-users.
-- No ejecutar hasta probar reportes, monitor, resumen, histórico y rollback.
begin;
revoke all on table public.notificaciones_terreno,public.cargas_terreno,public.users,public.daily_access_codes,public.auditoria_acciones from public,anon,authenticated;
revoke all on sequence public.notificaciones_terreno_id_seq,public.auditoria_acciones_id_seq,public.daily_access_codes_id_seq from public,anon,authenticated;
revoke execute on function public.eliminar_notificacion_auditada(bigint,text,uuid),public.auditar_eliminacion_notificacion() from public,anon,authenticated;
-- Trigger can continue invoking its function. Preserve service_role execution for legacy audit RPC.
grant execute on function public.eliminar_notificacion_auditada(bigint,text,uuid) to service_role;
commit;
