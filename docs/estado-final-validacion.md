# Notificaciones Terreno — candidato local y puertas externas

## Estado
Candidato v2 desarrollado y verificado localmente. No se ha habilitado en producción, ni se han retirado funciones antiguas o permisos productivos. El flag seguro permanece opt-in y la configuración impide compilar apuntando al host productivo conocido.

## Verificaciones reproducibles
- npm ci; npm audit --audit-level=moderate; npm test (66); npm run test:browser (4); npm run test:browser:secure (9).
- deno check --no-config --node-modules-dir=none --lock=deno.lock --frozen-lockfile supabase/functions/{get-access-users-v2,request-daily-code-v2,verify-daily-code-v2,validate-access-session-v2,admin-users-v2,terreno-seguro-v2}/index.ts.
- python3 scripts/validar-postgres-nativo.py; python3 scripts/validar-staging-local.py (herramientas locales instaladas y caché Deno). Datos ficticios; apagado al terminar.
- node scripts/validar-xlsx-v2.mjs DIRECTORIO_QA; python -W error scripts/comprobar-xlsx-v2.py DIRECTORIO_QA (openpyxl 3.1.5 en entorno QA). CI contiene los ensayos de navegador y XLSX y lock Deno, aún debe pasar remotamente.

## Puertas reales restantes, no más fases artificiales
1. Obtener conexión de solo lectura autorizada desde el panel Supabase Connect y ejecutar el respaldo privado del esquema public; restaurar en instancia separada y verificar datos. No pegar contraseña en chat ni repositorio. No es respaldo de todos los componentes hospedados.
2. Crear/seleccionar un proyecto Supabase realmente independiente con datos ficticios. No hay autorización específica para contratar recursos o cambiar otra organización; confirmar destino/costo antes de crear. Verificar gateway, RLS, CORS, secretos por nombre y despliegue de seis funciones.
3. Configurar Pages candidato con URL de staging, secreto exclusivo en runtime (no VITE), flags de ingreso y rutas OTP. Verificar rechazo directo, cabeceras Cloudflare, proxy, redes compartidas, rate limit, IPv6; no confiar en un header sin validar topología. Configurar alertas externas mediante ventana de logs real y destinatario aprobado.
4. Ejecutar prueba con teléfono físico, cámara/QR, GPS, modo avión, inicio de sesión, sincronización, lotes, cierre y correo real exclusivamente a destinatario de pruebas. Abrir ambos XLSX con Excel. Confirmar roles y visibilidad del monitor; los usuarios normales solo ven sus cargas en v2. Confirmar reglas de códigos reutilizables y retención. Auditoría independiente antes del corte.
5. Solo con las puertas anteriores aprobadas: aplicar procedimiento coordinado docs/corte-coordinado-v2.md. La rama main y los despliegues productivos no se modifican antes de autorización. No mezclar clientes de escritura v1/v2; retirar siete endpoints legados y ACL conjuntamente. Reversión ensayada en PostgreSQL nativo. Mantener datos ya aceptados y conciliar reportes/recibos, no restaurar dump sobre producción como rollback ordinario.

## Configuración del ingreso opcional de pruebas
Pages runtime: VITE_TERRENO_SECURE_API=true, TERRENO_TRUSTED_INGRESS=true, TERRENO_STAGING_SUPABASE_URL=URL_STAGING, TERRENO_INGRESS_SECRET=secreto aleatorio independiente. Compilación: VITE_TERRENO_SECURE_API=true, VITE_TERRENO_TRUSTED_INGRESS=true, VITE_REQUEST_DAILY_CODE_URL=/api/secure-auth/request-daily-code-v2, VITE_VERIFY_DAILY_CODE_URL=/api/secure-auth/verify-daily-code-v2, resto de URLs y clave publicable del mismo staging. Edge runtime: TERRENO_TRUSTED_INGRESS=true, TERRENO_INGRESS_SECRET=el mismo secreto, orígenes autorizados y secretos de correo de prueba. No incorporar valores de secretos al repositorio. Si el ingreso falla, no desactivar la comprobación en producción; revisar configuración aislada.
