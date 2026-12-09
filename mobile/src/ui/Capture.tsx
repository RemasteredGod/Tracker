import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Modal, Pressable, View } from "react-native";
import { parseTask, quickAdd, type ParsedTaskPreview } from "../api";
import { useAct } from "../hooks";
import { useTheme } from "../theme";
import { dayLabel } from "./SwipeTask";
import { Icon, toast } from "./kit";
import { Text, TextInput } from "./Text";

/** The + in the tab bar: a bottom sheet with one field. Quick add reads the date, time and #tags from the text. */
export function Capture({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useTheme();
  const act = useAct();
  const [text, setText] = useState("");
  const [parsed, setParsed] = useState<ParsedTaskPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    const v = text.trim();
    if (!v) { setParsed(null); return; }
    let live = true;
    const id = setTimeout(() => { parseTask(v).then((p) => live && setParsed(p)).catch(() => live && setParsed(null)); }, 300);
    return () => { live = false; clearTimeout(id); };
  }, [text]);

  async function add() {
    const v = text.trim();
    if (!v || busy) return;
    setBusy(true);
    const e = await act(() => quickAdd(v));
    setBusy(false);
    if (e) return setErr(e);
    setText(""); setParsed(null); setErr(null);
    toast("Task added");
    onClose();
  }
  const chip = (label: string, key: string) => (
    <View key={key} style={{ backgroundColor: t.raised, borderRadius: 6, paddingHorizontal: 8, height: 24, justifyContent: "center", marginRight: 6 }}>
      <Text style={{ color: t.text, fontSize: 12, fontWeight: "600" }}>{label}</Text>
    </View>
  );
  const when = parsed?.due_date ? `${dayLabel(parsed.due_date)}${parsed.due_time ? ` \u00b7 ${parsed.due_time.slice(0, 5)}` : ""}` : null;

  return (
    <Modal transparent animationType="slide" visible={open} onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, justifyContent: "flex-end" }}>
        <Pressable style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: t.scrim }} onPress={onClose} accessibilityLabel="Close" />
        <View style={{ backgroundColor: t.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingTop: 10 }}>
          <View style={{ alignSelf: "center", width: 36, height: 4, borderRadius: 2, backgroundColor: t.ruleStrong, marginBottom: 12 }} />
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
            <Text accessibilityRole="header" style={{ fontSize: 17, fontWeight: "700", color: t.text }}>New task</Text>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={{ width: 44, height: 44, marginRight: -12, alignItems: "center", justifyContent: "center" }}>
              <Icon name="close" color={t.sub} size={20} />
            </Pressable>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: t.bg, borderWidth: 1.5, borderColor: t.accent, borderRadius: 12, paddingLeft: 14, paddingRight: 10, paddingVertical: 6 }}>
            <Icon name="plus" color={t.accent} size={18} />
            <TextInput autoFocus value={text} onChangeText={(v) => { setText(v); setErr(null); }} onSubmitEditing={add} returnKeyType="done" maxLength={300}
              accessibilityLabel="Capture a task" placeholder={"Capture a task: \u201CGym tomorrow 7am #health\u201D"} placeholderTextColor={t.faint} selectionColor={t.accent}
              style={{ flex: 1, height: 36, marginLeft: 8, paddingVertical: 0, color: t.text, fontSize: 15, fontWeight: "500" }} />
            <Pressable onPress={add} disabled={!text.trim() || busy} accessibilityRole="button" accessibilityLabel="Add task"
              style={{ height: 36, paddingHorizontal: 14, borderRadius: 9, backgroundColor: t.accent, justifyContent: "center", opacity: text.trim() ? 1 : 0.5 }}>
              <Text style={{ color: t.onAccent, fontSize: 14, fontWeight: "600" }}>Add</Text>
            </Pressable>
          </View>
          {parsed ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 6, marginTop: 10 }}>
              {when ? chip(when, "d") : null}
              {parsed.tags.map((x) => chip(x, `t${x}`))}
              {parsed.repeat ? chip(`\u21BB ${parsed.repeat}`, "r") : null}
            </View>
          ) : null}
          {err ? <Text accessibilityRole="alert" style={{ color: t.accent, fontSize: 13, marginTop: 10 }}>{err}</Text> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
