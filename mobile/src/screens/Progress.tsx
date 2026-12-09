import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { LIST_BOTTOM, useTheme } from "../theme";
import { Icon, Segmented } from "../ui/kit";
import { Text } from "../ui/Text";
import Goals from "./Goals";
import { Growth } from "./Growth";
import Habits from "./Habits";

export type ProgressSection = "goals" | "habits" | "review";

/** The Progress tab: Goals, Habits and Review under one header (design 12, 16, 17). */
export default function Progress({ section, onSection }: { section: ProgressSection; onSection: (s: ProgressSection) => void }) {
  const t = useTheme();
  const [add, setAdd] = useState(0);
  const [subs, setSubs] = useState<Record<ProgressSection, string>>({ goals: "", habits: "", review: "" });
  const sub = (k: ProgressSection) => (s: string) => setSubs((p) => (p[k] === s ? p : { ...p, [k]: s }));
  const label = section === "goals" ? "Goal" : section === "habits" ? "Habit" : null;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: LIST_BOTTOM }} keyboardShouldPersistTaps="handled">
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 44 }}>
        <View style={{ flex: 1 }}>
          <Text accessibilityRole="header" style={{ fontSize: 30, fontWeight: "700", letterSpacing: -0.3, lineHeight: 32, color: t.text }}>Progress</Text>
          {subs[section] ? <Text style={{ fontSize: 13, color: t.sub, marginTop: 2 }}>{subs[section]}</Text> : null}
        </View>
        {label ? (
          <Pressable onPress={() => setAdd((n) => n + 1)} accessibilityRole="button" accessibilityLabel={`New ${label.toLowerCase()}`}
            style={{ height: 40, paddingLeft: 10, paddingRight: 14, borderRadius: 10, backgroundColor: t.accent, flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Icon name="plus" color={t.onAccent} size={16} />
            <Text style={{ color: t.onAccent, fontSize: 14, fontWeight: "600" }}>{label}</Text>
          </Pressable>
        ) : null}
      </View>
      <Segmented style={{ marginTop: 12 }} value={section} onChange={onSection}
        items={[{ key: "goals", label: "Goals" }, { key: "habits", label: "Habits" }, { key: "review", label: "Review" }]} />
      {section === "goals" ? <Goals addSignal={add} onCounts={sub("goals")} /> : null}
      {section === "habits" ? <Habits addSignal={add} onSub={sub("habits")} /> : null}
      {section === "review" ? <Growth onSub={sub("review")} /> : null}
    </ScrollView>
  );
}
