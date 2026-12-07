# Seguridad backend — fase 1

Rama independiente desde 079868c. No desplegar ni activar la API v2 en producción todavía.
La aplicación utiliza tokens diarios propios, no JWT de Supabase Auth. La API candidata verifica el token contra validate-access-session y extrae el actor del resultado, nunca del payload. El RPC candidato usa SECURITY INVOKER, restringido a service_role. Bloquea cargas dentro de la transacción y comprueba propietario/estado para registros nuevos. En edición/eliminación el borrador permite al propietario o administrador; confirmar reglas para cargas cerradas y registros históricos antes de activarlo. Los registros sin carga vinculada quedan pendientes de conciliación, no se reasignan automáticamente.

## Alcance
- Candidato API v2: inserción individual/lote, edición y eliminación auditada, lista cerrada de campos; pruebas con dependencias simuladas.
- Cliente opt-in VITE_TERRENO_SECURE_API=true y VITE_TERRENO_SECURE_URL; no se activa por defecto ni se vuelve a escrituras públicas tras un error.
- SQL en supabase/drafts; validado en PostgreSQL embebido (PGlite) con esquema mínimo y datos ficticios. No es una migración aplicada ni una prueba completa contra el esquema de producción.
- Snapshot de esquema, permisos y siete funciones activas guardado fuera del repo público. No equivale a un respaldo restaurable de los datos.

## Puertas de salida obligatorias
1. Verificar respaldo restaurable, reproducir esquema completo en PostgreSQL aislado y ampliar pruebas de concurrencia, auditoría real y compatibilidad histórica. Las primeras pruebas de permisos RPC, cargas ajenas/cerradas, usuarios inactivos, duplicados y rollback ya pasan en PGlite.
2. Proteger creación/cierre de cargas y correo; cierre atómico/idempotente con reintentos de envío. Reconciliar offline con sesión y propietario (especialmente lotes sin carga). Auditoría de edición.
3. Diseñar lectura autenticada; conservar monitor y resumen públicos solo con proyección aprobada y sin datos sensibles innecesarios. Selector público devuelve solo iniciales e ID, no correos/roles.
4. Añadir límites de verificación OTP y solicitud atómicos; revocación de sesión y revisión del generador antiguo. Corregir CORS mediante dominios autorizados en backend, no confiar en Origin como identidad.
5. Añadir pruebas integrales y despliegue aislado. Validar Vercel y Cloudflare con API nueva antes de revocar permisos públicos y ejecutar migraciones restrictivas. Preparar rollback coordinado.
6. Verificar asesores de Supabase y pruebas de acceso directo anónimo tras el corte.

Hasta el corte final el riesgo de las políticas públicas EXISTENTES sigue presente; estas piezas no constituyen una corrección de producción.
