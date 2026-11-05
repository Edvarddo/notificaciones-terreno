const URL = import.meta.env.VITE_ADMIN_USERS_URL || `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/admin-users`
export async function consultarAdministracion(action = 'me', data = {}) {
  const token = localStorage.getItem('daily_access_token')
  if (!token) return { ok: false, error: 'La sesión no contiene un token verificable.' }
  try {
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
    if (import.meta.env.VITE_SUPABASE_KEY) headers.apikey = import.meta.env.VITE_SUPABASE_KEY
    const response = await fetch(URL, { method: 'POST', headers, body: JSON.stringify({ ...data, action }) })
    const result = await response.json().catch(() => ({}))
    return response.ok ? result : { ok: false, error: result.error || `HTTP ${response.status}` }
  } catch (e) { return { ok: false, error: e?.message || 'Error de conexión' } }
}