import { backendSeguro, mutacionSegura } from './terrenoSeguro.js'
import { SOLO_LECTURA, MENSAJE_SOLO_LECTURA } from "../utils/soloLectura.js"
const FINALIZAR_CARGA_URL =
  import.meta.env.VITE_FINALIZAR_CARGA_URL ||
  'https://xshskpzrkiieyfowalxz.supabase.co/functions/v1/finalizar-carga'

async function readJsonSafe(res) {
  try {
    return await res.json()
  } catch {
    return {}
  }
}

export async function enviarReporteFinalizacionCarga(fecha, cargaId) {
  if (SOLO_LECTURA) return { ok: false, error: MENSAJE_SOLO_LECTURA }
  try {
    if(backendSeguro){
      const r=await mutacionSegura('cerrar_carga',{fecha,carga_id:cargaId})
      if(!r?.carga_id||!['pendiente','enviando','enviado','revision'].includes(r.estado))return {ok:false,error:'No se confirmó el cierre'}
      return {ok:true,reporteEstado:r.estado}
    }
    const res = await fetch(FINALIZAR_CARGA_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      credentials: 'include',
      body: JSON.stringify({ fecha, carga_id: cargaId }),
    })

    const json = await readJsonSafe(res)
    if (!res.ok) {
      return { ok: false, error: json?.error || `HTTP ${res.status}` }
    }

    return json
  } catch (err) {
    return { ok: false, error: err?.message || 'Error de red' }
  }
}