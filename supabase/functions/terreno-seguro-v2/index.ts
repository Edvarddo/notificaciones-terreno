import { createClient } from 'npm:@supabase/supabase-js@2'
import { createHandler } from './handler.js'

const url = Deno.env.get('SUPABASE_URL')!
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
const origins = (Deno.env.get('TERRENO_V2_ALLOWED_ORIGINS') || '').split(',').map(x => x.trim()).filter(Boolean)

Deno.serve(createHandler({
  origins,
  verifySession: async (bearer: string) => {
    const res = await fetch(url + '/functions/v1/validate-access-session', {
      method: 'POST', headers: { Authorization: bearer, 'Content-Type': 'application/json' }, body: '{}',
    })
    if (res.status >= 500) throw new Error('Validator unavailable')
    if (!res.ok) return { ok: false }
    return await res.json()
  },
  execute: (actor: string, action: string, payload: unknown) =>
    db.rpc(['crear_carga','cerrar_carga'].includes(action) ? 'terreno_carga_v2' : ['consultar_registros','consultar_cargas'].includes(action) ? 'terreno_consulta_v2' : action==='replay_offline' ? 'terreno_replay_v2' : 'terreno_mutacion_v2', { p_actor: actor, p_action: action, p_payload: payload }),
}))
