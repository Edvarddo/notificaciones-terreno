import { createClient } from 'npm:@supabase/supabase-js@2.104.0'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

const supabase = createClient(
  SUPABASE_URL,
  SERVICE_ROLE_KEY,
)

function isAllowedOrigin(origin: string) {
  if ((Deno.env.get('TERRENO_V2_ALLOWED_ORIGINS')||'').split(',').map(v=>v.trim()).includes(origin)) return true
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
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers':
      'Content-Type, Authorization, apikey, x-client-info',
    'Access-Control-Allow-Credentials': 'true',
  }
}

Deno.serve(async (req: Request) => {
  const corsHeaders = buildCorsHeaders(req)

  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: corsHeaders,
    })
  }

  try {
    if (req.method !== 'GET') {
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

    const { data, error } = await supabase
      .from('users')
      .select('id, initials')
      .eq('active', true)
      .order('initials')

    if (error) {
      throw error
    }

    return new Response(
      JSON.stringify({
        ok: true,
        users: data,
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
    console.error('get-access-users error:', err)

    return new Response(
      JSON.stringify({
        ok: false,
        error: 'No se pudieron obtener los usuarios',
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