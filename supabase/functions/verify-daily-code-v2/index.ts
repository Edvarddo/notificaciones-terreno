import {verificarIngreso} from '../_shared/ingreso-otp-v2.js'
import { observarV2 } from '../_shared/observabilidad-v2.js'
import { hashCodigoV2, codigoAleatorioV2, leerSolicitudOTP } from '../_shared/otp-v2.js'
import { crearTokenV2, hashTokenV2 } from '../_shared/sesion-v2.js'
import { createAccessGuard } from '../_shared/limitar-acceso-v2.js'
import { createClient } from 'npm:@supabase/supabase-js@2.104.0'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const SIGNING_SECRET = Deno.env.get('DAILY_CODE_SIGNING_SECRET')!
const requestedHours = Number(Deno.env.get('ACCESS_SESSION_HOURS') ?? '4')
const ACCESS_SESSION_HOURS = Number.isFinite(requestedHours) && requestedHours>0 ? Math.min(requestedHours,4) : 4

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY)
const accessGuard = createAccessGuard({
  consume: (usuario: string, operacion: string, bucket: string|null) => supabase.rpc('terreno_limitar_acceso_v2', {
    p_usuario: usuario, p_operacion: operacion, ...(bucket?{p_ip_hash:bucket}:{}),
  }),
})
async function limitResponse(userId: string, operation: string, headers: Record<string,string>, bucket:string|null) {
  const result = await accessGuard(userId, operation,bucket)
  if (result.allowed) return null
  return new Response(JSON.stringify({ok:false,error:result.status===429?'Demasiados intentos. Vuelve a intentarlo más tarde.':result.status===400?'Solicitud inválida':'Servicio de acceso no disponible'}),{
    status:result.status,headers:{...headers,'Content-Type':'application/json','Cache-Control':'no-store',...(result.retryAfter?{'Retry-After':String(result.retryAfter)}:{})}
  })
}


function isAllowedOrigin(origin: string) {
 return (Deno.env.get('TERRENO_V2_ALLOWED_ORIGINS')||'').split(',').map(v=>v.trim()).filter(Boolean).includes(origin)
}

function buildCorsHeaders(req: Request) {
  const requestOrigin = req.headers.get('origin') ?? ''

  return {
    'Access-Control-Allow-Origin': isAllowedOrigin(requestOrigin)
      ? requestOrigin
      : 'null',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers':
      'Content-Type, Authorization, apikey, x-client-info',
    'Cache-Control': 'no-store',
    'Vary': 'Origin',
  }
}


Deno.serve(observarV2('verify-daily-code-v2',async (req: Request) => {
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

    const parsed=await leerSolicitudOTP(req)
    if(parsed.status!==200)return new Response(JSON.stringify({ok:false,error:'Solicitud inválida'}),{status:parsed.status,headers:{...corsHeaders,'Content-Type':'application/json'}})
    const body=parsed.body
    const ingreso=await verificarIngreso(req,{required:Deno.env.get('TERRENO_TRUSTED_INGRESS')==='true',secret:Deno.env.get('TERRENO_INGRESS_SECRET'),slug:'verify-daily-code-v2',body})
    if(!ingreso.ok)return new Response(JSON.stringify({ok:false,error:'Ingreso no autorizado'}),{status:ingreso.status,headers:{...corsHeaders,'Content-Type':'application/json'}})

    if(Object.keys(body).some(k=>!['code','user_id'].includes(k))||typeof body.code!=='string'||typeof body.user_id!=='string')return new Response(JSON.stringify({ok:false,error:'Solicitud inválida'}),{status:400,headers:{...corsHeaders,'Content-Type':'application/json'}})
    const {code,user_id}=body

    const cleanCode = String(code ?? '').trim()
    const userId = String(user_id ?? '').trim().toLowerCase()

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

    const limited=await limitResponse(userId,'verificar',corsHeaders,ingreso.bucket)
    if(limited) return limited

    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Santiago',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date())

    const candidateHash = await hashCodigoV2(SIGNING_SECRET,userId,today,cleanCode)

    const { data, error } = await supabase
      .from('daily_access_codes')
      .select('code_hash, expires_at, user_id')
      .eq('code_date', today)
      .eq('user_id', userId)
      .eq('code_hash',candidateHash)
      .order('expires_at', { ascending: false })

    if(error)return new Response(JSON.stringify({ok:false,error:'Servicio de acceso no disponible'}),{status:503,headers:{...corsHeaders,'Content-Type':'application/json'}})
    if (!data?.length) {
      return new Response(
        JSON.stringify({
          ok: false,
          error: 'Código incorrecto o expirado',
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
          error: 'Código incorrecto o expirado',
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

    const accessToken=crearTokenV2()
    const tokenHash=await hashTokenV2(accessToken)
    const {data:issued,error:issueError}=await supabase.rpc('terreno_crear_sesion_v2',{p_usuario:matchedCode.user_id,p_hash:tokenHash,p_expira:sessionExpiresAt})
    if(issueError||issued!==true)return new Response(JSON.stringify({ok:false,error:'No se pudo crear la sesión'}),{status:503,headers:{...corsHeaders,'Content-Type':'application/json','Cache-Control':'no-store'}})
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
}))
