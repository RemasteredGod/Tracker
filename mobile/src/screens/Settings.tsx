import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { ReactNode, useState } from "react";
import { Alert, Linking, Modal, Pressable, ScrollView, View } from "react-native";
import { Text } from "../ui/Text";
import { API_URL, AuthError, clearSession, fetchExport, listGoals, listTags } from "../api";
import { syncNow, useSyncStatus } from "../local/sync";
import { useLoad } from "../hooks";
import { wipeExportFiles } from "../exports";
import { usePrefs, type Prefs } from "../prefs";
import { useNav } from "../nav";
import { replayOnboarding } from "../onboarding";
import { HIT, LIST_BOTTOM, MIN_TAP, mono, type, useAuth, useTheme } from "../theme";

const CSV_TABLES = ["tasks", "goals", "goal_milestones", "goal_updates", "habits", "habit_logs", "journal_entries", "weekly_reviews"];

function Label({ text }: { text: string }) {
  const t = useTheme();
  return <Text accessibilityRole="header" style={{ color: t.text, fontSize: 15, fontWeight: "600", marginTop: 22, marginBottom: 4 }}>{text}</Text>;
}
function Card({ children }: { children: ReactNode }) {
  const t = useTheme();
  return <View>{children}</View>;
}
function Seg<T extends string>({ options, value, onPick, label }: { options: { v: T; label: string }[]; value: T; onPick: (v: T) => void; label: string }) {
  const t = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: "row", backgroundColor: t.card, borderRadius: 10, padding: 3 }}>
      {options.map((o) => (
        <Pressable hitSlop={HIT} key={o.v} onPress={() => onPick(o.v)} accessibilityRole="radio" accessibilityState={{ selected: value === o.v }}
          style={{ flex: 1, minHeight: 36, alignItems: "center", justifyContent: "center", paddingHorizontal: 4, borderRadius: 8, backgroundColor: value === o.v ? t.seg : "transparent" }}>
          <Text numberOfLines={1} style={{ color: value === o.v ? t.text : t.sub, fontSize: 13, fontWeight: value === o.v ? "600" : "500" }}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function Settings() {
  const t = useTheme();
  const { signOut } = useAuth();
  const nav = useNav();
  const { prefs, setPref } = usePrefs();
  const sync = useSyncStatus();
  const tags = useLoad(listTags);
  const goals = useLoad(listGoals);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const [exporting, setExporting] = useState<string | null>(null);
  const [csvPick, setCsvPick] = useState(false);
  const [lists, setLists] = useState(false);
  const [linkMsg, setLinkMsg] = useState<string | null>(null);

  const categories = [...new Map((goals.data ?? []).map((g) => [g.category, 0])).keys()].map((c) => ({ c, n: (goals.data ?? []).filter((g) => g.category === c).length }));
  const tz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "device time"; } catch { return "device time"; } })();

  function confirmSignOut() {
    Alert.alert("Log out of this device?", sync.pending ? `${sync.pending} change${sync.pending === 1 ? " is" : "s are"} not sent to the server yet and will be lost. You will need your ID and password to sign in again.` : "Data on this phone is removed. You will need your ID and password to sign in again.", [
      { text: "Cancel", style: "cancel" },
      { text: "Log out", style: "destructive", onPress: async () => { await clearSession(); signOut(); } },
    ]);
  }
  /** Download from the server, save to the app cache, open the phone share sheet. */
  async function doExport(format: "json" | "csv", table?: string) {
    setCsvPick(false);
    setExporting(format);
    // The file holds all data. Remove older ones now; the new one is removed at the next export, at sign-out and at app start.
    // (Not right after sharing: on Android the share call returns before the other app has read the file.)
    wipeExportFiles();
    try {
      const out = await fetchExport(format, table);
      const file = new File(Paths.cache, out.filename);
      if (file.exists) file.delete();
      file.create();
      file.write(out.text);
      if (!(await Sharing.isAvailableAsync())) { setSyncMsg("Sharing is not available on this device."); return; }
      await Sharing.shareAsync(file.uri, { mimeType: format === "csv" ? "text/csv" : "application/json", dialogTitle: "Export Yearlong data" });
    } catch (e) {
      if (e instanceof AuthError) { signOut(); return; }
      setSyncMsg(e instanceof Error ? e.message : "Export failed");
    } finally {
      setExporting(null);
    }
  }

  /** Open a public page of the website in the phone's browser. A failed open shows a message, never a crash. */
  async function openSite(path: "refunds" | "terms" | "privacy") {
    setLinkMsg(null);
    try { await Linking.openURL(`https://useyearlong.com/${path}`); } catch { setLinkMsg(`Could not open the page. Visit useyearlong.com/${path}`); }
  }

  const row = { minHeight: 52, flexDirection: "row", alignItems: "center", justifyContent: "space-between" } as const;
  const divider = { borderTopWidth: 1, borderColor: t.line } as const;
  const outline = { minHeight: 36, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: t.ring, alignItems: "center", justifyContent: "center" } as const;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: LIST_BOTTOM }}>
      <Text accessibilityRole="header" style={{ color: t.text, fontSize: 30, fontWeight: "700", letterSpacing: -0.3, marginTop: 4 }}>Settings</Text>

      <Label text="Appearance" />
      <Card>
        <View style={{ paddingVertical: 12, borderBottomWidth: 1, borderColor: t.line }}>
          <Text style={{ color: t.text, fontSize: 15, fontWeight: "500", marginBottom: 10 }}>Theme</Text>
          <Seg label="Theme" value={prefs.theme} onPick={(v) => setPref("theme", v)}
            options={[{ v: "dark", label: "Dark" }, { v: "light", label: "Light" }, { v: "system", label: "System" }]} />
        </View>
        <View style={{ paddingVertical: 12, borderBottomWidth: 1, borderColor: t.line }}>
          <Text style={{ color: t.text, fontSize: 15, fontWeight: "500", marginBottom: 10 }}>Layout</Text>
          <Seg<Prefs["layout"]> label="Layout" value={prefs.layout} onPick={(v) => setPref("layout", v)}
            options={[{ v: "auto", label: "Auto" }, { v: "vertical", label: "Vertical" }, { v: "horizontal", label: "Horizontal" }]} />
          <Text style={{ color: t.faint, fontSize: 12, marginTop: 8 }}>Saved on this device {"\u00b7"} Auto follows rotation</Text>
        </View>
      </Card>

      <Label text="Calendar and time" />
      <Card>
        <View style={row}>
          <Text style={{ color: t.text, fontSize: 15, fontWeight: "500" }}>Week starts on</Text>
          <View style={{ width: 150 }}><Seg label="Week starts on" value={prefs.weekStart} onPick={(v) => setPref("weekStart", v)} options={[{ v: "mon", label: "Mon" }, { v: "sun", label: "Sun" }]} /></View>
        </View>
        <Pressable onPress={() => Alert.alert("Time zone", `This phone: ${tz}.\nDates and "today" on the server follow the server's time zone setting.`)} accessibilityRole="button" style={{ ...row, ...divider }}>
          <Text style={{ color: t.text, fontSize: 15, fontWeight: "500" }}>Timezone</Text>
          <Text style={{ color: t.sub, fontSize: 14 }}>{tz}  {"\u203A"}</Text>
        </Pressable>
      </Card>

      <Label text="Organize and data" />
      <Card>
        <View style={row}>
          <View style={{ flex: 1, paddingRight: 12 }}>
            <Text style={{ color: t.text, fontSize: 15, fontWeight: "500" }}>Sync</Text>
            <Text style={{ color: t.sub, fontSize: type.small, marginTop: 4 }}>
              {!sync.online ? "Offline" : sync.syncing ? "Syncing..." : sync.limited ? "Limited sync" : sync.error ?? (sync.lastSyncAt ? `Synced ${new Date(sync.lastSyncAt).toTimeString().slice(0, 5)}` : "Not synced yet")}
              {sync.pending ? ` \u00b7 ${sync.pending} waiting` : ""}
            </Text>
          </View>
          <Pressable onPress={() => { void syncNow({ pull: true }); }} disabled={sync.syncing} accessibilityRole="button" accessibilityLabel="Sync now" style={{ ...outline, opacity: sync.syncing ? 0.5 : 1 }}>
            <Text style={{ color: t.text, fontSize: 13, fontWeight: "600" }}>{sync.syncing ? "..." : "Sync now"}</Text>
          </Pressable>
        </View>
        <Pressable onPress={() => setLists(true)} accessibilityRole="button" style={row}>
          <Text style={{ color: t.text, fontSize: 15, fontWeight: "500" }}>Tags and goal categories</Text>
          <Text style={{ color: t.sub, fontFamily: mono, fontSize: type.body }}>{tags.data?.length ?? "-"}  {"\u00b7"}  {goals.data ? categories.length : "-"}  {"\u203A"}</Text>
        </Pressable>
        <View style={{ ...row, ...divider }}>
          <Text style={{ color: t.text, fontSize: 15, fontWeight: "500" }}>Export all data</Text>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Pressable onPress={() => doExport("json")} disabled={!!exporting} accessibilityRole="button" accessibilityLabel="Export as JSON" style={{ ...outline, opacity: exporting ? 0.5 : 1 }}>
              <Text style={{ color: t.text, fontSize: 13, fontWeight: "600" }}>{exporting === "json" ? "..." : "JSON"}</Text>
            </Pressable>
            <Pressable onPress={() => setCsvPick(true)} disabled={!!exporting} accessibilityRole="button" accessibilityLabel="Export as CSV" style={{ ...outline, opacity: exporting ? 0.5 : 1 }}>
              <Text style={{ color: t.text, fontSize: 13, fontWeight: "600" }}>{exporting === "csv" ? "..." : "CSV"}</Text>
            </Pressable>
          </View>
        </View>
        <Pressable onPress={async () => { await replayOnboarding(); nav.replay(); }} accessibilityRole="button" style={{ ...row, ...divider }}>
          <Text style={{ color: t.text, fontSize: 15, fontWeight: "500" }}>Replay the intro</Text>
          <Text style={{ color: t.sub, fontSize: 14 }}>1 min  {"\u203A"}</Text>
        </Pressable>
      </Card>
      <Label text="Billing and legal" />
      <Card>
        {([["Billing and refunds", "refunds"], ["Terms of service", "terms"], ["Privacy policy", "privacy"]] as const).map(([label, path], i) => (
          <Pressable key={path} onPress={() => { void openSite(path); }} accessibilityRole="link" accessibilityLabel={label} style={i ? { ...row, ...divider } : row}>
            <Text style={{ color: t.text, fontSize: 15, fontWeight: "500" }}>{label}</Text>
            <Text style={{ color: t.sub, fontSize: 14 }}>{"\u203A"}</Text>
          </Pressable>
        ))}
      </Card>
      {linkMsg ? <Text accessibilityRole="alert" style={{ color: t.danger, fontSize: type.small, marginTop: 12 }}>{linkMsg}</Text> : null}

      {syncMsg ? <Text accessibilityRole="alert" style={{ color: t.danger, fontSize: type.small, marginTop: 12 }}>{syncMsg}</Text> : null}

      <Pressable onPress={confirmSignOut} accessibilityRole="button" style={{ marginTop: 24, minHeight: 52, borderRadius: 12, borderWidth: 1, borderColor: t.ruleStrong, backgroundColor: t.card, flexDirection: "row", alignItems: "center", justifyContent: "center" }}>
        <Text style={{ color: t.accent, fontSize: 15, fontWeight: "600" }}>Log out of this device</Text>
      </Pressable>
      <Text selectable style={{ color: t.faint, fontSize: type.tiny, textAlign: "center", marginTop: 20 }}>{API_URL}  {"\u00b7"}  Yearlong 1.0</Text>

      <Modal transparent animationType="fade" visible={csvPick} onRequestClose={() => setCsvPick(false)}>
        <Pressable style={{ flex: 1, backgroundColor: "#00000088", justifyContent: "flex-end" }} onPress={() => setCsvPick(false)} accessibilityLabel="Close">
          <View style={{ backgroundColor: t.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingVertical: 8, paddingBottom: 24 }}>
            <Text style={{ color: t.sub, fontSize: type.small, paddingHorizontal: 20, paddingVertical: 10 }}>Export one table as CSV</Text>
            {CSV_TABLES.map((tb) => (
              <Pressable key={tb} onPress={() => doExport("csv", tb)} accessibilityRole="button" style={{ minHeight: MIN_TAP, paddingHorizontal: 20, justifyContent: "center" }}>
                <Text style={{ color: t.text, fontSize: type.body }}>{tb.replace(/_/g, " ")}</Text>
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>

      <Modal transparent animationType="slide" visible={lists} onRequestClose={() => setLists(false)}>
        <Pressable style={{ flex: 1, backgroundColor: "#00000088", justifyContent: "flex-end" }} onPress={() => setLists(false)} accessibilityLabel="Close">
          <Pressable style={{ backgroundColor: t.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: "75%", paddingBottom: 24 }}>
            <ScrollView contentContainerStyle={{ padding: 20 }}>
              <Text style={{ color: t.text, fontSize: type.h2, fontWeight: "600" }}>Tags</Text>
              {(tags.data ?? []).length === 0 ? <Text style={{ color: t.sub, fontSize: type.body, marginTop: 8 }}>No tags on open tasks.</Text> : (
                <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 10 }}>
                  {(tags.data ?? []).map((x) => (
                    <View key={x.tag} style={{ backgroundColor: t.seg, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, marginRight: 8, marginBottom: 8 }}>
                      <Text style={{ color: t.text, fontFamily: mono, fontSize: type.small }}>#{x.tag} <Text style={{ color: t.sub }}>{x.count}</Text></Text>
                    </View>
                  ))}
                </View>
              )}
              <Text style={{ color: t.text, fontSize: type.h2, fontWeight: "600", marginTop: 20 }}>Goal categories</Text>
              {categories.length === 0 ? <Text style={{ color: t.sub, fontSize: type.body, marginTop: 8 }}>No goals yet.</Text> : (
                <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 10 }}>
                  {categories.map((x) => (
                    <View key={x.c} style={{ backgroundColor: t.seg, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, marginRight: 8, marginBottom: 8 }}>
                      <Text style={{ color: t.text, fontSize: type.small }}>{x.c} <Text style={{ color: t.sub, fontFamily: mono }}>{x.n}</Text></Text>
                    </View>
                  ))}
                </View>
              )}
              <Text style={{ color: t.faint, fontSize: type.small, marginTop: 12 }}>Tags come from quick-add (#tag). Categories come from your goals. Renaming and merging are not available yet.</Text>
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </ScrollView>
  );
}

