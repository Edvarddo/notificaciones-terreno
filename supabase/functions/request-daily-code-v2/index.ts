import {verificarIngreso} from '../_shared/ingreso-otp-v2.js'
import { observarV2 } from '../_shared/observabilidad-v2.js'
import { hashCodigoV2, codigoAleatorioV2, leerSolicitudOTP } from '../_shared/otp-v2.js'
import { createAccessGuard } from '../_shared/limitar-acceso-v2.js'
import { createClient } from 'npm:@supabase/supabase-js@2.104.0'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const SIGNING_SECRET = Deno.env.get('DAILY_CODE_SIGNING_SECRET')!
const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY')!

const ACCESS_CODE_FROM_EMAIL =
  Deno.env.get('ACCESS_CODE_FROM_EMAIL') || ''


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
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, apikey, x-client-info',
    'Cache-Control': 'no-store',
    'Vary': 'Origin',
  }
}

function getChileDayBounds() {
  const now = new Date()

  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santiago',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)

  const expiresAt = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString()

  return {
    today,
    expiresAt,
  }
}

function parseRecipientEmails(raw: string): string[] {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

  return raw
    .split(/[\n,;]+/)
    .map((v) => v.trim())
    .filter(Boolean)
    .filter((v) => emailRegex.test(v))
}

function formatChileDate(isoDate: string) {
  return new Intl.DateTimeFormat('es-CL', {
    timeZone: 'America/Santiago',
    dateStyle: 'full',
    timeStyle: 'short',
  }).format(new Date(isoDate))
}

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;')
}

async function sendEmail(
  email: string,
  code: string,
  expiresAt: string,
  today: string,
) {
  const recipients = parseRecipientEmails(email)

  if (recipients.length === 0) {
    throw new Error('No hay destinatarios validos')
  }

  const safeCode = escapeHtml(code)
  const expiresAtHuman = formatChileDate(expiresAt)

  if(!RESEND_API_KEY||!ACCESS_CODE_FROM_EMAIL)throw new Error('mail_config_missing')
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    signal: AbortSignal.timeout(15000),
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: ACCESS_CODE_FROM_EMAIL,
      to: recipients,
      subject: `Codigo de acceso - ${today}`,
      text: [
        'Codigo de acceso',
        '',
        `Codigo: ${code}`,
        `Valido hasta: ${expiresAtHuman}`,
        '',
        'Copia este codigo e ingresalo en la app de terreno.',
      ].join('\n'),
      html: `
<div style="margin:0; padding:0; background:#1f1f1f; font-family:Arial,sans-serif; color:#ffffff;">
  <table
    role="presentation"
    width="100%"
    cellspacing="0"
    cellpadding="0"
    style="width:100%; background:#1f1f1f; padding:24px 12px;"
  >
    <tr>
      <td align="center">

        <table
          role="presentation"
          align="center"
          width="100%"
          cellspacing="0"
          cellpadding="0"
          style="
            width:100%;
            max-width:600px;
            margin:0 auto;
            background:#181818;
            border-radius:18px;
            overflow:hidden;
          "
        >

          <tr>
            <td align="center" style="padding:38px 24px 16px;">
              <h1
                style="
                  margin:0;
                  font-size:34px;
                  line-height:1.2;
                  font-weight:900;
                  color:#f8fafc;
                  letter-spacing:0.06em;
                  text-transform:uppercase;
                "
              >
                Codigo de acceso
              </h1>

              <p
                style="
                  margin:14px 0 0;
                  font-size:15px;
                  color:#cbd5e1;
                "
              >
                Ingresa este codigo en la aplicacion de terreno
              </p>
            </td>
          </tr>

          <tr>
            <td align="center" style="padding:24px;">
              <table
                role="presentation"
                align="center"
                width="100%"
                cellspacing="0"
                cellpadding="0"
                style="
                  width:100%;
                  max-width:420px;
                  margin:0 auto;
                  background:#0f172a;
                  border:2px solid #38bdf8;
                  border-radius:16px;
                "
              >
                <tr>
                  <td align="center" style="padding:28px 16px;">
                    <span
                      style="
                        display:block;
                        font-size:46px;
                        line-height:1;
                        font-weight:900;
                        letter-spacing:0.18em;
                        color:#ffffff;
                      "
                    >
                      ${safeCode}
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <tr>
            <td align="center" style="padding:8px 24px 30px;">
              <p
                style="
                  margin:0;
                  font-size:12px;
                  color:#94a3b8;
                  text-transform:uppercase;
                  letter-spacing:0.08em;
                "
              >
                Valido hasta
              </p>

              <p
                style="
                  margin:8px 0 0;
                  font-size:17px;
                  line-height:1.4;
                  font-weight:800;
                  color:#f8fafc;
                "
              >
                ${expiresAtHuman}
              </p>
            </td>
          </tr>

          <tr>
            <td
              align="center"
              style="
                padding:16px 24px;
                background:#2b2b2b;
                border-top:1px solid #475569;
              "
            >
              <p
                style="
                  margin:0;
                  font-size:12px;
                  color:#cbd5e1;
                "
              >
                Este correo fue generado automaticamente.
                No compartas este codigo con terceros.
              </p>
            </td>
          </tr>

        </table>

      </td>
    </tr>
  </table>
</div>
`,
    }),
  })

  if (!res.ok) {
    const result=await res.json().catch(()=>null)
    const msg=typeof result?.message==='string'?result.message.toLowerCase():''
    const category=msg.includes('testing emails')||msg.includes('test email')?'test_recipient_restricted':msg.includes('domain')&&msg.includes('verif')?'domain_unverified':res.status===401?'api_key_invalid':res.status===403?'provider_forbidden':res.status===429?'provider_limit':res.status>=500?'provider_unavailable':'provider_rejected'
    console.warn(JSON.stringify({event:'terreno.otp.mail_failure.v2',status:res.status,category}))
    throw new Error('mail_provider_rejected')
  }
}

Deno.serve(observarV2('request-daily-code-v2',async (req: Request) => {
  const corsHeaders = buildCorsHeaders(req)
  const origin=req.headers.get('origin')
  if(origin && !isAllowedOrigin(origin)) return new Response(JSON.stringify({ok:false,error:'Origen no permitido'}),{status:403,headers:{...corsHeaders,'Content-Type':'application/json','Cache-Control':'no-store'}})


  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: corsHeaders,
    })
  }

  let phase='request'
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
    const ingreso=await verificarIngreso(req,{required:Deno.env.get('TERRENO_TRUSTED_INGRESS')==='true',secret:Deno.env.get('TERRENO_INGRESS_SECRET'),slug:'request-daily-code-v2',body})
    if(!ingreso.ok)return new Response(JSON.stringify({ok:false,error:'Ingreso no autorizado'}),{status:ingreso.status,headers:{...corsHeaders,'Content-Type':'application/json'}})

    if(Object.keys(body).some(k=>k!=='userId')||typeof body.userId!=='string')return new Response(JSON.stringify({ok:false,error:'Solicitud inválida'}),{status:400,headers:{...corsHeaders,'Content-Type':'application/json'}})
    const userId=body.userId.toLowerCase()
    const limited=await limitResponse(String(userId || ''),'solicitar',corsHeaders,ingreso.bucket)
    if(limited) return limited

    phase='user_lookup'
    const { data: user, error: userError } = await supabase
      .from('users')
      .select('email, initials')
      .eq('id', userId)
      .eq('active', true)
      .single()

    if (userError || !user) {
      return new Response(
        JSON.stringify({
          ok: false,
          error: 'Usuario no encontrado',
        }),
        {
          status: 404,
          headers: {
            'Content-Type': 'application/json',
            ...corsHeaders,
          },
        },
      )
    }

    phase='recent_request'
    const twoMinutesAgo = new Date(Date.now() - 2 * 60 * 1000).toISOString()

    const { data: recentRequest, error: recentRequestError } = await supabase
      .from('daily_access_codes')
      .select('id')
      .eq('user_id', userId)
      .gte('created_at', twoMinutesAgo)
      .limit(1)
      .maybeSingle()

    if (recentRequestError) {
      throw recentRequestError
    }

    if (recentRequest) {
      return new Response(
        JSON.stringify({
          ok: false,
          error: 'Ya solicitaste un código recientemente. Espera 2 minutos antes de intentarlo nuevamente.',
        }),
        {
          status: 429,
          headers: {
            'Content-Type': 'application/json',
            ...corsHeaders,
          },
        },
      )
    }
    phase='code_generation'
    const { today, expiresAt } = getChileDayBounds()
    const code = codigoAleatorioV2()
    const codeHash = await hashCodigoV2(SIGNING_SECRET,userId,today,code)

    phase='code_insert'
    const { error: insertError } = await supabase
      .from('daily_access_codes')
      .insert({
        user_id: userId,
        code_date: today,
        code_hash: codeHash,
        expires_at: expiresAt,
        created_by: user.initials,
      })

    if (insertError) {
      console.warn(JSON.stringify({event:'terreno.otp.failure.v2',phase}))

      return new Response(
        JSON.stringify({
          ok: false,
          error: 'No se pudo registrar el codigo',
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

    phase='mail_send'
    try {
      await sendEmail(
        user.email,
        code,
        expiresAt,
        today,
      )
    } catch (emailErr) {
      await supabase
        .from('daily_access_codes')
        .delete()
        .eq('code_date', today)
        .eq('code_hash', codeHash)
        .eq('user_id',userId)

      throw emailErr
    }

    return new Response(
      JSON.stringify({
        ok: true,
        message: 'Código enviado al correo configurado.',
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          ...corsHeaders,
        },
      },
    )
  } catch (err) {
    console.warn(JSON.stringify({event:'terreno.otp.failure.v2',phase,reason:err instanceof Error&&err.message==='mail_config_missing'?'config_missing':err instanceof Error&&err.message==='mail_provider_rejected'?'provider_rejected':'unexpected'}))

    return new Response(
      JSON.stringify({
        ok: false,
        error: 'No se pudo enviar el codigo',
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
