# Notificaciones Terreno

Aplicación React/Vite para registrar notificaciones individuales y por lotes, consultar históricos y mapas, monitorear cargas y exportar resúmenes mensuales. Utiliza Supabase como backend.

## Desarrollo

Requisitos: Node.js 22.18 o superior compatible con Vite y npm.

- `npm ci`: instala dependencias del lockfile.
- `npm run dev`: inicia el servidor de desarrollo HTTPS.
- `npm run build`: compila la aplicación.
- `npm run lint`: analiza código. La rama original tiene incidencias preexistentes.

Configura `VITE_SUPABASE_URL` y `VITE_SUPABASE_KEY` en un archivo `.env.local` con credenciales públicas del entorno de desarrollo, nunca con claves privilegiadas. No uses producción para ejecutar pruebas.

## Pruebas

- `npm test`: pruebas unitarias y de regresión con Node.js.
- `npx playwright install chromium`: instala el navegador de pruebas.
- `npm run test:browser`: compila y verifica las vistas con datos ficticios y solicitudes interceptadas. No requiere credenciales de Supabase ni llama a producción.
- `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/ruta/al/chrome npm run test:browser`: usa Chrome instalado localmente.
- `NOTIFS_TEST_URL=http://127.0.0.1:4179 npm run test:browser`: compara con una compilación de referencia configurada con `VITE_SUPABASE_URL=https://notificaciones-test.invalid` y `VITE_SUPABASE_KEY=test-key-not-for-production`.

La automatización de GitHub Actions solo ejecuta pruebas y compilación; no despliega.

Consulta [la auditoría de optimización](docs/optimizacion.md) para el alcance y las validaciones pendientes.
