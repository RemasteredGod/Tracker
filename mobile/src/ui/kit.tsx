import { ReactNode } from "react";
import { ActivityIndicator, Platform, Pressable, RefreshControl, ScrollView, ToastAndroid, View } from "react-native";
import { Text } from "./Text";
import { MIN_TAP, type, useTheme } from "../theme";

/** Short confirmation message at the bottom of the screen (Android). */
export const toast = (msg: string) => { if (Platform.OS === "android") ToastAndroid.show(msg, ToastAndroid.SHORT); };

export type IconName = "eye" | "eyeoff" | "lock" | "alert" | "flame" | "trend" | "wifioff" | "refresh" | "checksq" | "search" | "filter" | "today" | "dashboard" | "calendar" | "tracker" | "growth" | "back" | "tasks" | "habits" | "goals" | "settings" | "plus" | "check";

/** A straight line between two points inside an icon box. */
function Seg({ x1, y1, x2, y2, w, color }: { x1: number; y1: number; x2: number; y2: number; w: number; color: string }) {
  const len = Math.hypot(x2 - x1, y2 - y1);
  const ang = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
  return <View style={{ position: "absolute", left: (x1 + x2) / 2 - len / 2, top: (y1 + y2) / 2 - w / 2, width: len, height: w, borderRadius: w, backgroundColor: color, transform: [{ rotate: `${ang}deg` }] }} />;
}

/** Small icons drawn with plain views, so no icon library is needed. */
export function Icon({ name, color, size = 22 }: { name: IconName; color: string; size?: number }) {
  const s = size;
  const w = Math.max(2, Math.round(s / 11));
  const box = { width: s, height: s, alignItems: "center", justifyContent: "center" } as const;
  switch (name) {
    case "eye":
    case "eyeoff":
      return (
        <View style={box}>
          <View style={{ width: s, height: s * 0.62, borderRadius: s * 0.4, borderWidth: w, borderColor: color }} />
          <View style={{ position: "absolute", width: s * 0.26, height: s * 0.26, borderRadius: s * 0.13, borderWidth: w, borderColor: color }} />
          {name === "eyeoff" ? <Seg x1={s * 0.1} y1={s * 0.9} x2={s * 0.9} y2={s * 0.1} w={w} color={color} /> : null}
        </View>
      );
    case "lock":
      return (
        <View style={box}>
          <View style={{ position: "absolute", top: s * 0.06, width: s * 0.44, height: s * 0.5, borderTopLeftRadius: s * 0.22, borderTopRightRadius: s * 0.22, borderWidth: w, borderBottomWidth: 0, borderColor: color }} />
          <View style={{ position: "absolute", bottom: s * 0.06, width: s * 0.72, height: s * 0.5, borderRadius: s * 0.1, borderWidth: w, borderColor: color }} />
        </View>
      );
    case "alert":
      return (
        <View style={box}>
          <View style={{ width: s - 2, height: s - 2, borderRadius: s / 2, borderWidth: w, borderColor: color }} />
          <View style={{ position: "absolute", top: s * 0.26, width: w, height: s * 0.28, backgroundColor: color }} />
          <View style={{ position: "absolute", top: s * 0.62, width: w + 0.5, height: w + 0.5, borderRadius: w, backgroundColor: color }} />
        </View>
      );
    case "flame":
      return (
        <View style={box}>
          <View style={{ width: s * 0.58, height: s * 0.58, borderRadius: s * 0.29, borderTopRightRadius: 0, borderWidth: w, borderColor: color, transform: [{ rotate: "-45deg" }, { translateY: s * 0.06 }] }} />
        </View>
      );
    case "trend":
      return (
        <View style={box}>
          <Seg x1={s * 0.05} y1={s * 0.75} x2={s * 0.38} y2={s * 0.42} w={w} color={color} />
          <Seg x1={s * 0.38} y1={s * 0.42} x2={s * 0.55} y2={s * 0.58} w={w} color={color} />
          <Seg x1={s * 0.55} y1={s * 0.58} x2={s * 0.92} y2={s * 0.2} w={w} color={color} />
          <Seg x1={s * 0.92} y1={s * 0.2} x2={s * 0.72} y2={s * 0.2} w={w} color={color} />
          <Seg x1={s * 0.92} y1={s * 0.2} x2={s * 0.92} y2={s * 0.4} w={w} color={color} />
        </View>
      );
    case "wifioff":
      return (
        <View style={box}>
          {[1, 0.66, 0.33].map((f) => (
            <View key={f} style={{ position: "absolute", bottom: s * 0.2, width: s * f, height: s * f, borderRadius: s * f / 2, borderWidth: w, borderColor: "transparent", borderTopColor: color }} />
          ))}
          <View style={{ position: "absolute", bottom: s * 0.14, width: w + 1, height: w + 1, borderRadius: w, backgroundColor: color }} />
          <Seg x1={s * 0.08} y1={s * 0.08} x2={s * 0.92} y2={s * 0.92} w={w} color={color} />
        </View>
      );
    case "refresh":
      return (
        <View style={box}>
          <View style={{ width: s * 0.8, height: s * 0.8, borderRadius: s * 0.4, borderWidth: w, borderColor: color, borderTopColor: "transparent", transform: [{ rotate: "20deg" }] }} />
          <Seg x1={s * 0.62} y1={s * 0.08} x2={s * 0.84} y2={s * 0.26} w={w} color={color} />
          <Seg x1={s * 0.84} y1={s * 0.26} x2={s * 0.58} y2={s * 0.3} w={w} color={color} />
        </View>
      );
    case "checksq":
      return (
        <View style={box}>
          <View style={{ width: s - 2, height: s - 2, borderRadius: s * 0.22, borderWidth: w, borderColor: color }} />
          <View style={{ position: "absolute" }}><Icon name="check" color={color} size={s * 0.7} /></View>
        </View>
      );
    case "search":
      return (
        <View style={box}>
          <View style={{ width: s * 0.62, height: s * 0.62, borderRadius: s * 0.31, borderWidth: w, borderColor: color, marginRight: s * 0.12, marginBottom: s * 0.12 }} />
          <View style={{ position: "absolute", width: s * 0.34, height: w, backgroundColor: color, right: s * 0.06, bottom: s * 0.16, transform: [{ rotate: "45deg" }] }} />
        </View>
      );
    case "filter":
      return (
        <View style={[box, { gap: s * 0.17 }]}>
          {[1, 0.66, 0.33].map((f, i) => <View key={i} style={{ width: (s - 2) * f, height: w, borderRadius: w, backgroundColor: color }} />)}
        </View>
      );
    case "dashboard":
      return (
        <View style={[box, { flexDirection: "row", flexWrap: "wrap", gap: s * 0.12, padding: 1 }]}>
          {[0, 1, 2, 3].map((i) => <View key={i} style={{ width: s * 0.38, height: s * 0.38, borderRadius: 3, borderWidth: w, borderColor: color }} />)}
        </View>
      );
    case "growth":
      return (
        <View style={box}>
          <View style={{ width: s * 0.8, height: s * 0.8, borderLeftWidth: w, borderBottomWidth: w, borderColor: color }} />
          <View style={{ position: "absolute", width: s * 0.7, height: w, backgroundColor: color, transform: [{ rotate: "-35deg" }] }} />
        </View>
      );
    case "back":
      return (
        <View style={box}>
          <View style={{ width: s * 0.45, height: s * 0.45, borderLeftWidth: w, borderBottomWidth: w, borderColor: color, transform: [{ rotate: "45deg" }, { translateX: s * 0.08 }] }} />
        </View>
      );
    case "calendar":
    case "today":
      return (
        <View style={box}>
          <View style={{ width: s - 2, height: s - 4, borderWidth: w, borderColor: color, borderRadius: 4, marginTop: 2 }} />
          <View style={{ position: "absolute", top: s * 0.36, left: 1, right: 1, height: w, backgroundColor: color }} />
          <View style={{ position: "absolute", top: 0, left: s * 0.26, width: w, height: s * 0.2, backgroundColor: color }} />
          <View style={{ position: "absolute", top: 0, right: s * 0.26, width: w, height: s * 0.2, backgroundColor: color }} />
        </View>
      );
    case "tasks":
      return (
        <View style={box}>
          <View style={{ width: s - 2, height: s - 2, borderRadius: s / 2, borderWidth: w, borderColor: color }} />
          <View style={{ position: "absolute", width: s * 0.28, height: s * 0.5, borderRightWidth: w, borderBottomWidth: w, borderColor: color, transform: [{ rotate: "40deg" }, { translateY: -s * 0.04 }] }} />
        </View>
      );
    case "tracker":
    case "habits":
      return (
        <View style={[box, { flexDirection: "row", alignItems: "flex-end", gap: s * 0.12, paddingBottom: 2 }]}>
          {[0.45, 0.75, 1].map((h, i) => <View key={i} style={{ width: s * 0.2, height: (s - 4) * h, borderRadius: 2, backgroundColor: color }} />)}
        </View>
      );
    case "goals":
      return (
        <View style={box}>
          <View style={{ width: s - 2, height: s - 2, borderRadius: s / 2, borderWidth: w, borderColor: color }} />
          <View style={{ position: "absolute", width: s * 0.5, height: s * 0.5, borderRadius: s / 4, borderWidth: w, borderColor: color }} />
          <View style={{ position: "absolute", width: s * 0.14, height: s * 0.14, borderRadius: s * 0.07, backgroundColor: color }} />
        </View>
      );
    case "settings":
      return (
        <View style={[box, { gap: s * 0.17 }]}>
          {[0.7, 1, 0.55].map((f, i) => <View key={i} style={{ width: (s - 2) * f, height: w, borderRadius: w, backgroundColor: color, alignSelf: i === 1 ? "flex-end" : "flex-start", marginHorizontal: 1 }} />)}
        </View>
      );
    case "plus":
      return (
        <View style={box}>
          <View style={{ position: "absolute", width: s * 0.7, height: w + 1, borderRadius: 2, backgroundColor: color }} />
          <View style={{ position: "absolute", width: w + 1, height: s * 0.7, borderRadius: 2, backgroundColor: color }} />
        </View>
      );
    case "check":
      return (
        <View style={box}>
          <View style={{ width: s * 0.32, height: s * 0.58, borderRightWidth: w + 0.5, borderBottomWidth: w + 0.5, borderColor: color, transform: [{ rotate: "40deg" }, { translateY: -s * 0.06 }] }} />
        </View>
      );
  }
}

export function Screen({ title, subtitle, right, children, refreshing, onRefresh }: {
  title: string; subtitle?: string; right?: ReactNode; children: ReactNode; refreshing?: boolean; onRefresh?: () => void;
}) {
  const t = useTheme();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.bg }}
      contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 32 }}
      keyboardShouldPersistTaps="handled"
      refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} colors={[t.accent]} tintColor={t.accent} progressBackgroundColor={t.card} /> : undefined}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 16, minHeight: MIN_TAP }}>
        <View style={{ flex: 1, paddingRight: 12 }}>
          <Text accessibilityRole="header" style={{ fontSize: type.title, fontWeight: "700", color: t.text, letterSpacing: -0.4 }}>{title}</Text>
          {subtitle ? <Text style={{ color: t.sub, fontSize: type.small, marginTop: 2 }}>{subtitle}</Text> : null}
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
    <View style={{ marginBottom: 20 }}>
      <Text style={{ fontSize: type.tiny, fontWeight: "700", letterSpacing: 0.8, textTransform: "uppercase", color: t.sub, marginBottom: 8, marginLeft: 4 }}>
        {title}{count !== undefined ? `  \u00b7  ${count}` : ""}
      </Text>
      <View style={{ backgroundColor: t.card, borderRadius: 16, borderWidth: 1, borderColor: t.line, overflow: "hidden" }}>{children}</View>
    </View>
  );
}

export function Empty({ text, hint, icon }: { text: string; hint?: string; icon?: IconName }) {
  const t = useTheme();
  return (
    <View style={{ padding: 24, alignItems: "center" }}>
      {icon ? <View style={{ marginBottom: 8, opacity: 0.8 }}><Icon name={icon} color={t.faint} size={28} /></View> : null}
      <Text style={{ color: t.text, fontSize: type.body, textAlign: "center", fontWeight: "600" }}>{text}</Text>
      {hint ? <Text style={{ color: t.sub, fontSize: type.small, textAlign: "center", marginTop: 4 }}>{hint}</Text> : null}
    </View>
  );
}

export function ErrorBanner({ text, onRetry }: { text: string | null; onRetry?: () => void }) {
  const t = useTheme();
  if (!text) return null;
  return (
    <Pressable onPress={onRetry} disabled={!onRetry} accessibilityRole={onRetry ? "button" : "alert"}
      style={{ backgroundColor: t.card, borderColor: t.danger, borderWidth: 1, borderRadius: 12, padding: 14, marginBottom: 12, minHeight: MIN_TAP, justifyContent: "center" }}>
      <Text style={{ color: t.danger, fontSize: type.small }}>{text}</Text>
      {onRetry ? <Text style={{ color: t.text, fontSize: type.small, fontWeight: "700", marginTop: 4 }}>Tap to retry</Text> : null}
    </Pressable>
  );
}

export function Loading() {
  const t = useTheme();
  return <ActivityIndicator color={t.accent} size="large" style={{ marginTop: 48 }} />;
}

export function Btn({ label, onPress, kind = "primary", disabled, busy, small }: {
  label: string; onPress: () => void; kind?: "primary" | "ghost" | "danger" | "soft"; disabled?: boolean; busy?: boolean; small?: boolean;
}) {
  const t = useTheme();
  const bg = kind === "primary" ? t.accent : kind === "soft" ? t.accentSoft : "transparent";
  const fg = kind === "primary" ? t.onAccent : kind === "danger" ? t.danger : t.accent;
  const border = kind === "ghost" ? t.line : kind === "danger" ? t.danger : "transparent";
  return (
    <Pressable onPress={onPress} disabled={disabled || busy} accessibilityRole="button" accessibilityLabel={label}
      android_ripple={{ color: t.line }}
      style={{ backgroundColor: bg, minHeight: MIN_TAP, paddingHorizontal: small ? 16 : 20, borderRadius: 12, borderWidth: 1, borderColor: border,
        alignItems: "center", justifyContent: "center", flexDirection: "row", opacity: disabled ? 0.5 : 1 }}>
      {busy ? <ActivityIndicator color={fg} style={{ marginRight: 8 }} /> : null}
      <Text style={{ color: fg, fontWeight: "700", fontSize: type.body }}>{label}</Text>
    </Pressable>
  );
}

/** Round (tasks) or square (habits) tick box inside a 48dp tap area. */
export function Check({ done, color, square, onPress, label }: { done: boolean; color: string; square?: boolean; onPress: () => void; label: string }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="checkbox" accessibilityState={{ checked: done }} accessibilityLabel={label}
      style={{ width: MIN_TAP, height: MIN_TAP, alignItems: "center", justifyContent: "center" }}>
      <View style={{ width: 26, height: 26, borderRadius: square ? 8 : 13, borderWidth: 2, borderColor: done ? t.ok : color,
        backgroundColor: done ? t.ok : "transparent", alignItems: "center", justifyContent: "center" }}>
        {done ? <Icon name="check" color={t.onAccent} size={18} /> : null}
      </View>
    </Pressable>
  );
}

export function Bar({ pct, color }: { pct: number; color: string }) {
  const t = useTheme();
  return (
    <View style={{ height: 8, backgroundColor: t.raised, borderRadius: 4, overflow: "hidden" }}>
      <View style={{ width: `${Math.max(0, Math.min(100, pct))}%`, height: 8, backgroundColor: color, borderRadius: 4 }} />
    </View>
  );
}

export function Pill({ text, color }: { text: string; color: string }) {
  return (
    <View style={{ borderRadius: 999, borderWidth: 1, borderColor: color, paddingHorizontal: 8, paddingVertical: 2 }}>
      <Text style={{ color, fontSize: 11, fontWeight: "700" }}>{text}</Text>
    </View>
  );
}

export const fmtMin = (m: number) => {
  const h = Math.floor(m / 60) % 24;
  const mm = String(m % 60).padStart(2, "0");
  return `${h % 12 || 12}:${mm} ${h < 12 ? "AM" : "PM"}`;
};
