import { useState } from "react";
import { KeyboardAvoidingView, Text, TextInput } from "react-native";
import { login } from "../api";
import { useTheme } from "../theme";
import { Btn } from "../ui/kit";

export function Login({ onDone }: { onDone: () => void }) {
  const t = useTheme();
  const [id, setId] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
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

  const input = { borderWidth: 1, borderColor: t.line, backgroundColor: t.card, color: t.text, borderRadius: 10, padding: 14, marginBottom: 12, fontSize: 16 } as const;
  return (
    <KeyboardAvoidingView style={{ flex: 1, justifyContent: "center", padding: 24, backgroundColor: t.bg }} behavior="padding">
      <Text style={{ fontSize: 34, fontWeight: "800", color: t.text, marginBottom: 4 }}>Reachify</Text>
      <Text style={{ color: t.sub, marginBottom: 24 }}>Sign in to your tracker</Text>
      <TextInput style={input} placeholder="ID" placeholderTextColor={t.sub} autoCapitalize="none" autoCorrect={false} maxLength={256} value={id} onChangeText={setId} />
      <TextInput style={input} placeholder="Password" placeholderTextColor={t.sub} secureTextEntry autoCapitalize="none" autoCorrect={false} maxLength={256} value={password} onChangeText={setPassword} onSubmitEditing={submit} />
      {error ? <Text style={{ color: t.danger, marginBottom: 12 }}>{error}</Text> : null}
      <Btn label={busy ? "Signing in…" : "Sign in"} onPress={submit} disabled={busy} />
    </KeyboardAvoidingView>
  );
}
