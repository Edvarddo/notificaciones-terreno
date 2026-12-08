import {SOLO_LECTURA,MENSAJE_SOLO_LECTURA} from '../utils/soloLectura.js'
// Opt-in only after the backend is validated. Never fall back to public writes on error.
export const backendSeguro = import.meta.env?.VITE_TERRENO_SECURE_API === 'true'
export async function mutacionSegura(action,payload) {
  if(SOLO_LECTURA&&!['consultar_registros','consultar_cargas','consultar_carga_id','existe_notificacion','listar_reportes','obtener_manual'].includes(action))throw new Error(MENSAJE_SOLO_LECTURA)
  const token=localStorage.getItem('daily_access_token')
  if(!token)throw new Error('Sesión requerida')
  const url=import.meta.env.VITE_TERRENO_SECURE_URL
  if(!url)throw new Error('Backend seguro no configurado')
  const res=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({action,payload})})
  const data=await res.json().catch(()=>({}))
  if(!res.ok || data.ok!==true){if(res.status===401&&localStorage.getItem('daily_access_token')===token)window.dispatchEvent(new Event('terreno-sesion-invalida'));const error=new Error(data.error||'No se pudo completar la operación');error.code=data.code;error.requestId=res.headers.get("X-Request-Id");throw error}
  return data.data
}

export const consultasSeguras = backendSeguro
