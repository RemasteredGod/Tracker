import { ComponentRef, useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Pressable, ScrollView, View } from "react-native";
import { Text, TextInput } from "../ui/Text";
import { ApiError, login } from "../api";
import { HIT, useTheme, useTopBand } from "../theme";
import { Diamond, Icon } from "../ui/kit";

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
  const field = (border: string, w = 1) => ({ flexDirection: "row", alignItems: "center", height: 50, backgroundColor: t.card, borderWidth: w, borderColor: border, borderRadius: 12 }) as const;
  const input = { flex: 1, minWidth: 0, height: 50, paddingHorizontal: 14, color: t.text, fontSize: 16 } as const;
  const label = { color: t.sub, fontSize: 14, fontWeight: "600", marginBottom: 6 } as const;
  useTopBand(t.accent);

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior="padding">
      <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <View style={{ height: 300, backgroundColor: t.accent, paddingHorizontal: 24, paddingBottom: 28, justifyContent: "flex-end", gap: 14 }}>
          <Diamond size={48} fill={t.onTurmeric} />
          <View style={{ gap: 4 }}>
            <Text accessibilityRole="header" style={{ fontSize: 40, fontWeight: "700", letterSpacing: -0.4, lineHeight: 41, color: t.onAccent }}>Yearlong</Text>
            <Text style={{ fontSize: 16, fontWeight: "500", color: t.onMadderMuted }}>Your day in one place: tasks, calendar, habits and goals.</Text>
          </View>
        </View>

        <View style={{ paddingTop: 28, paddingHorizontal: 24, gap: 16 }}>
          {error ? (
            <View accessibilityRole="alert" style={{ flexDirection: "row", alignItems: "flex-start", gap: 10, padding: 12, borderRadius: 12, backgroundColor: "#E5603F1F", borderWidth: 1, borderColor: "#E5603F73" }}>
              <Icon name={locked ? "alert" : "circlealert"} color={t.madderLight} size={18} />
              <Text style={{ flex: 1, color: t.madderLight, fontSize: 14 }}>{locked || /match|wrong|invalid/i.test(error) ? "That ID and password don\u2019t match. Each wrong try adds a short wait." : error}</Text>
            </View>
          ) : null}

          <View>
            <Text style={label}>ID</Text>
            <View style={field(focus === "id" ? t.accent : t.ruleStrong)}>
              <TextInput style={input} autoCapitalize="none" autoCorrect={false} maxLength={256} value={id} onChangeText={setId}
                onFocus={() => setFocus("id")} onBlur={() => setFocus(null)} returnKeyType="next" onSubmitEditing={() => pw.current?.focus()}
                accessibilityLabel="ID" selectionColor={t.accent} />
            </View>
          </View>

          <View>
            <Text style={label}>Password</Text>
            <View style={field(focus === "pw" ? t.turmeric : error ? t.accent : t.ruleStrong, focus === "pw" || error ? 1.5 : 1)}>
              <TextInput ref={pw} style={input} secureTextEntry={!show} autoCapitalize="none" autoCorrect={false} maxLength={256}
                value={password} onChangeText={setPassword} onFocus={() => setFocus("pw")} onBlur={() => setFocus(null)}
                returnKeyType="go" onSubmitEditing={submit} accessibilityLabel="Password" selectionColor={t.accent} />
              <Pressable hitSlop={HIT} onPress={() => setShow((s) => !s)} accessibilityRole="button" accessibilityLabel={show ? "Hide password" : "Show password"}
                style={{ width: 44, height: 42, marginRight: 4, borderRadius: 9, alignItems: "center", justifyContent: "center" }}>
                <Icon name={show ? "eyeoff" : "eye"} color={t.faint} size={19} />
              </Pressable>
            </View>
          </View>

          <Pressable onPress={() => setRemember((r) => !r)} accessibilityRole="checkbox" accessibilityState={{ checked: remember }} accessibilityLabel="Remember this device"
            style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 }}>
            <View style={{ width: 20, height: 20, borderRadius: 4, backgroundColor: remember ? t.accent : "transparent", borderWidth: remember ? 0 : 1.5, borderColor: t.faint, alignItems: "center", justifyContent: "center" }}>
              {remember ? <Icon name="check" color={t.onAccent} size={14} /> : null}
            </View>
            <View>
              <Text style={{ color: t.text, fontSize: 15, fontWeight: "500" }}>Remember this device</Text>
              <Text style={{ color: t.faint, fontSize: 13 }}>Stay signed in for 30 days</Text>
            </View>
          </Pressable>

          <Pressable onPress={submit} disabled={busy || locked} accessibilityRole="button" accessibilityLabel={locked ? `Sign in, wait ${clock(wait)}` : "Sign in"}
            accessibilityState={{ disabled: busy || locked }}
            style={{ height: 54, borderRadius: 14, overflow: "hidden", backgroundColor: locked ? t.card : t.accent, borderWidth: locked ? 1 : 0, borderColor: t.ring, alignItems: "center", justifyContent: "center", flexDirection: "row", opacity: busy ? 0.7 : 1 }}>
            {locked ? <View style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${(100 * (waitTotal - wait)) / Math.max(1, waitTotal)}%`, backgroundColor: "#E5603F2E" }} /> : null}
            {locked ? <Text style={{ color: t.text, fontSize: 17, marginRight: 10 }}>{clock(wait)}</Text> : null}
            <Text style={{ color: locked ? t.sub : t.onAccent, fontWeight: "700", fontSize: 17 }}>{busy ? "Signing in..." : "Sign in"}</Text>
          </Pressable>
        </View>

        <View style={{ flex: 1, minHeight: 60, justifyContent: "flex-end", alignItems: "center", paddingBottom: 30 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Icon name="lock" color={t.faint} size={13} />
            <Text style={{ color: t.faint, fontSize: 13 }}>Private, single-user app</Text>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

