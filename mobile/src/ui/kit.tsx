import { ReactNode, useEffect, useState } from "react";
import { ActivityIndicator, Platform, Pressable, RefreshControl, ScrollView, ToastAndroid, View, type ViewStyle } from "react-native";
import { Text } from "./Text";
import { Activity, Calendar, Check as CheckIcon, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, Clock, Download, Ellipsis, Eye, EyeOff, Flame, LayoutGrid, ListChecks, ListFilter, Lock, LogOut, Minus, Pause, Pencil, Play, Plus, Repeat, RefreshCw, RotateCcw, Search, Share2, SlidersHorizontal, SquareCheck, Target, Trash2, TriangleAlert, TrendingUp, WifiOff, X } from "lucide-react-native";
import { HIT, LIST_BOTTOM, MIN_TAP, mono, type, useTheme } from "../theme";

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

export function Empty({ text, hint, icon, action, iconSize = 40, titleSize = 16, iconColor }: {
  text: string; hint?: string; icon?: IconName; action?: { label: string; onPress: () => void }; iconSize?: number; titleSize?: number; iconColor?: string;
}) {
  const t = useTheme();
  return (
    <View style={{ padding: 24, alignItems: "center" }}>
      {icon ? <View style={{ marginBottom: 12 }}><Icon name={icon} color={iconColor ?? t.faint} size={iconSize} /></View> : null}
      <Text style={{ color: t.text, fontSize: titleSize, textAlign: "center", fontWeight: "600" }}>{text}</Text>
      {hint ? <Text style={{ color: t.sub, fontSize: type.small, textAlign: "center", marginTop: 4 }}>{hint}</Text> : null}
      {action ? (
        <Pressable onPress={action.onPress} accessibilityRole="button" accessibilityLabel={action.label}
          style={{ marginTop: 16, height: 44, paddingHorizontal: 20, borderRadius: 10, backgroundColor: t.accent, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: t.onAccent, fontSize: 14, fontWeight: "600" }}>{action.label}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Error card: icon, title, the reason, and a Try again button. Without `onRetry` it is a plain alert. */
export function ErrorBanner({ text, onRetry, title = "Couldn't load" }: { text: string | null; onRetry?: () => void; title?: string }) {
  const t = useTheme();
  if (!text) return null;
  return (
    <View accessibilityRole="alert" style={{ backgroundColor: t.card, borderRadius: 14, padding: 16, marginTop: 12, marginBottom: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Icon name="alert" color={t.danger} size={20} />
        <Text style={{ color: t.text, fontSize: 16, fontWeight: "600", marginLeft: 10, flex: 1 }}>{title}</Text>
      </View>
      <Text style={{ color: t.sub, fontSize: 13, marginTop: 8 }}>{text}</Text>
      {onRetry ? (
        <Pressable onPress={onRetry} accessibilityRole="button" accessibilityLabel="Try again"
          style={{ marginTop: 12, height: 40, borderRadius: 10, backgroundColor: t.seg, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: t.text, fontSize: 14, fontWeight: "600" }}>Try again</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Three grey rows, shown only when a load has taken more than 200 ms, so a quick load shows nothing and nothing flashes. */
export function Loading() {
  const t = useTheme();
  const [show, setShow] = useState(false);
  useEffect(() => { const id = setTimeout(() => setShow(true), 200); return () => clearTimeout(id); }, []);
  if (!show) return null;
  return (
    <View accessibilityLabel="Loading" accessibilityRole="progressbar" style={{ marginTop: 16 }}>
      {[0, 1, 2].map((i) => <View key={i} style={{ height: 52, borderRadius: 14, backgroundColor: t.raised, marginBottom: 10, opacity: 1 - i * 0.2 }} />)}
    </View>
  );
}

/** Segmented tabs: 36dp cells in a pill with 4dp padding, one line per label, equal widths (P6, T5, S1). */
export function Segmented<K extends string>({ items, value, onChange, monoLabels, style }: {
  items: { key: K; label: string }[]; value: K; onChange: (k: K) => void; monoLabels?: boolean; style?: ViewStyle;
}) {
  const t = useTheme();
  return (
    <View accessibilityRole="tablist" style={[{ flexDirection: "row", borderWidth: 1, borderColor: t.line, borderRadius: 10, padding: 4 }, style]}>
      {items.map((x) => {
        const on = x.key === value;
        return (
          <Pressable key={x.key} hitSlop={HIT} onPress={() => onChange(x.key)} accessibilityRole="tab" accessibilityState={{ selected: on }}
            style={{ flex: 1, height: 36, alignItems: "center", justifyContent: "center", borderRadius: 8, backgroundColor: on ? t.seg : "transparent", paddingHorizontal: 4 }}>
            <Text numberOfLines={1} style={{ color: on ? t.text : t.sub, fontSize: 14, fontWeight: on ? "600" : "500", fontFamily: monoLabels ? mono : undefined }}>{x.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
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
