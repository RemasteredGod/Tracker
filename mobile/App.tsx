import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, BackHandler, Pressable, Text, useColorScheme, View } from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { getSession } from "./src/api";
import Goals from "./src/screens/Goals";
import Habits from "./src/screens/Habits";
import { Login } from "./src/screens/Login";
import { Settings } from "./src/screens/Settings";
import Tasks from "./src/screens/Tasks";
import Today from "./src/screens/Today";
import { AuthContext, MIN_TAP, useTheme } from "./src/theme";
import { Icon, type IconName } from "./src/ui/kit";

const TABS = [
  { key: "today", label: "Today", icon: "today", C: Today },
  { key: "tasks", label: "Tasks", icon: "tasks", C: Tasks },
  { key: "habits", label: "Habits", icon: "habits", C: Habits },
  { key: "goals", label: "Goals", icon: "goals", C: Goals },
  { key: "settings", label: "Settings", icon: "settings", C: Settings },
] as { key: string; label: string; icon: IconName; C: () => React.JSX.Element }[];
type TabKey = string;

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
        {TABS.map((x) => {
          const on = tab === x.key;
          return (
            <Pressable key={x.key} onPress={() => setTab(x.key)} accessibilityRole="tab" accessibilityLabel={x.label} accessibilityState={{ selected: on }}
              android_ripple={{ color: t.line, borderless: true }}
              style={{ flex: 1, minHeight: 60, paddingTop: 8, paddingBottom: 6, alignItems: "center", justifyContent: "center" }}>
              <View style={{ width: 56, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: on ? t.accentSoft : "transparent" }}>
                <Icon name={x.icon} color={on ? t.accent : t.sub} size={20} />
              </View>
              <Text style={{ fontSize: 11, marginTop: 2, color: on ? t.accent : t.sub, fontWeight: on ? "700" : "500" }}>{x.label}</Text>
            </Pressable>
          );
        })}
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
        <StatusBar style={useColorScheme() === "light" ? "dark" : "light"} />
        {!ready ? <ActivityIndicator color={t.accent} size="large" style={{ marginTop: 48 }} />
          : signedIn ? <Main /> : <Login onDone={() => setSignedIn(true)} />}
      </View>
    </AuthContext.Provider>
  );
}

export default function App() {
  return <SafeAreaProvider><Root /></SafeAreaProvider>;
}
