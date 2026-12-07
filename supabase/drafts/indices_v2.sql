-- BORRADOR NO APLICADO. Ejecutar individualmente fuera de una transacción.
-- Validar EXPLAIN (ANALYZE, BUFFERS) en entorno aislado y medir antes/después.
-- Confirmar que los nombres y definiciones no existen con otra forma.
create index concurrently if not exists notificaciones_terreno_carga_fecha_id_v2_idx
 on public.notificaciones_terreno(carga_id,fecha_certificacion,id);
create index concurrently if not exists notificaciones_terreno_fecha_id_v2_idx
 on public.notificaciones_terreno(fecha_certificacion,id);
create index concurrently if not exists cargas_terreno_user_id_v2_idx
 on public.cargas_terreno(user_id);
create index concurrently if not exists daily_access_codes_user_created_v2_idx
 on public.daily_access_codes(user_id,created_at desc);
create index concurrently if not exists daily_access_codes_user_date_exp_v2_idx
 on public.daily_access_codes(user_id,code_date,expires_at desc);
