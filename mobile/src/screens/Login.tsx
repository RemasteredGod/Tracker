import { ComponentRef, useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Pressable, ScrollView, View } from "react-native";
import { Text, TextInput } from "../ui/Text";
import { ApiError, login } from "../api";
import { HIT, MIN_TAP, mono, type, useTheme } from "../theme";
import { Icon } from "../ui/kit";

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export function Login({ onDone }: { onDone: () => void }) {
  const t = useTheme();
  const pw = useRef<ComponentRef<typeof TextInput>>(null);
  const [id, setId] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [remember, setRemember] = useState(true);
  const [focus, setFocus] = useState<"id" | "pw" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Lockout from the server: seconds left, and the total it started from (for the fill bar).
  const [wait, setWait] = useState(0);
  const [waitTotal, setWaitTotal] = useState(0);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  async function submit() {
    if (busy || wait > 0) return;
    if (!id.trim() || !password) return setError("Enter your ID and password.");
    setBusy(true);
    setError(null);
    try {
      await login(id.trim(), password, remember);
      setPassword("");
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sign-in failed");
      if (e instanceof ApiError && e.retryAfter) { setWait(e.retryAfter); setWaitTotal(e.retryAfter); }
      // Keep what was typed after a network failure; clear it only when the server said the password was wrong.
      if (e instanceof ApiError) setPassword("");
    } finally {
      setBusy(false);
    }
  }

  const locked = wait > 0;
  const field = (on: boolean, bad = false) => ({
    borderWidth: 1, borderColor: bad ? t.warn : on ? t.accent : t.line, backgroundColor: t.card, color: t.text,
    borderRadius: 14, paddingHorizontal: 14, minHeight: 52, fontSize: type.body,
  }) as const;
  const label = { color: t.sub, fontSize: type.small, marginBottom: 8, marginTop: 16 } as const;

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior="padding">
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 24 }} keyboardShouldPersistTaps="handled">
        <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: t.accent, alignItems: "center", justifyContent: "center", marginBottom: 28 }}>
          <Icon name="check" color={t.onAccent} size={24} />
        </View>
        <Text accessibilityRole="header" style={{ fontSize: type.title, fontWeight: "700", color: t.text, letterSpacing: -0.3 }}>Sign in to Reachify</Text>
        <Text style={{ color: t.sub, fontSize: type.body, marginTop: 8 }}>Your tasks, calendar and goals on every device.</Text>

        {error ? (
          <View accessibilityRole="alert" style={{ flexDirection: "row", borderWidth: 1, borderColor: t.warn + "55", backgroundColor: t.warnSoft, borderRadius: 14, padding: 14, marginTop: 28 }}>
            <View style={{ marginRight: 12, marginTop: 2 }}><Icon name={locked ? "alert" : "circlealert"} color={t.warn} size={20} /></View>
            <Text style={{ color: t.warn, fontSize: type.body, flex: 1 }}>{locked ? `${error.replace(/\.$/, "")}. Try again in a few seconds.` : error}</Text>
          </View>
        ) : null}

        <Text style={label}>ID</Text>
        <TextInput style={field(focus === "id")} autoCapitalize="none" autoCorrect={false} maxLength={256} value={id} onChangeText={setId}
          onFocus={() => setFocus("id")} onBlur={() => setFocus(null)} returnKeyType="next" onSubmitEditing={() => pw.current?.focus()}
          accessibilityLabel="ID" selectionColor={t.accent} />

        <Text style={label}>Password</Text>
        <View>
          <TextInput ref={pw} style={{ ...field(focus === "pw", !!error), paddingRight: 64 }} secureTextEntry={!show} autoCapitalize="none" autoCorrect={false} maxLength={256}
            value={password} onChangeText={setPassword} onFocus={() => setFocus("pw")} onBlur={() => setFocus(null)}
            returnKeyType="go" onSubmitEditing={submit} accessibilityLabel="Password" selectionColor={t.accent} />
          <Pressable hitSlop={HIT} onPress={() => setShow((s) => !s)} accessibilityRole="button" accessibilityLabel={show ? "Hide password" : "Show password"}
            style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: 64, alignItems: "center", justifyContent: "center" }}>
            <Icon name={show ? "eyeoff" : "eye"} color={t.sub} size={22} />
          </Pressable>
        </View>
        {error ? <Text style={{ color: t.sub, fontSize: type.small, marginTop: 8 }}>Each wrong try adds a short wait.</Text> : null}

        <Pressable hitSlop={HIT} onPress={() => setRemember((r) => !r)} accessibilityRole="checkbox" accessibilityState={{ checked: remember }} accessibilityLabel="Remember me"
          style={{ flexDirection: "row", alignItems: "center", minHeight: MIN_TAP, marginTop: 20 }}>
          <View style={{ width: 20, height: 20, borderRadius: 5, backgroundColor: remember ? t.accent : "transparent", borderWidth: remember ? 0 : 1.5, borderColor: t.faint, alignItems: "center", justifyContent: "center" }}>
            {remember ? <Icon name="check" color={t.onAccent} size={14} /> : null}
          </View>
          <View style={{ marginLeft: 14, flex: 1 }}>
            <Text style={{ color: t.text, fontSize: type.body }}>Remember me</Text>
            <Text style={{ color: t.sub, fontSize: type.small }}>Stay signed in on this device for 30 days</Text>
          </View>
        </Pressable>

        <Pressable onPress={submit} disabled={busy || locked} accessibilityRole="button" accessibilityLabel={locked ? `Sign in, wait ${clock(wait)}` : "Sign in"}
          accessibilityState={{ disabled: busy || locked }}
          style={{ marginTop: 20, minHeight: 50, borderRadius: 14, overflow: "hidden", backgroundColor: locked ? t.line : t.accent, alignItems: "center", justifyContent: "center", flexDirection: "row", opacity: busy ? 0.7 : 1 }}>
          {locked ? <View style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${(100 * (waitTotal - wait)) / Math.max(1, waitTotal)}%`, backgroundColor: t.warnSoft, opacity: 1 }} /> : null}
          {locked ? <Text style={{ color: t.sub, fontFamily: mono, fontSize: type.body, marginRight: 8 }}>{clock(wait)}</Text> : null}
          <Text style={{ color: locked ? t.sub : t.onAccent, fontWeight: "700", fontSize: type.body }}>{busy ? "Signing in..." : "Sign in"}</Text>
        </Pressable>

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", marginTop: 64 }}>
          <Icon name="lock" color={t.faint} size={14} />
          <Text style={{ color: t.faint, fontSize: type.small, marginLeft: 8 }}>Private, single-user app</Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
