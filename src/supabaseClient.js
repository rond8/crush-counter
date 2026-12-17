import { createClient } from '@supabase/supabase-js'

const configuredSupabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseUrl = configuredSupabaseUrl
  ?.replace(/\/rest\/v1\/?$/i, '')
  .replace(/\/+$/, '')
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn(
    'Missing Supabase env vars. Copy .env.example to .env and fill in VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY.'
  )
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey)

// Dev-only console access: lets you test RPCs from DevTools, e.g.
//   await supabase.rpc('get_my_received_missyou_hearts')
if (import.meta.env.DEV && typeof window !== 'undefined') {
  window.supabase = supabase
}
