import base from './playwright.config.js'
import {defineConfig} from '@playwright/test'
export default defineConfig({
 ...base,
 testIgnore:[],
 testMatch:'**/seguro.spec.js',
 use:{...base.use,baseURL:'http://127.0.0.1:4179'},
 webServer:{...base.webServer,
  command:'npm run build && npm run preview -- --config tests/preview.config.js --host 127.0.0.1 --port 4179 --strictPort',
  url:'http://127.0.0.1:4179',
  env:{...base.webServer.env,VITE_TERRENO_SECURE_API:'true',VITE_TERRENO_SECURE_URL:'https://notificaciones-test.invalid/functions/v1/terreno-seguro-v2',VITE_ACCESS_USERS_URL:'https://notificaciones-test.invalid/functions/v1/get-access-users-v2',VITE_REQUEST_DAILY_CODE_URL:'https://notificaciones-test.invalid/functions/v1/request-daily-code-v2',VITE_VERIFY_DAILY_CODE_URL:'https://notificaciones-test.invalid/functions/v1/verify-daily-code-v2'}
 }
})
