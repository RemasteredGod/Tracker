import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;

export class SetupError extends Error {}

/** Server-only Supabase client using the service role key. Never sent to the browser. */
export function db(): SupabaseClient {
  if (client) return client;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new SetupError("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are not set.");
  }
  client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}

/**
 * Unwraps a Supabase response, throwing on error. The client is untyped (no
 * generated DB types), so callers name the row type: must<TaskRow[]>(res).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function must<T = any>(res: { data: unknown; error: { message: string; code?: string } | null }): T {
  if (res.error) {
    if (res.error.code === "42P01" || res.error.code === "PGRST205") {
      throw new SetupError(`Database tables are missing. Run supabase/schema.sql in the Supabase SQL editor. (${res.error.message})`);
    }
    throw new Error(res.error.message);
  }
  return res.data as T;
}
