import "server-only";
import { cookies } from "next/headers";
import { parseFmt, setRequestFmt, type Fmt } from "./dates";

/** Reads the date/time format cookies and applies them to this request's formatters. Call at the top of a page. */
export async function initFormat(): Promise<Fmt> {
  const store = await cookies();
  const fmt = parseFmt(store.get("datefmt")?.value, store.get("clock")?.value);
  setRequestFmt(fmt);
  return fmt;
}
