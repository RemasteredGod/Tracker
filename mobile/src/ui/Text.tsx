import type { ComponentProps } from "react";
import { StyleSheet, Text as RNText, TextInput as RNTextInput, type TextStyle } from "react-native";

/** shortcut: Anek Latin (the design font) is not installed yet. Inter stands in. To switch: "npx expo install @expo-google-fonts/anek-latin", then map weights here and in App.tsx. The width axis (82% condensed / 108-118% wide) has no static file; ignored. */
/** Font files per weight. Android picks a font by file name, so fontWeight alone cannot choose Inter's bold. */
const INTER: Record<string, string> = { "400": "Inter_400Regular", "500": "Inter_500Medium", "600": "Inter_600SemiBold", "700": "Inter_700Bold" };
const MONO: Record<string, string> = { "400": "JetBrainsMono_400Regular", "500": "JetBrainsMono_500Medium" };
export const MONO_FAMILY = MONO["400"];

/** Picks the font file for a style: mono for the mono family, Inter otherwise. Weights round to the shipped ones. */
export function withFont(style: unknown): TextStyle {
  const s = (StyleSheet.flatten(style as TextStyle) ?? {}) as TextStyle;
  const w = Number(s.fontWeight === "bold" ? 700 : s.fontWeight ?? 400) || 400;
  const isMono = typeof s.fontFamily === "string" && s.fontFamily.startsWith("JetBrainsMono");
  const family = isMono ? (w >= 500 ? MONO["500"] : MONO["400"]) : INTER[w >= 700 ? "700" : w >= 600 ? "600" : w >= 500 ? "500" : "400"];
  return { fontVariant: ["tabular-nums"], ...s, fontFamily: family, fontWeight: undefined };
}

/** Text in Inter (or JetBrains Mono when the style asks for mono). Font size follows the phone setting up to 1.3x. */
export function Text({ style, maxFontSizeMultiplier = 1.3, ...p }: ComponentProps<typeof RNText>) {
  return <RNText maxFontSizeMultiplier={maxFontSizeMultiplier} {...p} style={withFont(style)} />;
}

export function TextInput({ style, maxFontSizeMultiplier = 1.3, ...p }: ComponentProps<typeof RNTextInput>) {
  return <RNTextInput maxFontSizeMultiplier={maxFontSizeMultiplier} {...p} style={withFont(style)} />;
}


