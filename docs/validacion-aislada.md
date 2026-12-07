# Puertas de validación antes de producción

## Respaldo
1. Confirmar en Supabase la disponibilidad y fecha de un respaldo completo o PITR.
2. Si se usa respaldo lógico, emplear pg_dump compatible con PostgreSQL del proyecto, una conexión autorizada y credenciales suministradas solo localmente. Guardar el archivo privado fuera del repo, con permisos exclusivos y checksum. Nunca incluir claves, códigos, emails, registros ni dump en GitHub.
3. Restaurar exclusivamente en una instancia nueva y aislada, nunca en producción. Verificar conteos, restricciones, secuencias, RLS, funciones, triggers y auditoría. Un snapshot de metadatos no es respaldo de datos.
4. Si no se dispone de conexión y herramienta de backup, detener el corte. Conservar las siete Edge Functions y configuración de secretos de manera separada; pg_dump no incluye el entorno de Edge.

## Staging
- Instancia independiente con datos ficticios, claves propias, URL distinta de producción, cuenta/destinatarios de correo de pruebas.
- Aplicar borradores de SQL de manera controlada en staging, con orden de dependencias documentado. No ejecutar corte_permisos_v2.sql en producción.
- Desplegar selector, solicitud y verificación v2 y API segura; validar gateway y sesiones custom, administrar usuarios y CORS. Verificar que ninguna URL de la compilación de pruebas apunte a producción, incluidas las de validación y administración.
- Pruebas completas de código, registro CINJ/Tribunal, lote, QR, GPS, cierres, correos, exportaciones, recuperación offline, expiración de sesión y cuentas diferentes. Probar pérdida de respuesta después de confirmar una escritura, pérdida de confirmación de correo y reporte reservado interrumpido. Usar solo destinatarios de prueba.
- Acordar si monitor y resumen deben ser públicos (solo agregados sin identificadores/ubicaciones) o privados (detalle según rol). Aprobar qué usuarios pueden consultar cargas de terceros. Verificar histórico sin carga y pendientes antiguos.
- Repetir benchmark con volumen realista y concurrencia; validar índices antes de aplicar.

## Corte coordinado
- Requerir aprobación explícita y respaldo restaurado/verificado. Identificar cada cliente y endpoint legado y ventana de mantenimiento.
- Migrar clientes y funciones, comprobar operación con las rutas v2, desactivar acceso legado que podría evitar controles, retirar permisos públicos mediante migración revisada. Validar que no quedan accesos directos sin autorización. Ejecutar asesores de seguridad y rendimiento.
- Si falla una comprobación crítica, detener corte y usar reversión coordinada de frontend/funciones/permisos. Restituir permisos anteriores también restituye el riesgo; minimizar el tiempo con permisos abiertos. No revertir datos ni sobrescribir producción como prueba.
- No activar VITE_TERRENO_SECURE_API en un despliegue conectado a datos reales hasta completar y aprobar todas las puertas.

## Validación local reproducible (fase 7)
Desde el directorio del candidato, ejecutar npm test, npm run test:browser y npm run test:browser:secure. Para PostgreSQL nativo ejecutar python3 scripts/validar-postgres-nativo.py. Para los seis handlers Deno con HTTP, PostgREST y PostgreSQL, ejecutar python3 scripts/validar-staging-local.py (requiere herramientas locales y dependencias Deno en caché). Los scripts crean datos ficticios, usan loopback y limpian sus instancias. No apuntar estas pruebas a producción.

El respaldo lógico real aún no existe. El script scripts/respaldo-publico-produccion.sh se ejecuta únicamente con host/usuario exactos del panel Connect, contraseña ingresada localmente y autorización; verificar restauración en base independiente. No introducir contraseñas en chats ni repositorios. El ensayo sintético de pg_dump/pg_restore ya pasó. Mantener bloqueo del corte hasta verificar datos reales, gateway hospedado y destinatario de correo de prueba. No activar flag seguro en producción ni desactivar rutas antiguas sin coordinar.

## Fase 8: orden y controles adicionales
Después de sesiones_admin_v2.sql aplicar el borrador retencion_seguridad_v2.sql solo en la instancia aislada. El ensayo de retención debe empezar con simulación; no programar purgas ni borrar códigos, auditorías o recibos de producción. Validar límites globales según tráfico legítimo, agotamiento intencional y recuperación de la ventana; implementar defensa IP solo con origen de red verificado. Solicitar nuevo OTP al cambiar a HMAC v2. Los scripts nativos ya incluyen cierre concurrente y lote atómico con auditoría real.

## Fase 9: auditoría y diagnóstico
Aplicar observabilidad_v2.sql después de retencion_seguridad_v2.sql solo en staging. Probar con sesión normal y administrativa, comprobar cursor, rango y campos visibles. Correlacionar X-Request-Id con logs estructurados; no habilitar captura de cuerpos ni secretos. Verificar disponibilidad/retención de logs del plan hospedado y configurar alertas con destinatarios autorizados antes del corte. El panel presenta contadores bajo demanda y auditoría v2, no historial legado ni monitorización continua.

## Fases 10–13: puertas de seguridad y compilación
Ejecutar npm ci, npm audit --audit-level=high, npm test, ambas suites Playwright, deno check, scripts/validar-postgres-nativo.py y scripts/validar-staging-local.py. Hay siete paquetes moderados pendientes vinculados a ExcelJS. El ensayo nativo reproduce ACL por defecto de Supabase y valida tablas, columnas, secuencias, RPC y RLS; después de corte local ejecutar scripts/comprobar-permisos-candidato.sql. Comparar ACL del día real antes de aplicar la reversión. La compilación v2 rechaza el host productivo conocido, claves no publicables y rutas legadas; confirmar destino real de cualquier proxy, runtime y todas las variables antes de desplegar. Consultar docs/corte-coordinado-v2.md. No es autorización para ejecutar el corte.
