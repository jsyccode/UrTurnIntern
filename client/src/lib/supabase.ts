import { createClient } from '@supabase/supabase-js'
import type { Database } from './database.types'

// This file creates the Supabase client used in the BROWSER (client-side).
// Responsibility: initialize `supabase` with the public (anon) key and URL
// supplied via Vite env vars. The client SDK handles user sign-in, session
// management, and client-side auth flows (magic links, OAuth, password).
// Security note: this uses the ANON key which is safe to expose to browsers.
// Do NOT use the anon key for server-side/admin operations.

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Missing Supabase environment variables')
}

// `createClient<Database>` types the client for better DX. The exported
// `supabase` instance is imported across the client UI to perform auth
// operations (`signInWithPassword`, `signUp`, `getSession`, etc.).
export const supabase = createClient<Database>(
  supabaseUrl,
  supabaseAnonKey
)