import {backendSeguro} from './terrenoSeguro.js'
import { SOLO_LECTURA, MENSAJE_SOLO_LECTURA } from "../utils/soloLectura.js"
const URL = import.meta.env.VITE_ADMIN_USERS_URL || `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/admin-users${backendSeguro?'-v2':''}`
export async function consultarAdministracion(action = 'me', data = {}) {
  if (SOLO_LECTURA && !['me', 'list','diagnostico','auditoria'].includes(action)) return { ok: false, error: MENSAJE_SOLO_LECTURA }
  const token = localStorage.getItem('daily_access_token')
  if (!token) return { ok: false, error: 'La sesión no contiene un token verificable.' }
  try {
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
    if (import.meta.env.VITE_SUPABASE_KEY) headers.apikey = import.meta.env.VITE_SUPABASE_KEY
    const response = await fetch(URL, { method: 'POST', headers, body: JSON.stringify({ ...data, action }) })
    const result = await response.json().catch(() => ({}))
    return response.ok ? result : { ok: false, error: result.error || `HTTP ${response.status}`, requestId:response.headers.get('X-Request-Id') }
  } catch (e) { return { ok: false, error: e?.message || 'Error de conexión' } }
}