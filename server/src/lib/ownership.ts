import { supabaseAdmin } from "./supabase.js";

// Confirms a row in `table` exists and belongs to `userId`, returning the
// selected columns. Used by service-layer ownership checks (e.g. "does this
// application belong to the authenticated user?") before acting on a nested
// resource. A query error and "no matching row" are both treated as
// not-found, since from the caller's perspective (and the client's) they're
// indistinguishable — either way the user has no business seeing the row.
export async function fetchOwnedRow<T>(
  table: string,
  columns: string,
  id: string,
  userId: string,
  notFoundMessage: string
): Promise<T> {
  const { data, error } = await supabaseAdmin
    .from(table)
    .select(columns)
    .eq("id", id)
    .eq("user_id", userId)
    .single();

  if (error || !data) throw new Error(notFoundMessage);
  return data as T;
}
