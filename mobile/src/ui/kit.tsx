import { ReactNode, useEffect, useState } from "react";
import { ActivityIndicator, Platform, Pressable, RefreshControl, ScrollView, ToastAndroid, View, type ViewStyle } from "react-native";
import { Text } from "./Text";
import { Activity, ChartNoAxesColumn, Sunrise, Calendar, Check as CheckIcon, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, Clock, Download, Ellipsis, Eye, EyeOff, Flame, LayoutGrid, ListCheck, ListChecks, ListFilter, Lock, LogOut, Minus, Pause, Pencil, Play, Plus, Repeat, RefreshCw, RotateCcw, Search, Share2, SlidersHorizontal, SquareCheck, Target, Trash2, TriangleAlert, TrendingUp, WifiOff, X } from "lucide-react-native";
import Svg, { Polygon } from "react-native-svg";
import { HIT, LIST_BOTTOM, MIN_TAP, mono, type, useTheme } from "../theme";

/** Short confirmation message at the bottom of the screen (Android). */
export const toast = (msg: string) => { if (Platform.OS === "android") ToastAndroid.show(msg, ToastAndroid.SHORT); };

const ICONS = {
  eye: Eye, eyeoff: EyeOff, lock: Lock, alert: TriangleAlert, circlealert: CircleAlert, flame: Flame, trend: TrendingUp, wifioff: WifiOff, refresh: RefreshCw,
  checksq: SquareCheck, search: Search, filter: ListFilter, today: Calendar, calendar: Calendar, dashboard: LayoutGrid, tracker: Activity, habits: Activity,
  growth: TrendingUp, back: ChevronLeft, forward: ChevronRight, down: ChevronDown, tasks: ListCheck, goals: Target, settings: SlidersHorizontal,
  plus: Plus, minus: Minus, check: CheckIcon, more: Ellipsis, close: X, clock: Clock, repeat: Repeat, subtasks: ListChecks, logout: LogOut, edit: Pencil,
  sunrise: Sunrise, progress: ChartNoAxesColumn, trash: Trash2, pause: Pause, play: Play, reopen: RotateCcw, done: CircleCheck, download: Download, share: Share2,
} as const;
export type IconName = keyof typeof ICONS;

/** Icons from lucide (stroke 1.75). The flame is filled, like the streak chip in the design. */
export function Icon({ name, color, size = 22 }: { name: IconName; color: string; size?: number }) {
  const L = ICONS[name];
  return <L color={color} size={size} strokeWidth={1.75} fill={name === "flame" ? color : "none"} />;
}

/** The stepped ikat diamond (14-unit grid). Filled turmeric = done; outline = open. The only decorative shape. */
export const DIAMOND_POINTS = "6,0 8,0 8,2 10,2 10,4 12,4 12,6 14,6 14,8 12,8 12,10 10,10 10,12 8,12 8,14 6,14 6,12 4,12 4,10 2,10 2,8 0,8 0,6 2,6 2,4 4,4 4,2 6,2";
export function Diamond({ size = 18, fill = "none", stroke, dashed }: { size?: number; fill?: string; stroke?: string; dashed?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 14 14">
      <Polygon points={DIAMOND_POINTS} fill={fill} stroke={stroke} strokeWidth={stroke ? 1.5 : 0} strokeDasharray={dashed ? "2 2" : undefined} />
    </Svg>
  );
}

/** Page header: heading 30/700, optional subtitle and a right slot. 20dp side padding. */
export function Screen({ title, subtitle, right, children, refreshing, onRefresh }: {
  title: string; subtitle?: string; right?: ReactNode; children: ReactNode; refreshing?: boolean; onRefresh?: () => void;
}) {
  const t = useTheme();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.bg }}
      contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: LIST_BOTTOM }}
      keyboardShouldPersistTaps="handled"
      refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} colors={[t.accent]} tintColor={t.accent} progressBackgroundColor={t.card} /> : undefined}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12, minHeight: MIN_TAP }}>
        <View style={{ flex: 1, paddingRight: 12 }}>
          <Text accessibilityRole="header" style={{ fontSize: 30, fontWeight: "700", color: t.text, letterSpacing: -0.3, lineHeight: 32 }}>{title}</Text>
          {subtitle ? <Text style={{ color: t.sub, fontSize: 13, marginTop: 2 }}>{subtitle}</Text> : null}
        </View>
        {right}
      </View>
      {children}
    </ScrollView>
  );
}

/** Section heading (15/650, sentence case) with an optional count or link on the right. Rows below it sit on rules, not in a card. */
export function Section({ title, count, right, color, children }: { title: string; count?: number | string; right?: ReactNode; color?: string; children: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ marginBottom: 12 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", paddingVertical: 4 }}>
        <Text accessibilityRole="header" style={{ fontSize: 15, fontWeight: "600", color: color ?? t.text }}>{title}</Text>
        {right ?? (count !== undefined ? <Text style={{ fontSize: 12, fontWeight: "600", color: color ?? t.sub }}>{count}</Text> : null)}
      </View>
      {children}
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
          style={{ marginTop: 16, height: 44, paddingHorizontal: 20, borderRadius: 12, backgroundColor: t.accent, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: t.onAccent, fontSize: 14, fontWeight: "700" }}>{action.label}</Text>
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
    <View accessibilityRole="alert" style={{ backgroundColor: t.card, borderRadius: 12, padding: 16, marginTop: 12, marginBottom: 12 }}>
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
      {[0, 1, 2].map((i) => <View key={i} style={{ height: 52, borderRadius: 10, backgroundColor: t.card, marginBottom: 8, opacity: 1 - i * 0.2 }} />)}
    </View>
  );
}

/** Segmented control: raised track, control-active selected segment. */
export function Segmented<K extends string>({ items, value, onChange, style }: {
  items: { key: K; label: string }[]; value: K; onChange: (k: K) => void; monoLabels?: boolean; style?: ViewStyle;
}) {
  const t = useTheme();
  return (
    <View accessibilityRole="tablist" style={[{ flexDirection: "row", backgroundColor: t.card, borderRadius: 10, padding: 3 }, style]}>
      {items.map((x) => {
        const on = x.key === value;
        return (
          <Pressable key={x.key} hitSlop={HIT} onPress={() => onChange(x.key)} accessibilityRole="tab" accessibilityState={{ selected: on }}
            style={{ flex: 1, height: 34, alignItems: "center", justifyContent: "center", borderRadius: 8, backgroundColor: on ? t.seg : "transparent", paddingHorizontal: 4 }}>
            <Text numberOfLines={1} style={{ color: on ? t.text : t.sub, fontSize: 13, fontWeight: on ? "600" : "500" }}>{x.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Buttons: primary madder (text on-madder), soft raised, ghost outline, danger outline. */
export function Btn({ label, onPress, kind = "primary", disabled, busy, small }: {
  label: string; onPress: () => void; kind?: "primary" | "ghost" | "danger" | "soft"; disabled?: boolean; busy?: boolean; small?: boolean;
}) {
  const t = useTheme();
  const bg = kind === "primary" ? t.accent : kind === "soft" ? t.card : "transparent";
  const fg = kind === "primary" ? t.onAccent : kind === "danger" ? t.accent : t.text;
  const border = kind === "ghost" ? t.ring : kind === "danger" ? t.accent : kind === "soft" ? t.ruleStrong : "transparent";
  return (
    <Pressable onPress={onPress} disabled={disabled || busy} accessibilityRole="button" accessibilityLabel={label}
      android_ripple={{ color: t.line }}
      style={{ backgroundColor: bg, minHeight: small ? 40 : 48, paddingHorizontal: small ? 14 : 20, borderRadius: small ? 10 : 12, borderWidth: 1, borderColor: border,
        alignItems: "center", justifyContent: "center", flexDirection: "row", opacity: disabled ? 0.5 : 1 }}>
      {busy ? <ActivityIndicator color={fg} style={{ marginRight: 8 }} /> : null}
      <Text style={{ color: fg, fontWeight: "700", fontSize: small ? 14 : 16 }}>{label}</Text>
    </Pressable>
  );
}

/** Diamond checkbox: 44dp tap area, 18dp diamond. Open = 1.5 outline (madder when `color` is madder), done = filled turmeric. */
export function Check({ done, color, size = 18, onPress, label }: { done: boolean; color: string; square?: boolean; size?: number; onPress: () => void; label: string }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="checkbox" accessibilityState={{ checked: done }} accessibilityLabel={label}
      style={{ width: MIN_TAP, height: MIN_TAP, alignItems: "center", justifyContent: "center" }}>
      {done ? <Diamond size={size} fill={t.turmeric} /> : <Diamond size={size} stroke={color} />}
    </Pressable>
  );
}

/** Progress line. Turmeric by default (progress is "done"). */
export function Bar({ pct, color, height = 6 }: { pct: number; color?: string; height?: number }) {
  const t = useTheme();
  return (
    <View style={{ height, backgroundColor: t.line, borderRadius: height / 2, overflow: "hidden" }}>
      <View style={{ width: `${Math.max(0, Math.min(100, pct))}%`, height, backgroundColor: color ?? t.turmeric, borderRadius: height / 2 }} />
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




