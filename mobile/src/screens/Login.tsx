import { ComponentRef, useRef, useState } from "react";
import { KeyboardAvoidingView, ScrollView, Text, TextInput, View } from "react-native";
import { login } from "../api";
import { MIN_TAP, type, useTheme } from "../theme";
import { Btn } from "../ui/kit";

export function Login({ onDone }: { onDone: () => void }) {
  const t = useTheme();
  const pw = useRef<ComponentRef<typeof TextInput>>(null);
  const [id, setId] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (busy) return;
    if (!id.trim() || !password) return setError("Enter your ID and password.");
    setBusy(true);
    setError(null);
    try {
      await login(id.trim(), password);
      setPassword("");
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sign-in failed");
    } finally {
      setBusy(false);
    }
  }

  const input = { borderWidth: 1, borderColor: t.line, backgroundColor: t.card, color: t.text, borderRadius: 12, paddingHorizontal: 14, minHeight: 52, marginBottom: 12, fontSize: type.body } as const;
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior="padding">
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 24 }} keyboardShouldPersistTaps="handled">
        <View style={{ width: 56, height: 56, borderRadius: 16, backgroundColor: t.accent, alignItems: "center", justifyContent: "center", marginBottom: 20 }}>
          <Text style={{ color: t.onAccent, fontSize: 30, fontWeight: "800" }}>R</Text>
        </View>
        <Text style={{ fontSize: 34, fontWeight: "800", color: t.text, letterSpacing: -0.6 }}>Reachify</Text>
        <Text style={{ color: t.sub, fontSize: type.body, marginTop: 4, marginBottom: 28 }}>Sign in to your tracker</Text>
        <TextInput style={input} placeholder="ID" placeholderTextColor={t.faint} autoCapitalize="none" autoCorrect={false} maxLength={256}
          value={id} onChangeText={setId} returnKeyType="next" onSubmitEditing={() => pw.current?.focus()} accessibilityLabel="ID" selectionColor={t.accent} />
        <TextInput ref={pw} style={input} placeholder="Password" placeholderTextColor={t.faint} secureTextEntry autoCapitalize="none" autoCorrect={false} maxLength={256}
          value={password} onChangeText={setPassword} returnKeyType="go" onSubmitEditing={submit} accessibilityLabel="Password" selectionColor={t.accent} />
        {error ? (
          <View accessibilityRole="alert" style={{ borderWidth: 1, borderColor: t.danger, borderRadius: 12, padding: 12, marginBottom: 12, minHeight: MIN_TAP, justifyContent: "center" }}>
            <Text style={{ color: t.danger, fontSize: type.small }}>{error}</Text>
          </View>
        ) : null}
        <Btn label={busy ? "Signing in..." : "Sign in"} onPress={submit} busy={busy} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
