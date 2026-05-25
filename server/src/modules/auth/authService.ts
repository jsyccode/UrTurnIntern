import { supabaseAuth } from "../../lib/supabase.js";
import type { AuthUserDto } from "./authTypes.js";

export async function getUserFromAccessToken(
  accessToken: string
): Promise<AuthUserDto> {
  const { data, error } = await supabaseAuth.auth.getUser(accessToken);
  if (error || !data?.user) {
    throw new Error("Invalid or expired access token");
  }
  return { id: data.user.id, email: data.user.email ?? null };
}
