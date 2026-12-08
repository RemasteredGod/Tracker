import { useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { Text, TextInput } from "../ui/Text";
import { getGrowth, saveReflection, type GrowthRange } from "../api";
import { useAct, useLoad } from "../hooks";
import { HIT, LIST_BOTTOM, mono, type, useTheme } from "../theme";
import { Loading, toast } from "../ui/kit";
import { PushedHeader } from "./Pushed";

const RANGES: GrowthRange[] = ["7d", "30d", "90d", "1y"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const CHART_H = 140;
const day = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d, 12); };
const dm = (iso: string) => `${day(iso).getDate()} ${MONTHS[day(iso).getMonth()]}`;

export function Growth() {
  const t = useTheme();
  const act = useAct();
  const [range, setRange] = useState<GrowthRange>("30d");
  const { data, error, loading, refreshing, reload, pull } = useLoad(() => getGrowth(range), [range]);
  const [picked, setPicked] = useState<number | null>(null);
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  // A new range clears the tapped bar. The review text follows what the server holds.
  useEffect(() => setPicked(null), [range]);
  useEffect(() => { if (data) setText(data.review.reflection); }, [data?.review.reflection]);

  const bars = data?.bars ?? [];
  const max = Math.max(1, ...bars.map((b) => b.value));
  const top = bars.reduce((best, b, i) => (b.value > (bars[best]?.value ?? -1) ? i : best), 0);
  const sel = picked !== null && picked < bars.length ? picked : top;
  const s = bars[sel];
  const tip = s ? `${data!.barsWeekly ? "Week of " : `${WD[day(s.start).getDay()]} `}${dm(s.start)}` : "";
  const planned = data?.tasks.planned ?? 0;
  const dirty = !!data && text.trim() !== data.review.reflection.trim();

  async function save() {
    setSaving(true);
    const e = await act(() => saveReflection(text));
    setSaving(false);
    setMsg(e);
    if (!e) { toast("Reflection saved"); reload(); }
  }

  const card = { backgroundColor: t.card, borderWidth: 1, borderColor: t.line, borderRadius: 18 } as const;
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <PushedHeader title="Growth" />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: LIST_BOTTOM }} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={pull} colors={[t.accent]} tintColor={t.accent} progressBackgroundColor={t.card} />}>
        <View style={{ flexDirection: "row", borderWidth: 1, borderColor: t.line, borderRadius: 16, padding: 6 }}>
          {RANGES.map((r) => (
            <Pressable hitSlop={HIT} key={r} onPress={() => setRange(r)} accessibilityRole="tab" accessibilityState={{ selected: range === r }}
              style={{ flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 11, backgroundColor: range === r ? t.seg : "transparent" }}>
              <Text style={{ color: range === r ? t.text : t.sub, fontFamily: mono, fontSize: 18 }}>{r}</Text>
            </Pressable>
          ))}
        </View>

        {error ? (
          <Pressable onPress={reload} accessibilityRole="button" style={{ borderWidth: 1, borderColor: t.danger, borderRadius: 12, padding: 14, marginTop: 14 }}>
            <Text style={{ color: t.danger, fontSize: type.small }}>{error}</Text>
            <Text style={{ color: t.text, fontSize: type.small, fontWeight: "700", marginTop: 4 }}>Tap to retry</Text>
          </Pressable>
        ) : null}
        {!data ? (loading ? <Loading /> : null) : (
          <>
            <View style={{ flexDirection: "row", gap: 12, marginTop: 14 }}>
              <View style={{ ...card, flex: 1, padding: 18 }}>
                <Text style={{ color: t.sub, fontSize: type.body }}>Tasks done</Text>
                <Text style={{ color: t.text, fontFamily: mono, fontSize: 36, marginTop: 6 }}>{data.tasks.done}<Text style={{ color: t.sub, fontSize: 20 }}>/{planned}</Text></Text>
                <Text style={{ color: t.sub, fontSize: type.small, marginTop: 6 }}>{planned ? Math.round((data.tasks.done / planned) * 100) : 0}% of planned</Text>
              </View>
              <View style={{ ...card, flex: 1, padding: 18 }}>
                <Text style={{ color: t.sub, fontSize: type.body }}>Habits kept</Text>
                <Text style={{ color: t.text, fontFamily: mono, fontSize: 36, marginTop: 6 }}>{data.habits.pct}%</Text>
                <Text numberOfLines={1} style={{ color: t.sub, fontSize: type.small, marginTop: 6 }}>{data.habits.best ? `best: ${data.habits.best}` : "no habits yet"}</Text>
              </View>
            </View>

            <View style={{ ...card, padding: 18, marginTop: 14 }}>
              <Text style={{ color: t.text, fontSize: 19, fontWeight: "700" }}>Tasks completed per {data.barsWeekly ? "week" : "day"}</Text>
              <View style={{ height: 34, alignItems: "flex-end", justifyContent: "center", marginTop: 6 }}>
                {s ? (
                  <View accessibilityLiveRegion="polite" style={{ backgroundColor: t.seg, borderWidth: 1, borderColor: t.line, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 }}>
                    <Text style={{ color: t.sub, fontSize: type.small }}>{tip} <Text style={{ color: t.text, fontFamily: mono }}>{s.value} done</Text></Text>
                  </View>
                ) : null}
              </View>
              <View style={{ height: CHART_H, flexDirection: "row", alignItems: "flex-end", borderBottomWidth: 1, borderColor: t.line }}>
                <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 0, borderTopWidth: 1, borderStyle: "dashed", borderColor: t.line }} />
                {bars.map((b, i) => (
                  <Pressable key={b.start} onPress={() => setPicked(i)} accessibilityRole="button" accessibilityLabel={`${b.label}, ${b.value} done`} style={{ flex: 1, height: CHART_H, justifyContent: "flex-end", paddingHorizontal: bars.length > 60 ? 0.5 : 1.5 }}>
                    <View style={{ height: b.value ? Math.max(4, (b.value / max) * CHART_H) : 2, borderRadius: 3, backgroundColor: i === sel ? t.heat[4] : b.value ? t.heat[3] : t.line }} />
                  </Pressable>
                ))}
              </View>
              {bars.length ? (
                <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 8 }}>
                  <Text style={{ color: t.sub, fontFamily: mono, fontSize: type.small }}>{dm(bars[0].start)}</Text>
                  <Text style={{ color: t.sub, fontFamily: mono, fontSize: type.small }}>{dm(bars[Math.floor(bars.length / 2)].start)}</Text>
                  <Text style={{ color: t.sub, fontFamily: mono, fontSize: type.small }}>{dm(bars[bars.length - 1].start)}</Text>
                </View>
              ) : <Text style={{ color: t.sub, fontSize: type.body, marginTop: 10 }}>No data in this range.</Text>}
            </View>

            <View style={{ ...card, padding: 18, marginTop: 14 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
                <Text style={{ color: t.text, fontSize: 19, fontWeight: "700" }}>Weekly review</Text>
                <Text style={{ color: t.sub, fontFamily: mono, fontSize: type.small }}>{data.review.weekLabel}</Text>
              </View>
              {([["Done vs planned", `${data.review.summary.done}  /  ${data.review.summary.planned}`], ["Best habit", data.review.summary.best], ["Missed most", data.review.summary.worst]] as const).map(([k, v]) => (
                <View key={k} style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 14 }}>
                  <Text style={{ color: t.sub, fontSize: 17 }}>{k}</Text>
                  <Text style={{ color: t.text, fontSize: 17, flexShrink: 1, textAlign: "right", marginLeft: 12 }}>{v}</Text>
                </View>
              ))}
              <Text style={{ color: t.sub, fontSize: 17, marginTop: 18 }}>Reflection</Text>
              <TextInput value={text} onChangeText={setText} multiline maxLength={10000} placeholder="What would you change next week?" placeholderTextColor={t.faint} selectionColor={t.accent} accessibilityLabel="Weekly reflection"
                style={{ minHeight: 84, textAlignVertical: "top", marginTop: 8, borderRadius: 14, borderWidth: 1, borderColor: t.line, backgroundColor: t.bg, color: t.text, padding: 14, fontSize: type.body }} />
              {msg ? <Text accessibilityRole="alert" style={{ color: t.danger, fontSize: type.small, marginTop: 8 }}>{msg}</Text> : null}
              {dirty ? (
                <Pressable onPress={save} disabled={saving} accessibilityRole="button" style={{ marginTop: 12, minHeight: 48, borderRadius: 12, backgroundColor: t.accent, alignItems: "center", justifyContent: "center", opacity: saving ? 0.6 : 1 }}>
                  <Text style={{ color: t.onAccent, fontSize: type.body, fontWeight: "700" }}>{saving ? "Saving..." : "Save reflection"}</Text>
                </Pressable>
              ) : null}
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}
