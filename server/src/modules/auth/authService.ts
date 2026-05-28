import { supabaseAuth } from "../../lib/supabase.js";
import type { AuthUserDto } from "./authTypes.js";

// Validate an access token by asking Supabase for the user associated with
// it. This function delegates token validation to the Supabase service
// instead of verifying JWTs locally. Pros: simple and authoritative. Cons:
// requires the Supabase SDK and may involve extra network overhead.
export async function getUserFromAccessToken(
  accessToken: string
): Promise<AuthUserDto> {
  // `supabaseAuth.auth.getUser(accessToken)` returns user info for a valid
  // token or an error if the token is invalid/expired. We surface a
  // consistent Error for middleware to handle.
  const { data, error } = await supabaseAuth.auth.getUser(accessToken);
  if (error || !data?.user) {
    throw new Error("Invalid or expired access token");
  }
  // Map Supabase user -> minimal DTO consumed by controllers.
  return { id: data.user.id, email: data.user.email ?? null };
}
