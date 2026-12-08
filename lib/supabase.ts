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

const PAGE_SIZE = 1000;
const MAX_ROWS = 200_000;
const PAGE_BATCH = 4;

/**
 * Reads every matching row in pages of 1000. A Supabase project's "max rows" API setting (1000 by default)
 * silently cuts a single request short, so a bare `.limit(100_000)` cannot be trusted. Pass a function that
 * builds the filtered query without order or limit; rows are paged by `id`.
 * shortcut: stops at MAX_ROWS, raise it or stream if one table ever grows past that.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function allRows<T = any>(build: () => any): Promise<T[]> {
  const out: T[] = [];
  // Pages are asked for 4 at a time, so up to 4000 rows cost one round trip to the database instead of four in a row.
  for (let from = 0; from < MAX_ROWS; from += PAGE_SIZE * PAGE_BATCH) {
    const pages = await Promise.all(Array.from({ length: PAGE_BATCH }, (_, i) =>
      Promise.resolve(build().order("id", { ascending: true }).range(from + i * PAGE_SIZE, from + (i + 1) * PAGE_SIZE - 1)).then((r) => must<T[]>(r)),
    ));
    let more = true;
    for (const page of pages) {
      out.push(...page);
      if (page.length < PAGE_SIZE) { more = false; break; }
    }
    if (!more) break;
  }
  return out;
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
