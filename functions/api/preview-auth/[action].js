const permitidos = new Set(['verify-daily-code', 'validate-access-session', 'admin-users', 'request-daily-code'])
const upstream = 'https://xshskpzrkiieyfowalxz.supabase.co'
const json = (data, status = 400) => Response.json(data, {status, headers: {'Cache-Control': 'no-store'}})

export async function onRequest(context) {
  const {request, params, env} = context
  if(env.VITE_TERRENO_SECURE_API==='true')return json({ok:false,error:'Ruta legada no disponible en candidato v2'},404)
  const action = params.action
  if ((env.PREVIEW_AUTH_PROXY !== 'true' && env.VITE_PREVIEW_READ_ONLY !== 'true') || !permitidos.has(action)) return json({ok:false,error:'No disponible'},404)
  if (request.method === 'OPTIONS') {
    try {
      const r = await fetch(upstream+'/functions/v1/'+action, {method:'OPTIONS', redirect:'manual'});
      return json({ok:r.ok,upstreamStatus:r.status},r.ok?200:502)
    } catch (error) {
      console.error('Preview auth connectivity:',action,error?.name,error?.message)
      return json({ok:false,error:'Conexión upstream fallida',detail:String(error?.message || error).slice(0,180)},502)
    }
  }
  if (request.method !== 'POST') return json({ok:false,error:'Método no permitido'},405)
  if (request.headers.get('Origin') !== new URL(request.url).origin) return json({ok:false,error:'Origen no permitido'},403)
  let body
  try {
    const raw = await request.text()
    if (raw.length > 4096) return json({ok:false,error:'Solicitud demasiado grande'},413)
    body = JSON.parse(raw || '{}')
  } catch { return json({ok:false,error:'Solicitud inválida'}) }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ok:false,error:'Solicitud inválida'})
  const auth = request.headers.get('Authorization')
  if (action === 'verify-daily-code') {
    if (typeof body.code !== 'string' || !/^\d{6}$/.test(body.code) || typeof body.user_id !== 'string' || body.user_id.length > 128) return json({ok:false,error:'Código o usuario inválido'})
    body = {code:body.code,user_id:body.user_id}
  } else if (action === 'request-daily-code') {
    if (env.VITE_PREVIEW_READ_ONLY === 'true') return json({ok:false,error:'Solo consulta'},403)
    if (typeof body.userId !== 'string' || !body.userId.trim() || body.userId.length > 128) return json({ok:false,error:'Usuario inválido'})
    body = {userId:body.userId}
  } else {
    if (!auth?.startsWith('Bearer ')) return json({ok:false,error:'Sesión requerida'},401)
    if (action === 'admin-users') {
      if (env.VITE_PREVIEW_READ_ONLY === 'true' && !['me','list'].includes(body.action)) return json({ok:false,error:'Solo consulta'},403)
      if (!['me','list','create','set_active','set_role'].includes(body.action)) return json({ok:false,error:'Acción no disponible'},400)
      if (env.VITE_PREVIEW_READ_ONLY === 'true') body = {action:body.action}
    } else body = {}
  }
  const headers = new Headers({'Content-Type':'application/json'})
  if (auth && ['validate-access-session','admin-users'].includes(action)) headers.set('Authorization',auth)
  if (action === 'admin-users' && env.VITE_SUPABASE_KEY) headers.set('apikey',env.VITE_SUPABASE_KEY)
  try {
    const response = await fetch(upstream+'/functions/v1/'+action,{method:'POST',headers,body:JSON.stringify(body),redirect:'manual'})
    if (response.status >= 300 && response.status < 400) return json({ok:false,error:'Redirección inesperada del servicio de acceso'},502)
    return new Response(response.status===204?null:await response.text(),{status:response.status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}})
  } catch (error) { console.error('Preview auth upstream:',action,error?.name,error?.message); return json({ok:false,error:'No se pudo consultar el acceso'},502) }
}
