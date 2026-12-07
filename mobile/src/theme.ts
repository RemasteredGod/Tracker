import { createContext, useContext } from "react";
import { useColorScheme } from "react-native";

const light = { bg: "#f6f6f4", card: "#ffffff", text: "#141414", sub: "#6b6b6b", line: "#e3e3df", accent: "#2f6fed", danger: "#c62828", ok: "#2e7d32", warn: "#b26a00" };
const dark = { bg: "#101012", card: "#1b1b1f", text: "#f2f2f2", sub: "#9a9aa0", line: "#2c2c31", accent: "#6a97ff", danger: "#ff6b6b", ok: "#66bb6a", warn: "#ffb74d" };
export type Theme = typeof light;

export const useTheme = (): Theme => (useColorScheme() === "dark" ? dark : light);

export const priorityColor = (t: Theme, p: "low" | "med" | "high") => (p === "high" ? t.danger : p === "med" ? t.warn : t.sub);

/** Lets any screen sign the user out when the server rejects the session. */
export const AuthContext = createContext<{ signOut: () => void }>({ signOut: () => {} });
export const useAuth = () => useContext(AuthContext);
