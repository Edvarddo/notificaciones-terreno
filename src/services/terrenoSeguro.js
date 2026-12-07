// Opt-in only after the backend is validated. Never fall back to public writes on error.
export const backendSeguro = import.meta.env?.VITE_TERRENO_SECURE_API === 'true'
export async function mutacionSegura(action,payload) {
  const token=localStorage.getItem('daily_access_token')
  if(!token)throw new Error('Sesión requerida')
  const url=import.meta.env.VITE_TERRENO_SECURE_URL
  if(!url)throw new Error('Backend seguro no configurado')
  const res=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({action,payload})})
  const data=await res.json().catch(()=>({}))
  if(!res.ok || data.ok!==true){const error=new Error(data.error||'No se pudo completar la operación');error.code=data.code;throw error}
  return data.data
}

export const consultasSeguras = backendSeguro && import.meta.env?.VITE_TERRENO_SECURE_READS === 'true'
