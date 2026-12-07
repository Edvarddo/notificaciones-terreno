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


## Fase 2: cargas y protección de acceso (candidatos aislados)
- Creación de carga derivada de sesión, con unicidad por usuario/fecha.
- Cierre transaccional y snapshot de todos los registros de la carga. Una sola fila de outbox por cierre, reserva única, resultado ligado al intento. Si el proveedor no confirma, revisión manual: no prometer exactamente una entrega de correo. Un worker interrumpido queda en estado enviando y requiere conciliación; se añadió el procesador inyectable con clave de idempotencia estable y pruebas de resultado ambiguo; falta conectar el renderer real, Resend y la ejecución/reconciliación del worker. No se conecta aún el botón de cierre al candidato, para evitar indicar que se envió correo sin enviarlo. No activar el flag del frontend hasta completar el flujo de cierre.
- Limitador SQL atómico por usuario y operación: propuesta 1 solicitud/2 minutos y 5 verificaciones/15 minutos, con respuesta 429 y tiempo restante. Consume intentos antes de validar; ventana se reinicia al expirar. El guard está probado, pero todavía debe integrarse DENTRO de las funciones de acceso durante el corte; un wrapper público no protege si las rutas anteriores permanecen abiertas. Falta defensa por IP/global, recuperación ante bloqueo intencional y política de consumo/revocación de códigos.
- Pruebas sobre PGlite con tablas ficticias; no se han enviado correos ni cambiado Supabase. Falta validación de concurrencia real de múltiples conexiones y reglas históricas.

- Se propusieron cinco índices en indices_v2.sql (incluyendo las tres claves foráneas observadas). No se han creado: validar planes y carga de escritura en una copia aislada. CREATE INDEX CONCURRENTLY requiere ejecución fuera de una transacción; no ejecutar automáticamente.
- El procesador de reportes se probó sin red ni correos: reserva única, respuesta válida, timeout, falta de ID del proveedor y fallo al registrar resultado. No existe garantía absoluta de entrega única si un proveedor acepta un mensaje y se pierde la respuesta; se exige conciliación antes de reintentar.


## Fase 3: auditoría, consultas y offline (candidatos)
- Instalar borradores en orden: auditoria_consultas_v2.sql, terreno_mutacion_v2.sql, offline_seguro_v2.sql; los anteriores de cargas y límites son independientes. No aplicarlos todavía.
- Auditoría v2 registra creación, edición (antes/después) y eliminación en la misma transacción que la operación, con actor verificado. Conserva auditoría antigua. Acceso a tabla restringido al servidor; falta política de retención y visualización administrativa.
- Consultas privadas paginadas por propietario/administrador. Proyección pública agregada candidata sin identificadores, coordenadas, RIT ni texto libre. No se sustituyen monitor, resumen ni histórico actuales: confirmar quién debe ver información de terceros y los campos que necesitan antes de cablear. El cliente de consultas privadas está preparado pero no conectado a las pantallas.
- Cola v2 etiqueta las operaciones nuevas con actor y UUID de operación. Reintentos del mismo payload reciben el mismo recibo; un duplicado ajeno o un payload diferente no se considera éxito. Los registros antiguos sin propietario y las cargas ausentes requieren conciliación; nunca se reasignan automáticamente. Las operaciones offline de otra cuenta no se muestran ni sincronizan al entrar con la cuenta actual. Falta reconciliación de operaciones cuyo primer envío online quedó ambiguo, UI de recuperación y prueba de IndexedDB/dispositivos. No activar VITE_TERRENO_SECURE_API antes de completar y probar todos los flujos.
- SQL probado en PGlite con datos ficticios, incluida auditoría transaccional y rollback, permisos, proyección de agregados y recibos. Falta prueba sobre réplica íntegra y concurrencia multi-conexión. Producción no modificada.


## Fase 4: integración sobre estructura real y corte reversible (local)
- tests/fixtures/esquema-publico.sql se reconstruyó desde el catálogo de producción: cinco tablas originales, 52 columnas y tipos exactos (incluidas longitudes e identidades), restricciones, índices, RLS, políticas, funciones y trigger de auditoría. No contiene filas, credenciales ni hashes de códigos reales. Roles, auth.role() y permisos de secuencias de servicio son aproximaciones del entorno local; no es una réplica de la plataforma Supabase.
- Se probaron juntos los cinco borradores SQL originales y el handler v2 usando PostgreSQL embebido (PGlite), sesiones ficticias, trigger original, cierre y outbox, correo simulado, reintentos offline, consultas por identidad y límites de acceso.
- corte_permisos_v2.sql y revertir_corte_permisos_v2.sql se probaron exclusivamente en local. Tras revocar permisos a anon/authenticated, la API candidata sigue operando; la reversión devuelve los permisos originales. No ejecutar en producción: faltan las integraciones de lectura, selector de usuarios, cierre/correo y transición de rutas antiguas. La reversión restituye también el riesgo anterior.
- request-daily-code-v2 y verify-daily-code-v2 son copias candidatas de las versiones desplegadas con limitador atómico incorporado, origen adicional configurable, respuestas 429 y Retry-After, sin dirección de correo personal de respaldo. Pruebas de los handlers en Node VM con DB y Resend simulados; falta probar en Deno/Supabase, políticas de expiración/consumo de códigos, límites globales y evitar bypass por endpoints antiguos.
- Las cuatro pruebas de navegador anteriores siguen pasando con el flag seguro desactivado y backend ficticio. No representan una prueba de UI completa con API v2 habilitada.
- Pendientes de corte: aprobación de alcance de las consultas públicas y privadas, conectar las vistas y selector a endpoints protegidos, integrar renderizado real del reporte y worker Resend, revisar sesiones y offline en dispositivos, medir índices en una réplica, respaldo restaurable verificado y prueba de despliegue completo. Nunca enviar pruebas al proyecto de producción.
