import { defineConfig, loadEnv } from 'vite'
import {validarConfigCandidata} from './scripts/validar-config-candidata.js'
import react from '@vitejs/plugin-react'
import basicSsl from '@vitejs/plugin-basic-ssl'

export default defineConfig(({mode,command}) => {
  const env={...loadEnv(mode,process.cwd(),''),...process.env}
  const legacyQA=env.TERRENO_LOCAL_LEGACY_QA==='true'&&!env.CF_PAGES&&!env.CF_PAGES_BRANCH&&env.VITE_SUPABASE_URL==='https://notificaciones-test.invalid'&&env.VITE_SUPABASE_KEY==='test-key-not-for-production'
  if(command==='build'&&env.VITE_TERRENO_SECURE_API!=='true'&&!legacyQA)throw Error('Release: compilación requiere backend v2')
  validarConfigCandidata(env)
  return {
  plugins: [react(), basicSsl()],
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    https: true,
  },
  }
})