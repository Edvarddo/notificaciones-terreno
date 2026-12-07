import { observarV2 } from '../_shared/observabilidad-v2.js'
import { createClient } from 'npm:@supabase/supabase-js@2.104.0'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

const supabase = createClient(
  SUPABASE_URL,
  SERVICE_ROLE_KEY,
)

function isAllowedOrigin(origin: string) {
 return (Deno.env.get('TERRENO_V2_ALLOWED_ORIGINS')||'').split(',').map(v=>v.trim()).filter(Boolean).includes(origin)
}

function buildCorsHeaders(req: Request) {
  const requestOrigin = req.headers.get('origin') ?? ''

  return {
    'Access-Control-Allow-Origin': isAllowedOrigin(requestOrigin)
      ? requestOrigin
      : 'null',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers':
      'Content-Type, Authorization, apikey, x-client-info',
    'Cache-Control': 'no-store',
    'Vary': 'Origin',
  }
}

Deno.serve(observarV2('get-access-users-v2',async (req: Request) => {
  const corsHeaders = buildCorsHeaders(req)
  if(req.headers.has('origin')&&!isAllowedOrigin(req.headers.get('origin')||''))return new Response(JSON.stringify({ok:false,error:'Origen no permitido'}),{status:403,headers:{...corsHeaders,'Content-Type':'application/json'}})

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
}))
