import { ReactNode } from "react";
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, TextInputProps, View } from "react-native";
import { Text, TextInput } from "./Text";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { HIT, MIN_TAP, type, useTheme } from "../theme";
import { Btn } from "./kit";

export function FormModal({ title, onClose, onSave, onDelete, busy, error, children }: {
  title: string; onClose: () => void; onSave: () => void; onDelete?: () => void; busy?: boolean; error?: string | null; children: ReactNode;
}) {
  const t = useTheme();
  const inset = useSafeAreaInsets();
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior="padding">
        <View style={{ paddingTop: inset.top, flexDirection: "row", alignItems: "center", borderBottomWidth: 1, borderColor: t.line, backgroundColor: t.card }}>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Cancel" style={{ minHeight: MIN_TAP, paddingHorizontal: 16, justifyContent: "center" }}>
            <Text style={{ color: t.sub, fontSize: type.body, fontWeight: "600" }}>Cancel</Text>
          </Pressable>
          <Text accessibilityRole="header" style={{ flex: 1, textAlign: "center", fontSize: 17, fontWeight: "700", color: t.text }}>{title}</Text>
          <Pressable onPress={onSave} disabled={busy} accessibilityRole="button" accessibilityLabel="Save" style={{ minHeight: MIN_TAP, paddingHorizontal: 16, justifyContent: "center", opacity: busy ? 0.5 : 1 }}>
            <Text style={{ color: t.accent, fontSize: type.body, fontWeight: "700" }}>{busy ? "Saving..." : "Save"}</Text>
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 24 + inset.bottom }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
          {children}
          {error ? (
            <View accessibilityRole="alert" style={{ borderWidth: 1, borderColor: t.danger, borderRadius: 12, padding: 12, marginBottom: 12 }}>
              <Text style={{ color: t.danger, fontSize: type.small }}>{error}</Text>
            </View>
          ) : null}
          <View style={{ gap: 10, marginTop: 4 }}>
            <Btn label="Save" onPress={onSave} busy={busy} />
            {onDelete ? <Btn label="Delete" kind="danger" onPress={onDelete} /> : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function Field({ label, hint, ...props }: { label: string; hint?: string } & TextInputProps) {
  const t = useTheme();
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={{ color: t.sub, fontSize: type.small, fontWeight: "600", marginBottom: 6 }}>{label}</Text>
      <TextInput placeholderTextColor={t.faint} autoCapitalize="none" accessibilityLabel={label} selectionColor={t.accent}
        style={{ borderWidth: 1, borderColor: t.line, backgroundColor: t.card, color: t.text, borderRadius: 12, paddingHorizontal: 14, minHeight: MIN_TAP, fontSize: type.body }} {...props} />
      {hint ? <Text style={{ color: t.faint, fontSize: type.tiny, marginTop: 4 }}>{hint}</Text> : null}
    </View>
  );
}

export function Chips<T extends string | number>({ label, options, value, onPick }: {
  label: string; options: { v: T; label: string }[]; value: T | T[]; onPick: (v: T) => void;
}) {
  const t = useTheme();
  const on = (v: T) => (Array.isArray(value) ? value.includes(v) : value === v);
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={{ color: t.sub, fontSize: type.small, fontWeight: "600", marginBottom: 6 }}>{label}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {options.map((o) => (
          <Pressable hitSlop={HIT} key={String(o.v)} onPress={() => onPick(o.v)} accessibilityRole="button" accessibilityState={{ selected: on(o.v) }}
            style={{ minHeight: MIN_TAP, minWidth: MIN_TAP, paddingHorizontal: 14, alignItems: "center", justifyContent: "center", borderRadius: 12, borderWidth: 1,
              borderColor: on(o.v) ? t.accent : t.line, backgroundColor: on(o.v) ? t.accentSoft : t.card }}>
            <Text style={{ color: on(o.v) ? t.accent : t.text, fontWeight: "700", textTransform: "capitalize" }}>{o.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
