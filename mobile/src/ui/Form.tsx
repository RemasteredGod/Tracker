import { ReactNode } from "react";
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, Text, TextInput, TextInputProps, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../theme";
import { Btn } from "./kit";

export function FormModal({ title, onClose, onSave, onDelete, busy, error, children }: {
  title: string; onClose: () => void; onSave: () => void; onDelete?: () => void; busy?: boolean; error?: string | null; children: ReactNode;
}) {
  const t = useTheme();
  const inset = useSafeAreaInsets();
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior="padding">
        <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 16 + inset.top, paddingBottom: 24 + inset.bottom }} keyboardShouldPersistTaps="handled">
          <Text style={{ fontSize: 22, fontWeight: "700", color: t.text, marginBottom: 14 }}>{title}</Text>
          {children}
          {error ? <Text style={{ color: t.danger, marginBottom: 10 }}>{error}</Text> : null}
          <View style={{ gap: 8 }}>
            <Btn label={busy ? "Saving..." : "Save"} onPress={onSave} disabled={busy} />
            <Btn label="Cancel" kind="ghost" onPress={onClose} />
            {onDelete ? <Btn label="Delete" kind="danger" onPress={onDelete} /> : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function Field({ label, ...props }: { label: string } & TextInputProps) {
  const t = useTheme();
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={{ color: t.sub, fontSize: 12, marginBottom: 4 }}>{label}</Text>
      <TextInput placeholderTextColor={t.sub} autoCapitalize="none"
        style={{ borderWidth: 1, borderColor: t.line, backgroundColor: t.card, color: t.text, borderRadius: 10, padding: 12, fontSize: 16 }} {...props} />
    </View>
  );
}

export function Chips<T extends string | number>({ label, options, value, onPick }: {
  label: string; options: { v: T; label: string }[]; value: T | T[]; onPick: (v: T) => void;
}) {
  const t = useTheme();
  const on = (v: T) => (Array.isArray(value) ? value.includes(v) : value === v);
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={{ color: t.sub, fontSize: 12, marginBottom: 4 }}>{label}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {options.map((o) => (
          <Pressable key={String(o.v)} onPress={() => onPick(o.v)} accessibilityRole="button" accessibilityState={{ selected: on(o.v) }}
            style={{ paddingVertical: 10, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: on(o.v) ? t.accent : t.line, backgroundColor: on(o.v) ? t.accent : t.card }}>
            <Text style={{ color: on(o.v) ? "#fff" : t.text, fontWeight: "600" }}>{o.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
