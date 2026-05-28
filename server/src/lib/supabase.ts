import { createClient } from "@supabase/supabase-js";
import { env } from "../config/env.js";

// Server-side Supabase clients. We create two clients with different keys
// and responsibilities:
// - `supabaseAuth`: initialized with the publishable (client) key and used
//    for auth-related operations such as validating access tokens
//    (`auth.getUser(accessToken)`). It does not persist sessions.
// - `supabaseAdmin`: initialized with the service/secret key and used for
//    privileged DB operations (reads/writes) in the backend. This client
//    must be kept secret and never shipped to the browser.

export const supabaseAuth = createClient(
  env.SUPABASE_URL,
  env.SUPABASE_PUBLISHABLE_KEY,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false
    }
  }
);

export const supabaseAdmin = createClient(
  env.SUPABASE_URL,
  env.SUPABASE_SECRET_KEY,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false
    }
  }
);
