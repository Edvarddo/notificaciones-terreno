# Optimización conservadora

Base: `2825c812b6666b4757a860ca284f4aeb545393a4` (`main`). Rama: `optimizacion-conservadora`.

## Cambios

- Elimina archivo OCR no referenciado, lectores obsoletos, respaldo, cinco dependencias directas sin referencias y código GPS muerto. Mantiene HTML5 QR y el polígono original.
- Separa carga de vistas y librería QR. Conserva estilos compartidos para acceso y rutas públicas.
- Calcula estadísticas a partir de los mismos registros recuperados, sin segunda lectura redundante.
- Histórico y resumen comparten paginación con detección de errores, duplicados y cambios de total; evita resultados parciales silenciosos. La paginación por desplazamiento no representa una instantánea transaccional.
- Conserva escrituras individuales y validaciones en edición masiva, con una única recarga final si hubo éxitos.
- Evita solapamiento de consultas de monitoreo y sincronización offline dentro de la instancia. No elimina lotes offline completos ante un conflicto ambiguo; quedan pendientes de revisión.
- Conserva texto y orden de casos A1, eliminando tres claves duplicadas idénticas; reduce espacios repetidos en App y logs de producción GPS.
- Corrige lockfile para instalación reproducible; añade pruebas Node y Playwright, y CI de verificación sin despliegue.

## Resultados de referencia

- 17 pruebas unitarias aprobadas (incluye 100 conjuntos estadísticos, casos GPS y paginación de 1500 filas).
- 4 pruebas Playwright aprobadas en la rama y las mismas 4 en la compilación original: pantalla de acceso y selector de usuario, resumen, monitoreo público, descargas Excel/PDF. Backend simulado, no producción.
- Compilación exitosa en ambas. Archivo JS de entrada original: 1093,57 kB; optimizado: aproximadamente 186 kB. Los módulos diferidos conservan su propio tamaño; esto no equivale a una reducción del total descargado durante toda la sesión.
- El lint preexistente no está completamente resuelto; no debe interpretarse como una validación de todos los flujos.

## Pendiente antes de integrar

- Regresión en navegador con sesión válida, cámara física iOS/Android, GPS real, registro individual y lote, reconciliación offline, cierre y correo, edición y eliminación auditada. Validar con entorno de pruebas y datos ficticios, nunca con datos reales.
- Verificar políticas RLS y permisos vigentes en un entorno autorizado. No se modifican base ni funciones Edge.
- Evaluar Realtime con reconexión; se mantiene polling original de 10 segundos.
- Evaluar actualización masiva SQL/RPC solo tras verificar validaciones y permisos; por ahora se reducen recargas sin alterar escrituras.
- Refactor estructural mayor de App/hooks/CSS y cambios de ciclo de vida GPS/Service Worker: requieren pruebas visuales, de dispositivos y de recuperación. No implementados en esta etapa.
- Medir tiempo de carga real, memoria y batería antes de afirmar mejoras de esos indicadores.

No desplegar ni fusionar a main hasta validar pendientes.
