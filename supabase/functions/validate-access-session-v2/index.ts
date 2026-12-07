import {createClient} from 'npm:@supabase/supabase-js@2.104.0'
import {createSessionHandler} from '../_shared/sesion-v2.js'
const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}})
const origins=(Deno.env.get('TERRENO_V2_ALLOWED_ORIGINS')||'').split(',').map(x=>x.trim()).filter(Boolean)
Deno.serve(createSessionHandler({db,origins}))
