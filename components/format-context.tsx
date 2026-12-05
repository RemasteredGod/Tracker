"use client";

import { createContext, useContext } from "react";
import { DEFAULT_FMT, type Fmt } from "@/lib/dates";

const FormatContext = createContext<Fmt>(DEFAULT_FMT);

/** Date/time display format from the root layout, so server and browser render the same text. */
export function FormatProvider({ value, children }: { value: Fmt; children: React.ReactNode }) {
  return <FormatContext.Provider value={value}>{children}</FormatContext.Provider>;
}

export function useFormat(): Fmt {
  return useContext(FormatContext);
}
