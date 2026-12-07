import { defineConfig, loadEnv } from 'vite'
import {validarConfigCandidata} from './scripts/validar-config-candidata.js'
import react from '@vitejs/plugin-react'
import basicSsl from '@vitejs/plugin-basic-ssl'

export default defineConfig(({mode}) => {
  validarConfigCandidata({...loadEnv(mode,process.cwd(),''),...process.env})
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