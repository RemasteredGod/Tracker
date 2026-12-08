import { ReactNode } from "react";
import { ActivityIndicator, Platform, Pressable, RefreshControl, ScrollView, ToastAndroid, View } from "react-native";
import { Text } from "./Text";
import { Activity, Calendar, Check as CheckIcon, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, Clock, Download, Ellipsis, Eye, EyeOff, Flame, LayoutGrid, ListChecks, ListFilter, Lock, LogOut, Minus, Pause, Pencil, Play, Plus, Repeat, RefreshCw, RotateCcw, Search, Share2, SlidersHorizontal, SquareCheck, Target, Trash2, TriangleAlert, TrendingUp, WifiOff, X } from "lucide-react-native";
import { LIST_BOTTOM, MIN_TAP, type, useTheme } from "../theme";

/** Short confirmation message at the bottom of the screen (Android). */
export const toast = (msg: string) => { if (Platform.OS === "android") ToastAndroid.show(msg, ToastAndroid.SHORT); };

const ICONS = {
  eye: Eye, eyeoff: EyeOff, lock: Lock, alert: TriangleAlert, circlealert: CircleAlert, flame: Flame, trend: TrendingUp, wifioff: WifiOff, refresh: RefreshCw,
  checksq: SquareCheck, search: Search, filter: ListFilter, today: Calendar, calendar: Calendar, dashboard: LayoutGrid, tracker: Activity, habits: Activity,
  growth: TrendingUp, back: ChevronLeft, forward: ChevronRight, down: ChevronDown, tasks: SquareCheck, goals: Target, settings: SlidersHorizontal,
  plus: Plus, minus: Minus, check: CheckIcon, more: Ellipsis, close: X, clock: Clock, repeat: Repeat, subtasks: ListChecks, logout: LogOut, edit: Pencil,
  trash: Trash2, pause: Pause, play: Play, reopen: RotateCcw, done: CircleCheck, download: Download, share: Share2,
} as const;
export type IconName = keyof typeof ICONS;

/** Icons from lucide (stroke 1.75). The flame is filled, like the streak chip in the design. */
export function Icon({ name, color, size = 22 }: { name: IconName; color: string; size?: number }) {
  const L = ICONS[name];
  return <L color={color} size={size} strokeWidth={1.75} fill={name === "flame" ? color : "none"} />;
}

export function Screen({ title, subtitle, right, children, refreshing, onRefresh }: {
  title: string; subtitle?: string; right?: ReactNode; children: ReactNode; refreshing?: boolean; onRefresh?: () => void;
}) {
  const t = useTheme();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.bg }}
      contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: LIST_BOTTOM }}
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
