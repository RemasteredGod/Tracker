import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { Text, TextInput } from "../ui/Text";
import { getGrowth, saveReflection, type GrowthRange } from "../api";
import { useAct, useLoad } from "../hooks";
import { HIT, useTheme } from "../theme";
import { Loading, toast, ErrorBanner } from "../ui/kit";

const RANGES: { key: GrowthRange; label: string }[] = [{ key: "7d", label: "7 days" }, { key: "30d", label: "30 days" }, { key: "90d", label: "90 days" }, { key: "1y", label: "1 year" }];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const CHART_H = 96;
const day = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d, 12); };
const dm = (iso: string) => `${day(iso).getDate()} ${MONTHS[day(iso).getMonth()]}`;

/** Progress > Review: range, three totals, tasks per day, this week's review. `onSub` sets the Progress subtitle. */
export function Growth({ onSub }: { onSub?: (s: string) => void }) {
  const t = useTheme();
  const act = useAct();
  const [range, setRange] = useState<GrowthRange>("30d");
  const { data, error, loading, reload } = useLoad(() => getGrowth(range), [range]);
  const [picked, setPicked] = useState<number | null>(null);
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => setPicked(null), [range]);
  useEffect(() => { if (data) setText(data.review.reflection); }, [data?.review.reflection]);
  useEffect(() => { if (data?.bars.length) onSub?.(`Review \u00b7 ${dm(data.bars[0].start)} to ${dm(data.bars[data.bars.length - 1].start)}`); }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  const bars = data?.bars ?? [];
  const max = Math.max(1, ...bars.map((b) => b.value));
  const top = bars.reduce((best, b, i) => (b.value > (bars[best]?.value ?? -1) ? i : best), 0);
  const sel = picked !== null && picked < bars.length ? picked : top;
  const s = bars[sel];
  const tip = s ? `${data!.barsWeekly ? "Week of " : `${WD[day(s.start).getDay()]} `}${dm(s.start)} \u00b7 ${s.value}` : "";
  const planned = data?.tasks.planned ?? 0;
  const dirty = !!data && text.trim() !== data.review.reflection.trim();

  async function save() {
    setSaving(true);
    const e = await act(() => saveReflection(text));
    setSaving(false);
    setMsg(e);
    if (!e) { toast("Review saved"); reload(); }
  }

  const stat = (k: string, v: string, note?: string) => (
    <View key={k} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", height: 32, borderBottomWidth: 1, borderColor: t.line }}>
      <Text style={{ color: t.sub, fontSize: 14 }}>{k}</Text>
      <Text style={{ fontSize: 15, fontWeight: "600", color: t.text }}>{v}{note ? <Text style={{ fontWeight: "500", color: t.faint }}> {"\u00b7"} {note}</Text> : null}</Text>
    </View>
  );

  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: "row", gap: 6, marginTop: 12 }}>
        {RANGES.map((r) => {
          const on = r.key === range;
          return (
            <Pressable hitSlop={HIT} key={r.key} onPress={() => setRange(r.key)} accessibilityRole="button" accessibilityState={{ selected: on }}
              style={{ height: 30, paddingHorizontal: 12, borderRadius: 15, justifyContent: "center", backgroundColor: on ? t.text : "transparent", borderWidth: on ? 0 : 1, borderColor: t.ring }}>
              <Text style={{ color: on ? t.bg : t.sub, fontSize: 13, fontWeight: on ? "600" : "500" }}>{r.label}</Text>
            </Pressable>
          );
        })}
      </View>

      {error ? <ErrorBanner title="Couldn't load review" text={error} onRetry={reload} /> : null}
      {!data ? (loading ? <Loading /> : null) : (
        <>
          <View>
            {stat("Tasks done", `${data.tasks.done} of ${planned}`, `${planned ? Math.round((data.tasks.done / planned) * 100) : 0}%`)}
            {stat("Habits kept", `${data.habits.pct}%`, data.habits.best ? `best: ${data.habits.best}` : undefined)}
          </View>

          <View style={{ gap: 6 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
              <Text accessibilityRole="header" style={{ fontSize: 15, fontWeight: "600", color: t.text }}>Tasks done per {data.barsWeekly ? "week" : "day"}</Text>
              <Text style={{ fontSize: 12, fontWeight: "600", color: t.turmeric }}>{tip}</Text>
            </View>
            {bars.length ? (
              <>
                <View style={{ height: CHART_H, flexDirection: "row", alignItems: "flex-end", gap: bars.length > 60 ? 0 : 3, borderBottomWidth: 1, borderColor: t.ring }}>
                  <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 6, borderTopWidth: 1, borderStyle: "dashed", borderColor: t.heat[0] }} />
                  {bars.map((b, i) => (
                    <Pressable key={b.start} onPress={() => setPicked(i)} accessibilityRole="button" accessibilityLabel={`${b.label}, ${b.value} done`} style={{ flex: 1, height: CHART_H, justifyContent: "flex-end" }}>
                      <View style={{ height: b.value ? Math.max(3, (b.value / max) * CHART_H) : 2, borderTopLeftRadius: 2, borderTopRightRadius: 2, backgroundColor: i === sel ? t.heat[4] : b.value ? t.heat[3] : t.heat[0] }} />
                    </Pressable>
                  ))}
                </View>
                <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                  <Text style={{ color: t.faint, fontSize: 11, fontWeight: "500" }}>{dm(bars[0].start)}</Text>
                  <Text style={{ color: t.faint, fontSize: 11, fontWeight: "500" }}>{dm(bars[Math.floor(bars.length / 2)].start)}</Text>
                  <Text style={{ color: t.faint, fontSize: 11, fontWeight: "500" }}>{dm(bars[bars.length - 1].start)}</Text>
                </View>
              </>
            ) : <Text style={{ color: t.sub, fontSize: 14 }}>No data in this range.</Text>}
          </View>

          <View style={{ gap: 8 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
              <Text accessibilityRole="header" style={{ fontSize: 15, fontWeight: "600", color: t.text }}>This week{"\u2019"}s review</Text>
              <Text style={{ fontSize: 12, color: t.faint }}>{data.review.weekLabel}</Text>
            </View>
            <Text style={{ fontSize: 13, color: t.sub }}>{data.review.summary.done} of {data.review.summary.planned} planned tasks done. Best habit: {data.review.summary.best}. Missed most: {data.review.summary.worst}.</Text>
            <TextInput value={text} onChangeText={setText} multiline maxLength={10000} placeholder="What will you change next week?" placeholderTextColor={t.faint} selectionColor={t.accent} accessibilityLabel="Weekly reflection"
              style={{ minHeight: 64, textAlignVertical: "top", borderRadius: 10, borderWidth: 1, borderColor: t.ruleStrong, backgroundColor: t.card, color: t.text, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 }} />
            {msg ? <Text accessibilityRole="alert" style={{ color: t.accent, fontSize: 13 }}>{msg}</Text> : null}
            <Pressable onPress={save} disabled={saving || !dirty} accessibilityRole="button" accessibilityLabel="Save review"
              style={{ height: 40, borderRadius: 10, backgroundColor: t.accent, alignItems: "center", justifyContent: "center", opacity: saving || !dirty ? 0.5 : 1 }}>
              <Text style={{ color: t.onAccent, fontSize: 14, fontWeight: "600" }}>{saving ? "Saving..." : "Save review"}</Text>
            </Pressable>
          </View>
        </>
      )}
    </View>
  );
}
