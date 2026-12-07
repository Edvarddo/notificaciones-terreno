import {backendSeguro} from './terrenoSeguro.js'
import { SOLO_LECTURA } from "../utils/soloLectura.js"
const BASE = import.meta.env.VITE_SUPABASE_URL || (backendSeguro?'':'https://xshskpzrkiieyfowalxz.supabase.co')
const VERIFY_URL = import.meta.env.VITE_VERIFY_DAILY_CODE_URL || `${BASE}/functions/v1/verify-daily-code${backendSeguro?'-v2':''}`
const VALIDATE_URL = import.meta.env.VITE_VALIDATE_ACCESS_SESSION_URL || `${BASE}/functions/v1/validate-access-session${backendSeguro?'-v2':''}`
const REQUEST_URL = import.meta.env.VITE_REQUEST_DAILY_CODE_URL || `${BASE}/functions/v1/request-daily-code${backendSeguro?'-v2':''}`
const TOKEN = 'daily_access_token', EXPIRES = 'daily_session_expires_at', USER = 'daily_access_user_id'
async function json(res) { try { return await res.json() } catch { return {} } }
function diagnosticarToken(token) {
  try {
    const [encoded, signature] = token.split('.')
    if (!encoded || !signature) return console.warn('[AUTH] Token con estructura incompleta')
    const base64 = encoded.replace(/-/g, '+').replace(/_/g, '/')
    const payload = JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')))
    const ahora = Math.floor(Date.now() / 1000)
    console.table({
      tipo: payload.typ,
      version: payload.v,
      emitido: Number.isFinite(payload.iat) ? new Date(payload.iat * 1000).toISOString() : 'inválido',
      expira: Number.isFinite(payload.exp) ? new Date(payload.exp * 1000).toISOString() : 'inválido',
      ahora: new Date().toISOString(),
      segundosRestantes: Number.isFinite(payload.exp) ? payload.exp - ahora : null,
      uuidValido: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(payload.user_id || '')),
      formatoFirmaValido: /^[a-f0-9]{64}$/.test(signature)
    })
    // El contenido del token solo se inspecciona para diagnóstico: no se considera validación de seguridad.
  } catch (error) { console.warn('[AUTH] No se pudieron interpretar los metadatos del token:', error?.message) }
}
export function clearAccessSession() { [TOKEN, EXPIRES, USER].forEach(k => localStorage.removeItem(k)) }
export async function verifyDailyCode(code, userId) {
  try {
    const res = await fetch(VERIFY_URL, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({code,user_id:userId}) })
    const body = await json(res)
    if (!res.ok || body?.ok !== true) return {ok:false,error:body.error || `HTTP ${res.status}`}
    if (typeof body.access_token !== 'string' || body.access_token.split('.').length !== 2 || !body.user_id || !body.session_expires_at || Date.parse(body.session_expires_at) <= Date.now()) return {ok:false,error:'El servidor no entregó una sesión válida'}
    if(!backendSeguro)diagnosticarToken(body.access_token)
    const verified = await validateAccessSession(body.access_token)
    if (!verified.ok || verified.user_id !== body.user_id) return {ok:false,error:`El código fue aceptado, pero la sesión no pudo validarse: ${verified.error || 'identidad no coincidente'}`}
    clearAccessSession()
    localStorage.setItem(TOKEN, body.access_token)
    localStorage.setItem(EXPIRES, verified.session_expires_at)
    localStorage.setItem(USER, verified.user_id)
    return {...body,session_expires_at:verified.session_expires_at,user_id:verified.user_id}
  } catch (e) { return {ok:false,error:e?.message || 'Error de red'} }
}
export async function validateAccessSession(overrideToken) {
  const token = overrideToken || localStorage.getItem(TOKEN)
  if (!token) return {ok:false,error:'Sesión requerida',status:401}
  try {
    const res = await fetch(VALIDATE_URL,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`}})
    const body = await json(res)
    if (!res.ok || body?.ok !== true) {
      if (!overrideToken && localStorage.getItem(TOKEN)===token && [401,403].includes(res.status)) clearAccessSession()
      return {ok:false,error:body.error || `HTTP ${res.status}`,status:res.status}
    }
    if (typeof body.user_id !== 'string' || !Number.isFinite(Date.parse(body.session_expires_at)) || Date.parse(body.session_expires_at) <= Date.now()) return {ok:false,error:'Respuesta de sesión incompleta'}
    if (!overrideToken && localStorage.getItem(TOKEN)===token) {
      localStorage.setItem(EXPIRES,body.session_expires_at)
      localStorage.setItem(USER,body.user_id)
    }
    return {...body,source:'server'}
  } catch (e) { return {ok:false,error:e?.message || 'Error de red'} }
}
export async function requestDailyCode(userId) {
  if (SOLO_LECTURA) return { ok: false, error: "Usa el código diario existente. Este entorno no genera nuevos códigos." }
  try {const res=await fetch(REQUEST_URL,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({userId})});const body=await json(res);return res.ok?body:{ok:false,error:body.error || `HTTP ${res.status}`}}
  catch(e){return {ok:false,error:e?.message || 'Error de red'}}
}
export async function revokeAccessSession(token){
 if(!backendSeguro||!token)return {ok:true}
 try{
  const res=await fetch(VALIDATE_URL,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({action:'logout'})})
  const body=await json(res);return {ok:res.ok&&body.ok===true}
 }catch{return {ok:false}}
}
