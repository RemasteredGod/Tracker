import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Pressable, ScrollView, View } from "react-native";
import { createHabit, parseTask, quickAdd, type ParsedTaskPreview } from "../api";
import { useAct } from "../hooks";
import { finishOnboarding } from "../onboarding";
import { useTheme, useTopBand } from "../theme";
import { Diamond, Icon } from "../ui/kit";
import { dayLabel } from "../ui/SwipeTask";
import { Text, TextInput } from "../ui/Text";

type Habit = { name: string; on: boolean; days: number[]; weekly: number | null; label: string };
const SUGGESTED: Habit[] = [
  { name: "Read 30 min", on: true, days: [], weekly: null, label: "Daily" },
  { name: "Meditate", on: true, days: [], weekly: null, label: "Daily" },
  { name: "Deep work 2h", on: true, days: [0, 1, 2, 3, 4], weekly: null, label: "Weekdays" },
  { name: "Gym", on: true, days: [], weekly: 4, label: "4\u00D7 a week" },
  { name: "No sugar", on: false, days: [], weekly: null, label: "Daily" },
  { name: "Journal 5 min", on: false, days: [], weekly: null, label: "Daily" },
  { name: "Walk 8,000 steps", on: false, days: [], weekly: null, label: "Daily" },
];
const EXAMPLES = ["Gym tomorrow 7am #health", "Submit timesheet fri !high", "DSA practice daily 6pm"];

/** First-run intro (design 03 to 05): welcome, first task, habits. Stored on this phone only; Settings can replay it. */
export function Onboarding({ onDone }: { onDone: () => void }) {
  const t = useTheme();
  const act = useAct();
  const [step, setStep] = useState(0);
  const [text, setText] = useState("Plan the week sun 9am #personal");
  const [parsed, setParsed] = useState<ParsedTaskPreview | null>(null);
  const [habits, setHabits] = useState(SUGGESTED);
  const [own, setOwn] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useTopBand(step === 0 ? t.accent : null);

  useEffect(() => {
    const v = text.trim();
    if (!v) { setParsed(null); return; }
    let live = true;
    const id = setTimeout(() => { parseTask(v).then((p) => live && setParsed(p)).catch(() => live && setParsed(null)); }, 300);
    return () => { live = false; clearTimeout(id); };
  }, [text]);

  const finish = async (spotlight: boolean) => { await finishOnboarding(spotlight); onDone(); };

  async function addTask() {
    if (!text.trim() || busy) return;
    setBusy(true);
    const e = await act(() => quickAdd(text.trim()));
    setBusy(false);
    if (e) return setErr(e);
    setErr(null);
    setStep(2);
  }
  async function addHabits() {
    if (busy) return;
    setBusy(true);
    const chosen = habits.filter((h) => h.on);
    if (own.trim()) chosen.push({ name: own.trim(), on: true, days: [], weekly: null, label: "Daily" });
    for (const h of chosen) {
      const e = await act(() => createHabit({ name: h.name, days: h.weekly ? [] : h.days, target_per_week: h.weekly }));
      if (e) { setBusy(false); return setErr(e); }
    }
    setBusy(false);
    await finish(true);
  }

  const primary = (label: string, onPress: () => void, extra?: object) => (
    <Pressable onPress={onPress} disabled={busy} accessibilityRole="button" accessibilityLabel={label}
      style={{ height: 54, borderRadius: 14, backgroundColor: t.accent, alignItems: "center", justifyContent: "center", opacity: busy ? 0.6 : 1, ...extra }}>
      <Text style={{ color: t.onAccent, fontSize: 17, fontWeight: "700" }}>{label}</Text>
    </Pressable>
  );
  const header = () => (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 8 }}>
      <Pressable onPress={() => setStep(step - 1)} accessibilityRole="button" accessibilityLabel="Back" style={{ width: 44, height: 44, marginLeft: -12, alignItems: "center", justifyContent: "center" }}>
        <Icon name="back" color={t.sub} size={22} />
      </Pressable>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        {[0, 1, 2].map((i) => (i < step ? <Diamond key={i} size={14} fill={t.turmeric} /> : i === step ? <Diamond key={i} size={14} fill={t.accent} /> : <Diamond key={i} size={14} stroke={t.diamondOpen} />))}
        <Text style={{ marginLeft: 4, fontSize: 13, fontWeight: "600", color: t.sub }}>{step} of 3</Text>
      </View>
      <Pressable onPress={() => finish(false)} accessibilityRole="button" style={{ height: 44, justifyContent: "center" }}><Text style={{ color: t.sub, fontSize: 15, fontWeight: "600" }}>Skip</Text></Pressable>
    </View>
  );
  const h1 = { fontSize: 32, fontWeight: "700", letterSpacing: -0.3, lineHeight: 34, color: t.text } as const;

  if (step === 0) {
    const items = [
      ["Capture your first task", "Type it the way you would say it. Dates and #tags are picked up."],
      ["Pick your daily habits", "Tick each one with a single tap and watch the streak grow."],
      ["See today come together", "Tasks, Google Calendar and habits in one plan for the day."],
    ];
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <View style={{ height: 330, backgroundColor: t.accent, paddingTop: 16, paddingHorizontal: 24, paddingBottom: 26, justifyContent: "space-between" }}>
          <View style={{ alignItems: "flex-end" }}>
            <Pressable onPress={() => finish(false)} accessibilityRole="button" style={{ height: 44, paddingHorizontal: 4, justifyContent: "center" }}>
              <Text style={{ color: t.onAccent, fontSize: 15, fontWeight: "600" }}>Skip</Text>
            </Pressable>
          </View>
          <View style={{ gap: 8 }}>
            <Text accessibilityRole="header" style={{ fontSize: 38, fontWeight: "700", letterSpacing: -0.4, lineHeight: 39, color: t.onAccent }}>Set up your day</Text>
            <Text style={{ fontSize: 16, fontWeight: "500", color: t.onMadderMuted }}>Three quick steps, about a minute. You can change everything later.</Text>
          </View>
        </View>
        <View style={{ paddingTop: 22, paddingHorizontal: 24 }}>
          {items.map(([a, b], i) => (
            <View key={a} style={{ flexDirection: "row", gap: 14, paddingVertical: 14, borderBottomWidth: i < 2 ? 1 : 0, borderColor: t.line }}>
              <View style={{ paddingTop: 2 }}><Diamond size={18} stroke={t.accent} /></View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ fontSize: 17, fontWeight: "600", color: t.text }}>{a}</Text>
                <Text style={{ fontSize: 14, color: t.sub }}>{b}</Text>
              </View>
            </View>
          ))}
        </View>
        <View style={{ position: "absolute", left: 24, right: 24, bottom: 30, gap: 10 }}>
          {primary("Start", () => setStep(1))}
          <Text style={{ textAlign: "center", fontSize: 13, color: t.faint }}>You can replay this from Settings.</Text>
        </View>
      </View>
    );
  }

  if (step === 1) {
    const when = parsed?.due_date ? `${dayLabel(parsed.due_date)}${parsed.due_time ? ` \u00b7 ${parsed.due_time.slice(0, 5)}` : ""}` : null;
    const chip = (s: string) => (
      <View key={s} style={{ height: 28, paddingHorizontal: 10, borderRadius: 7, backgroundColor: t.raised, justifyContent: "center" }}>
        <Text style={{ fontSize: 13, fontWeight: "600", color: t.text }}>{s}</Text>
      </View>
    );
    return (
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: t.bg }}>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: 80, gap: 22 }} keyboardShouldPersistTaps="handled">
          {header()}
          <View style={{ gap: 8 }}>
            <Text accessibilityRole="header" style={h1}>Capture your first task</Text>
            <Text style={{ fontSize: 16, color: t.sub }}>Write it the way you would say it. The date, time and #tag get picked up as you type.</Text>
          </View>
          <View style={{ gap: 12, padding: 14, borderRadius: 14, backgroundColor: t.card, borderWidth: 1.5, borderColor: t.accent }}>
            <Text style={{ fontSize: 13, fontWeight: "600", color: t.sub }}>New task</Text>
            <TextInput value={text} onChangeText={setText} maxLength={300} accessibilityLabel="New task" selectionColor={t.accent} placeholderTextColor={t.faint}
              style={{ height: 40, paddingVertical: 0, color: t.text, fontSize: 19, fontWeight: "500" }} />
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {when ? chip(when) : null}
              {(parsed?.tags ?? []).map((x) => chip(x))}
              {parsed?.repeat ? chip(`\u21BB ${parsed.repeat}`) : null}
            </View>
            {primary("Add task", addTask, { height: 50, borderRadius: 12 })}
            {err ? <Text accessibilityRole="alert" style={{ color: t.accent, fontSize: 13 }}>{err}</Text> : null}
          </View>
          <View style={{ gap: 10 }}>
            <Text style={{ fontSize: 14, fontWeight: "600", color: t.sub }}>Or try one of these</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {EXAMPLES.map((x) => (
                <Pressable key={x} onPress={() => setText(x)} accessibilityRole="button" style={{ height: 40, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: t.ring, justifyContent: "center" }}>
                  <Text style={{ color: t.text, fontSize: 14 }}>{x}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        </ScrollView>
        <Text style={{ position: "absolute", left: 24, right: 24, bottom: 30, textAlign: "center", fontSize: 13, color: t.faint }}>Later, the + button in the tab bar opens this from anywhere.</Text>
      </KeyboardAvoidingView>
    );
  }

  const count = habits.filter((h) => h.on).length + (own.trim() ? 1 : 0);
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: 110, gap: 18 }} keyboardShouldPersistTaps="handled">
        {header()}
        <View style={{ gap: 8 }}>
          <Text accessibilityRole="header" style={h1}>Pick your daily habits</Text>
          <Text style={{ fontSize: 16, color: t.sub }}>Choose a few to start. Each day you tap them done, and the diamonds join into a streak.</Text>
        </View>
        <View>
          {habits.map((h, i) => (
            <Pressable key={h.name} onPress={() => setHabits(habits.map((x, j) => (j === i ? { ...x, on: !x.on } : x)))} accessibilityRole="checkbox" accessibilityState={{ checked: h.on }}
              style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48, borderBottomWidth: i < habits.length - 1 ? 1 : 0, borderColor: t.line }}>
              {h.on ? <Diamond size={20} fill={t.turmeric} /> : <Diamond size={20} stroke={t.diamondOpen} />}
              <Text style={{ flex: 1, fontSize: 16, fontWeight: h.on ? "500" : "400", color: h.on ? t.text : t.sub }}>{h.name}</Text>
              {h.on ? <Text style={{ fontSize: 13, color: t.sub }}>{h.label}</Text> : null}
            </Pressable>
          ))}
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, height: 46, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderStyle: "dashed", borderColor: t.ring }}>
          <Icon name="plus" color={t.faint} size={18} />
          <TextInput value={own} onChangeText={setOwn} maxLength={80} placeholder="Add your own habit" placeholderTextColor={t.faint} selectionColor={t.accent} accessibilityLabel="Add your own habit"
            style={{ flex: 1, paddingVertical: 0, color: t.text, fontSize: 15 }} />
        </View>
        {err ? <Text accessibilityRole="alert" style={{ color: t.accent, fontSize: 13 }}>{err}</Text> : null}
      </ScrollView>
      <View style={{ position: "absolute", left: 24, right: 24, bottom: 30 }}>
        {primary(count ? `Continue with ${count} habit${count === 1 ? "" : "s"}` : "Continue", addHabits)}
      </View>
    </KeyboardAvoidingView>
  );
}
