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
    /^https?:\/\/192\.168\.1\.([1-9]|[1-9][0-9]|1[0-9]{2}|2[0-4][0-9]|25[0-5]):5173$/.test(origin) ||
    /^https?:\/\/192\.168\.1\.([1-9]|[1-9][0-9]|1[0-9]{2}|2[0-4][0-9]|25[0-5]):5174$/.test(origin)
  )
}

function buildCorsHeaders(req: Request) {
  const requestOrigin = req.headers.get('origin') ?? ''

  return {
    'Access-Control-Allow-Origin': isAllowedOrigin(requestOrigin)
      ? requestOrigin
      : 'https://notificaciones-terreno.vercel.app',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, apikey, x-client-info',
    'Access-Control-Allow-Credentials': 'true',
  }
}

function maskEmail(email: string) {
  const [name, domain] = email.split('@')

  if (!name || !domain) {
    return 'correo no disponible'
  }

  const visibleChars = Math.min(3, name.length)

  const visiblePart = name.slice(0, visibleChars)
  const hiddenPart = '*'.repeat(Math.max(1, name.length - visibleChars))

  return `${visiblePart}${hiddenPart}@${domain}`
}

async function sha256(text: string) {
  const data = new TextEncoder().encode(text)
  const hash = await crypto.subtle.digest('SHA-256', data)

  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

function getRandomCode() {
  const bytes = new Uint32Array(1)
  crypto.getRandomValues(bytes)

  return String(bytes[0] % 1000000).padStart(6, '0')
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

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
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
    const text = await res.text().catch(() => '')
    throw new Error(`Resend error ${res.status}: ${text}`)
  }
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
    const { userId } = await req.json()
    const limited=await limitResponse(String(userId || ''),'solicitar',corsHeaders)
    if(limited) return limited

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

    const emailMasked = maskEmail(user.email)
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
    const { today, expiresAt } = getChileDayBounds()
    const code = getRandomCode()
    const codeHash = await sha256(`${today}:${code}:${SIGNING_SECRET}`)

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
      console.error('daily_access_codes insert error:', insertError)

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
        email_masked: emailMasked,
        message: `Código enviado a ${emailMasked}`,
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
    console.error('request-daily-code error:', err)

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
})