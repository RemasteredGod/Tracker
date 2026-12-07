import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, BackHandler, Pressable, Text, View } from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { getSession } from "./src/api";
import Goals from "./src/screens/Goals";
import Habits from "./src/screens/Habits";
import { Login } from "./src/screens/Login";
import { Settings } from "./src/screens/Settings";
import Tasks from "./src/screens/Tasks";
import Today from "./src/screens/Today";
import { AuthContext, useTheme } from "./src/theme";

const TABS = [
  { key: "today", label: "Today", C: Today },
  { key: "tasks", label: "Tasks", C: Tasks },
  { key: "habits", label: "Habits", C: Habits },
  { key: "goals", label: "Goals", C: Goals },
  { key: "settings", label: "Settings", C: Settings },
] as const;
type TabKey = (typeof TABS)[number]["key"];

function Main() {
  const t = useTheme();
  const inset = useSafeAreaInsets();
  const [tab, setTab] = useState<TabKey>("today");
  const Active = TABS.find((x) => x.key === tab)!.C;

  // Back goes to Today first, then leaves the app.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (tab === "today") return false;
      setTab("today");
      return true;
    });
    return () => sub.remove();
  }, [tab]);

  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }}><Active key={tab} /></View>
      <View style={{ flexDirection: "row", backgroundColor: t.card, borderTopWidth: 1, borderColor: t.line, paddingBottom: inset.bottom }}>
        {TABS.map((x) => (
          <Pressable key={x.key} onPress={() => setTab(x.key)} accessibilityRole="tab" accessibilityState={{ selected: tab === x.key }}
            style={{ flex: 1, paddingVertical: 14, alignItems: "center" }}>
            <Text style={{ fontSize: 12, color: tab === x.key ? t.accent : t.sub, fontWeight: tab === x.key ? "700" : "400" }}>{x.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function Root() {
  const t = useTheme();
  const inset = useSafeAreaInsets();
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    getSession().catch(() => null).then((v) => { setSignedIn(!!v); setReady(true); });
  }, []);
  const signOut = useCallback(() => setSignedIn(false), []);
  const ctx = useMemo(() => ({ signOut }), [signOut]);

  return (
    <AuthContext.Provider value={ctx}>
      <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: inset.top }}>
        <StatusBar style="auto" />
        {!ready ? <ActivityIndicator style={{ marginTop: 48 }} />
          : signedIn ? <Main /> : <Login onDone={() => setSignedIn(true)} />}
      </View>
    </AuthContext.Provider>
  );
}

export default function App() {
  return <SafeAreaProvider><Root /></SafeAreaProvider>;
}
