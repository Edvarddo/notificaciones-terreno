import { createAccessGuard } from '../_shared/limitar-acceso-v2.js'
import { createClient } from 'npm:@supabase/supabase-js@2.104.0'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const SIGNING_SECRET = Deno.env.get('DAILY_CODE_SIGNING_SECRET')!
const ACCESS_SESSION_HOURS = Number(Deno.env.get('ACCESS_SESSION_HOURS') ?? '4')

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY)
const accessGuard = createAccessGuard({
  consume: (usuario: string, operacion: string) => supabase.rpc('terreno_limitar_acceso_v2', {
    p_usuario: usuario, p_operacion: operacion,
  }),
})
const additionalOrigins = (Deno.env.get('TERRENO_V2_ALLOWED_ORIGINS') || '').split(',').map(v=>v.trim()).filter(Boolean)
async function limitResponse(userId: string, operation: string, headers: Record<string,string>) {
  const result = await accessGuard(userId, operation)
  if (result.allowed) return null
  return new Response(JSON.stringify({ok:false,error:result.status===429?'Demasiados intentos. Vuelve a intentarlo más tarde.':result.status===400?'Solicitud inválida':'Servicio de acceso no disponible'}),{
    status:result.status,headers:{...headers,'Content-Type':'application/json','Cache-Control':'no-store',...(result.retryAfter?{'Retry-After':String(result.retryAfter)}:{})}
  })
}


function isAllowedOrigin(origin: string) {
  if (additionalOrigins.includes(origin)) return true
  return (
    origin === 'http://localhost:5173' ||
    origin === 'http://localhost:5174' ||
    origin === 'https://localhost:5173' ||
    origin === 'https://notis-dev.vercel.app' ||
    origin === 'https://localhost:5174' ||
    origin === 'http://127.0.0.1:5173' ||
    origin === 'http://127.0.0.1:5174' ||
    origin === 'https://notificaciones-terreno.vercel.app' ||
    /^https?:\/\/192\.168\.1\.([0-9]|[1-9][0-9]|1[0-9]{2}|2[0-4][0-9]|25[0-5]):5173$/.test(origin) ||
    /^https?:\/\/192\.168\.1\.([0-9]|[1-9][0-9]|1[0-9]{2}|2[0-4][0-9]|25[0-5]):5174$/.test(origin)
  )
}

function buildCorsHeaders(req: Request) {
  const requestOrigin = req.headers.get('origin') ?? ''

  return {
    'Access-Control-Allow-Origin': isAllowedOrigin(requestOrigin)
      ? requestOrigin
      : 'https://notificaciones-terreno.vercel.app',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers':
      'Content-Type, Authorization, apikey, x-client-info',
    'Access-Control-Allow-Credentials': 'true',
  }
}

async function sha256(text: string) {
  const data = new TextEncoder().encode(text)
  const hash = await crypto.subtle.digest('SHA-256', data)

  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

function toBase64Url(input: string) {
  return btoa(input)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '')
}

function createAccessToken(expiresAtIso: string, userId: string) {
  const payload = {
    typ: 'daily-access',
    exp: Math.floor(new Date(expiresAtIso).getTime() / 1000),
    iat: Math.floor(Date.now() / 1000),
    user_id: userId,
    v: 1,
  }

  const payloadEncoded = toBase64Url(JSON.stringify(payload))

  return sha256(`${payloadEncoded}:${SIGNING_SECRET}`).then((signature) => {
    return `${payloadEncoded}.${signature}`
  })
}

Deno.serve(async (req: Request) => {
  const corsHeaders = buildCorsHeaders(req)
  const origin=req.headers.get('origin')
  if(origin && !isAllowedOrigin(origin)) return new Response(JSON.stringify({ok:false,error:'Origen no permitido'}),{status:403,headers:{...corsHeaders,'Content-Type':'application/json','Cache-Control':'no-store'}})


  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: corsHeaders,
    })
  }

  try {
    if (req.method !== 'POST') {
      return new Response(
        JSON.stringify({
          ok: false,
          error: 'Method not allowed',
        }),
        {
          status: 405,
          headers: {
            'Content-Type': 'application/json',
            ...corsHeaders,
          },
        },
      )
    }

    const { code, user_id } = await req.json()

    const cleanCode = String(code ?? '').trim()
    const userId = String(user_id ?? '').trim()

    if (!userId) {
      return new Response(
        JSON.stringify({
          ok: false,
          error: 'Usuario requerido',
        }),
        {
          status: 400,
          headers: {
            'Content-Type': 'application/json',
            ...corsHeaders,
          },
        },
      )
    }

    if (!/^[0-9]{6}$/.test(cleanCode)) {
      return new Response(
        JSON.stringify({
          ok: false,
          error: 'Codigo invalido',
        }),
        {
          status: 400,
          headers: {
            'Content-Type': 'application/json',
            ...corsHeaders,
          },
        },
      )
    }

    const limited=await limitResponse(userId,'verificar',corsHeaders)
    if(limited) return limited

    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Santiago',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date())

    const candidateHash = await sha256(
      `${today}:${cleanCode}:${SIGNING_SECRET}`,
    )

    const { data, error } = await supabase
      .from('daily_access_codes')
      .select('code_hash, expires_at, user_id')
      .eq('code_date', today)
      .eq('user_id', userId)
      .order('expires_at', { ascending: false })

    if (error || !data?.length) {
      return new Response(
        JSON.stringify({
          ok: false,
          error: 'Codigo no disponible para este usuario',
        }),
        {
          status: 401,
          headers: {
            'Content-Type': 'application/json',
            ...corsHeaders,
          },
        },
      )
    }

    const now = Date.now()

    const matchedCode = data.find(
      (row) =>
        row.code_hash === candidateHash &&
        new Date(row.expires_at).getTime() >= now,
    )

    if (!matchedCode) {
      return new Response(
        JSON.stringify({
          ok: false,
          error: 'Codigo incorrecto o expirado para este usuario',
        }),
        {
          status: 401,
          headers: {
            'Content-Type': 'application/json',
            ...corsHeaders,
          },
        },
      )
    }

    const sessionExpiresAt = new Date(
      Date.now() + ACCESS_SESSION_HOURS * 60 * 60 * 1000,
    ).toISOString()

    const accessToken = await createAccessToken(sessionExpiresAt, matchedCode.user_id)
    const cookieMaxAge = ACCESS_SESSION_HOURS * 60 * 60

    const setCookieHeader =
      `daily_access_session=${accessToken}; HttpOnly; Secure; SameSite=Lax; Max-Age=${cookieMaxAge}; Path=/`

    return new Response(
      JSON.stringify({
        ok: true,
        user_id: matchedCode.user_id,
        session_expires_at: sessionExpiresAt,
        access_token: accessToken,
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Set-Cookie': setCookieHeader,
          ...corsHeaders,
        },
      },
    )
  } catch (err) {
    console.error('verify-daily-code error:', err)

    return new Response(
      JSON.stringify({
        ok: false,
        error: 'Error interno',
      }),
      {
        status: 500,
        headers: {
          'Content-Type': 'application/json',
          ...corsHeaders,
        },
      },
    )
  }
})