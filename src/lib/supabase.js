import { createClient } from '@supabase/supabase-js'
import { SOLO_LECTURA, crearFetchSoloLectura } from '../utils/soloLectura.js'

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_KEY,
  SOLO_LECTURA ? { global: { fetch: crearFetchSoloLectura(globalThis.fetch.bind(globalThis)) } } : undefined
)