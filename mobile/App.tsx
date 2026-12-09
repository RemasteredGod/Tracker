import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from "@expo-google-fonts/inter";
import { JetBrainsMono_400Regular, JetBrainsMono_500Medium } from "@expo-google-fonts/jetbrains-mono";
import { useFonts } from "expo-font";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useState } from "react";
import { BackHandler, Pressable, View } from "react-native";
import { Text } from "./src/ui/Text";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { getSession } from "./src/api";
import { wipeExportFiles } from "./src/exports";
import { onAuthLost, startSync } from "./src/local/sync";
import { NavContext, type Route } from "./src/nav";
import Calendar from "./src/screens/Calendar";
import Goals from "./src/screens/Goals";
import Habits from "./src/screens/Habits";
import { GoalDetail } from "./src/screens/GoalDetail";
import { Growth } from "./src/screens/Growth";
import { PushedHeader } from "./src/screens/Pushed";
import { Login } from "./src/screens/Login";
import { Settings } from "./src/screens/Settings";
import Tasks from "./src/screens/Tasks";
import Today from "./src/screens/Today";
import { PrefsProvider } from "./src/prefs";
import { AuthContext, MIN_TAP, useAuth, useIsLight, useTheme } from "./src/theme";
import { ScreenBoundary } from "./src/ui/ScreenBoundary";
import { Icon, type IconName } from "./src/ui/kit";
import { SyncBanner } from "./src/ui/SyncBanner";

SplashScreen.preventAutoHideAsync().catch(() => {});

const TABS = [
  { key: "today", label: "Dashboard", icon: "dashboard", C: Today },
  { key: "tasks", label: "Tasks", icon: "tasks", C: Tasks },
  { key: "calendar", label: "Calendar", icon: "calendar", C: Calendar },
  { key: "goals", label: "Goals", icon: "goals", C: Goals },
  { key: "habits", label: "Tracker", icon: "tracker", C: Habits },
] as { key: string; label: string; icon: IconName; C: () => React.JSX.Element }[];
type TabKey = string;

function Main() {
  const t = useTheme();
  const inset = useSafeAreaInsets();
  const [tab, setTab] = useState<TabKey>("today");
  const [stack, setStack] = useState<Route[]>([]);
  // Bumped when a pushed screen closes, so the tab under it loads again and shows what changed (goal %, status).
  const [rev, setRev] = useState(0);
  const Active = TABS.find((x) => x.key === tab)!.C;
  const top = stack.at(-1);
  const nav = useMemo(() => ({ push: (r: Route) => setStack((s) => [...s, r]), pop: () => { setStack((s) => s.slice(0, -1)); setRev((r) => r + 1); }, goTab: (key: string) => { setStack([]); setTab(key); } }), []);

  // Sync with the server while signed in: now, when the network returns, when the app comes forward, and after edits.
  const { signOut } = useAuth();
  useEffect(() => { onAuthLost(signOut); return startSync(); }, [signOut]);

  // Back closes a pushed screen, then goes to Dashboard, then leaves the app.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (stack.length) { nav.pop(); return true; }
      if (tab === "today") return false;
      setTab("today");
      return true;
    });
    return () => sub.remove();
  }, [tab, stack, nav]);

  // The active tab stays mounted (hidden) under a pushed screen, so its data survives.
  return (
    <NavContext.Provider value={nav}>
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }}>
        <View style={{ flex: 1, display: top ? "none" : "flex" }}><ScreenBoundary key={`${tab}-${rev}`}><Active /></ScreenBoundary></View>
        {top?.name === "growth" ? <ScreenBoundary key="growth"><Growth /></ScreenBoundary> : null}
        {top?.name === "goal" ? <ScreenBoundary key={`goal-${top.id}`}><GoalDetail id={top.id} /></ScreenBoundary> : null}
        {top?.name === "settings" ? <View style={{ flex: 1 }}><PushedHeader /><ScreenBoundary key="settings"><Settings /></ScreenBoundary></View> : null}
      </View>
      <View style={{ flexDirection: "row", backgroundColor: t.nav, borderTopWidth: 1, borderColor: t.line, paddingBottom: inset.bottom }}>
        {TABS.map((x) => {
          const on = tab === x.key;
          return (
            <Pressable key={x.key} onPress={() => { setStack([]); setTab(x.key); }} accessibilityRole="tab" accessibilityLabel={x.label} accessibilityState={{ selected: on }}
              android_ripple={{ color: t.line, borderless: true }}
              style={{ flex: 1, minHeight: 60, paddingTop: 8, paddingBottom: 6, alignItems: "center", justifyContent: "center" }}>
              <View style={{ width: 56, height: 28, alignItems: "center", justifyContent: "center" }}>
                <Icon name={x.icon} color={on ? t.accent : t.sub} size={20} />
              </View>
              <Text style={{ fontSize: 11, marginTop: 2, color: on ? t.accent : t.sub, fontWeight: on ? "700" : "500" }}>{x.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
    </NavContext.Provider>
  );
}

function Root() {
  const t = useTheme();
  const inset = useSafeAreaInsets();
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  // The splash stays up until the fonts load, so text never flashes in the system font. A font error also lifts it (system font is the fallback).
  const [fonts, fontError] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, JetBrainsMono_400Regular, JetBrainsMono_500Medium });
  const fontsDone = fonts || !!fontError;
  useEffect(() => {
    if (fontsDone && ready) SplashScreen.hideAsync().catch(() => {});
  }, [fontsDone, ready]);
  useEffect(() => {
    wipeExportFiles();
    getSession().catch(() => null).then((v) => { setSignedIn(!!v); setReady(true); });
  }, []);
  const signOut = useCallback(() => setSignedIn(false), []);
  const ctx = useMemo(() => ({ signOut }), [signOut]);

  return (
    <AuthContext.Provider value={ctx}>
      <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: inset.top }}>
        <StatusBar style={useIsLight() ? "dark" : "light"} />
        {!ready || !fontsDone ? null
          : signedIn ? <ScreenBoundary><Main /></ScreenBoundary> : <Login onDone={() => setSignedIn(true)} />}
      </View>
    </AuthContext.Provider>
  );
}

export default function App() {
  return <SafeAreaProvider><PrefsProvider><Root /></PrefsProvider></SafeAreaProvider>;
}
