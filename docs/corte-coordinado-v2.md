# Corte coordinado de Notificaciones Terreno v2 — borrador
No ejecutar en producción hasta autorización expresa, respaldo real restaurado, aprobación de alcance del monitor y pruebas físicas/hospedadas. La compilación v2 rechaza el proyecto productivo; retirar ese bloqueo exige un cambio de release separado y revisado.

## Inventario de funciones
| Legada | Candidata | Acción de corte propuesta |
|---|---|---|
| request-daily-code | request-daily-code-v2 | Retirar acceso antiguo después de cambiar clientes |
| verify-daily-code | verify-daily-code-v2 | Retirar emisión de tokens anteriores; solicitar OTP nuevo |
| validate-access-session | validate-access-session-v2 | Retirar validador v1 |
| admin-users | admin-users-v2 | Retirar administración legada |
| get-access-users | get-access-users-v2 | Retirar selector anterior |
| finalizar-carga | terreno-seguro-v2 | Retirar cierre legado, evita bypass y doble correo |
| generate-daily-code | Sin reemplazo público | Retirar generador legado previa comprobación de consumidores |

El proxy /api/preview-auth está bloqueado en el candidato cuando su entorno declara VITE_TERRENO_SECURE_API=true. Revisar también sus variables de runtime y retirar aliases antiguos durante el corte. No basta con esconder botones o revocar las tablas: las funciones antiguas de service_role podrían seguir escribiendo.

## Puertas obligatorias
1. Respaldo lógico privado y restauración independiente; copia de funciones activas, inventario de secretos por nombre (no valores) y configuraciones; confirmar ACL del día del corte.
2. Desplegar v2 exclusivamente en Supabase independiente; probar gateway, CORS, autenticación, correo de prueba, dispositivos físicos y permisos.
3. Decidir visibilidad de monitor y roles. Aprobar límites, retención y tratamiento de pendientes antiguos. Preservar histórico y códigos vigentes según política.
4. Ensayar corte en staging, incluyendo detención de endpoints legados, recompilación sin referencias efectivas a v1 y comprobación de permisos con scripts/comprobar-permisos-candidato.sql. Verificar nuevas rutas, rechazo de direct REST y de llamadas antiguas, salida/reentrada, sincronización y cierre.
5. Ventana de cambio coordinada y aprobación del responsable. No ejecutar a ciegas ni mezclar versiones de escritura. Reconciliar cargas abiertas y colas antes de habilitar v2. Retirar endpoints antiguos y permisos directos en coordinación con el cliente. Verificar telemetría sin secretos y reportes, registro y exportaciones.
6. Si se detecta un fallo crítico, detener nuevas escrituras y preservar los datos ya aceptados. Restaurar código/funciones anteriores y ACL originales capturadas con revisión; no restaurar un dump sobre producción como rollback normal. La reversión restituye el riesgo original. Conciliar reportes y recibos v2 antes de reabrir. No eliminar las tablas nuevas ni reintentar correos ambiguos.
