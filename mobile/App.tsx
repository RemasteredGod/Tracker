import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from "@expo-google-fonts/inter";
import { AnekLatin_400Regular, AnekLatin_500Medium, AnekLatin_600SemiBold, AnekLatin_700Bold } from "@expo-google-fonts/anek-latin";
import { useFonts } from "expo-font";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useState } from "react";
import { BackHandler, Pressable, View } from "react-native";
import { setAnekOk, Text } from "./src/ui/Text";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { getSession } from "./src/api";
import { wipeExportFiles } from "./src/exports";
import { onAuthLost, startSync } from "./src/local/sync";
import { NavContext, type Route } from "./src/nav";
import Calendar from "./src/screens/Calendar";
import { GoalDetail } from "./src/screens/GoalDetail";
import Progress, { type ProgressSection } from "./src/screens/Progress";
import { PushedHeader } from "./src/screens/Pushed";
import { Login } from "./src/screens/Login";
import { Settings } from "./src/screens/Settings";
import { Onboarding } from "./src/screens/Onboarding";
import { isOnboarded } from "./src/onboarding";
import { Capture } from "./src/ui/Capture";
import Tasks from "./src/screens/Tasks";
import Today from "./src/screens/Today";
import { PrefsProvider } from "./src/prefs";
import { AuthContext, useAuth, useBandColor, useIsLight, useTheme } from "./src/theme";
import { ScreenBoundary } from "./src/ui/ScreenBoundary";
import { Icon, type IconName } from "./src/ui/kit";
import { SyncBanner } from "./src/ui/SyncBanner";

SplashScreen.preventAutoHideAsync().catch(() => {});

const TABS = [
  { key: "today", label: "Today", icon: "sunrise", C: Today },
  { key: "tasks", label: "Tasks", icon: "tasks", C: Tasks },
  { key: "calendar", label: "Calendar", icon: "calendar", C: Calendar },
  { key: "progress", label: "Progress", icon: "progress" },
] as { key: string; label: string; icon: IconName; C?: () => React.JSX.Element }[];
type TabKey = string;

function Main({ onReplay }: { onReplay: () => void }) {
  const t = useTheme();
  const inset = useSafeAreaInsets();
  const [tab, setTab] = useState<TabKey>("today");
  const [section, setSection] = useState<ProgressSection>("goals");
  const [capturing, setCapturing] = useState(false);
  const [stack, setStack] = useState<Route[]>([]);
  // Bumped when a pushed screen closes, so the tab under it loads again and shows what changed (goal %, status).
  const [rev, setRev] = useState(0);
  const top = stack.at(-1);
  const nav = useMemo(() => ({
    push: (r: Route) => setStack((s) => [...s, r]),
    pop: () => { setStack((s) => s.slice(0, -1)); setRev((r) => r + 1); },
    // "goals" / "habits" / "review" are Progress sections.
    goTab: (key: string) => { setStack([]); if (key === "goals" || key === "habits" || key === "review") { setSection(key); setTab("progress"); } else setTab(key); },
    capture: () => setCapturing(true),
    replay: onReplay,
  }), [onReplay]);

  // Sync with the server while signed in: now, when the network returns, when the app comes forward, and after edits.
  const { signOut } = useAuth();
  useEffect(() => { onAuthLost(signOut); return startSync(); }, [signOut]);

  // Back closes a pushed screen, then goes to Today, then leaves the app.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (stack.length) { nav.pop(); return true; }
      if (tab === "today") return false;
      setTab("today");
      return true;
    });
    return () => sub.remove();
  }, [tab, stack, nav]);

  const Active = TABS.find((x) => x.key === tab)?.C;
  const tabBtn = (x: (typeof TABS)[number]) => {
    const on = !top && tab === x.key; // pushed screens (Settings, Goal) light no tab, as in the design
    return (
      <Pressable key={x.key} onPress={() => { setStack([]); setTab(x.key); }} accessibilityRole="tab" accessibilityLabel={x.label} accessibilityState={{ selected: on }}
        style={{ flex: 1, height: 64, alignItems: "center", justifyContent: "center", gap: 3 }}>
        <Icon name={x.icon} color={on ? t.accent : t.faint} size={22} />
        <Text style={{ fontSize: 11, color: on ? t.accent : t.faint, fontWeight: on ? "600" : "500" }}>{x.label}</Text>
      </Pressable>
    );
  };

  // The active tab stays mounted (hidden) under a pushed screen, so its data survives.
  return (
    <NavContext.Provider value={nav}>
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }}>
        <View style={{ flex: 1, display: top ? "none" : "flex" }}>
          <ScreenBoundary key={`${tab}-${rev}`}>
            {Active ? <Active /> : <Progress section={section} onSection={setSection} />}
          </ScreenBoundary>
        </View>
        {top?.name === "goal" ? <ScreenBoundary key={`goal-${top.id}`}><GoalDetail id={top.id} /></ScreenBoundary> : null}
        {top?.name === "settings" ? <View style={{ flex: 1 }}><PushedHeader back="Today" /><ScreenBoundary key="settings"><Settings /></ScreenBoundary></View> : null}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: t.nav, borderTopWidth: 1, borderColor: t.seg, paddingBottom: Math.max(inset.bottom, 8) }}>
        {tabBtn(TABS[0])}
        {tabBtn(TABS[1])}
        <View style={{ flex: 1, alignItems: "center" }}>
          <Pressable onPress={() => setCapturing(true)} accessibilityRole="button" accessibilityLabel="Capture a task"
            style={{ width: 52, height: 52, marginTop: -10, borderRadius: 16, backgroundColor: t.accent, alignItems: "center", justifyContent: "center", elevation: 6, shadowColor: "#000", shadowOpacity: 0.45, shadowRadius: 18, shadowOffset: { width: 0, height: 6 } }}>
            <Icon name="plus" color={t.onAccent} size={24} />
          </Pressable>
        </View>
        {tabBtn(TABS[2])}
        {tabBtn(TABS[3])}
      </View>
      <Capture open={capturing} onClose={() => setCapturing(false)} />
    </View>
    </NavContext.Provider>
  );
}
function Root() {
  const t = useTheme();
  const inset = useSafeAreaInsets();
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [onboarded, setOnboarded] = useState(true);
  const band = useBandColor();
  // The splash stays up until the fonts load, so text never flashes in the system font. A font error also lifts it (system font is the fallback).
  const [fonts, fontError] = useFonts({ AnekLatin_400Regular, AnekLatin_500Medium, AnekLatin_600SemiBold, AnekLatin_700Bold, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold });
  const fontsDone = fonts || !!fontError;
  // If any font file failed, text falls back to Inter (also loaded, or the system font if that failed too).
  setAnekOk(!fontError);
  useEffect(() => {
    if (fontsDone && ready) SplashScreen.hideAsync().catch(() => {});
  }, [fontsDone, ready]);
  useEffect(() => {
    wipeExportFiles();
    getSession().catch(() => null).then(async (v) => { setOnboarded(await isOnboarded()); setSignedIn(!!v); setReady(true); });
  }, []);
  const signOut = useCallback(() => setSignedIn(false), []);
  const ctx = useMemo(() => ({ signOut }), [signOut]);

  return (
    <AuthContext.Provider value={ctx}>
      <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: inset.top }}>
        <StatusBar style={useIsLight() ? "dark" : "light"} />
        {!ready || !fontsDone ? null
          : signedIn ? !onboarded ? <Onboarding onDone={() => setOnboarded(true)} /> : <ScreenBoundary><Main onReplay={() => setOnboarded(false)} /></ScreenBoundary> : <Login onDone={() => setSignedIn(true)} />}
      </View>
    </AuthContext.Provider>
  );
}

export default function App() {
  return <SafeAreaProvider><PrefsProvider><Root /></PrefsProvider></SafeAreaProvider>;
}


