import { ReactNode } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { useTheme } from "../theme";

export function Screen({ title, subtitle, right, children, refreshing, onRefresh }: {
  title: string; subtitle?: string; right?: ReactNode; children: ReactNode; refreshing?: boolean; onRefresh?: () => void;
}) {
  const t = useTheme();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.bg }}
      contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
      keyboardShouldPersistTaps="handled"
      refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} /> : undefined}
    >
      <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 14 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 28, fontWeight: "700", color: t.text }}>{title}</Text>
          {subtitle ? <Text style={{ color: t.sub, marginTop: 2 }}>{subtitle}</Text> : null}
        </View>
        {right}
      </View>
      {children}
    </ScrollView>
  );
}

export function Section({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ marginBottom: 18 }}>
      <Text style={{ fontSize: 13, fontWeight: "700", letterSpacing: 0.6, textTransform: "uppercase", color: t.sub, marginBottom: 6 }}>
        {title}{count !== undefined ? `  ${count}` : ""}
      </Text>
      <View style={{ backgroundColor: t.card, borderRadius: 12, borderWidth: 1, borderColor: t.line, overflow: "hidden" }}>{children}</View>
    </View>
  );
}

export function Empty({ text }: { text: string }) {
  const t = useTheme();
  return <Text style={{ color: t.sub, padding: 16, textAlign: "center" }}>{text}</Text>;
}

export function ErrorBanner({ text, onRetry }: { text: string | null; onRetry?: () => void }) {
  const t = useTheme();
  if (!text) return null;
  return (
    <Pressable onPress={onRetry} style={{ backgroundColor: t.card, borderColor: t.danger, borderWidth: 1, borderRadius: 10, padding: 12, marginBottom: 12 }}>
      <Text style={{ color: t.danger }}>{text}{onRetry ? "  Tap to retry." : ""}</Text>
    </Pressable>
  );
}

export function Loading() {
  return <ActivityIndicator style={{ marginTop: 48 }} />;
}

export function Btn({ label, onPress, kind = "primary", disabled }: { label: string; onPress: () => void; kind?: "primary" | "ghost" | "danger"; disabled?: boolean }) {
  const t = useTheme();
  const bg = kind === "primary" ? t.accent : "transparent";
  const fg = kind === "primary" ? "#fff" : kind === "danger" ? t.danger : t.accent;
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button"
      style={{ backgroundColor: bg, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 10, alignItems: "center", opacity: disabled ? 0.5 : 1 }}>
      <Text style={{ color: fg, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}

export function Bar({ pct, color }: { pct: number; color: string }) {
  const t = useTheme();
  return (
    <View style={{ height: 8, backgroundColor: t.line, borderRadius: 4, overflow: "hidden" }}>
      <View style={{ width: `${Math.max(0, Math.min(100, pct))}%`, height: 8, backgroundColor: color }} />
    </View>
  );
}

export const fmtMin = (m: number) => {
  const h = Math.floor(m / 60) % 24;
  const mm = String(m % 60).padStart(2, "0");
  return `${h % 12 || 12}:${mm} ${h < 12 ? "AM" : "PM"}`;
};
