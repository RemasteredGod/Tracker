import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { ReactNode, useEffect, useState } from "react";
import { Alert, Modal, Pressable, ScrollView, View } from "react-native";
import { Text } from "../ui/Text";
import { API_URL, AuthError, clearSession, fetchExport, getCalendar, listGoals, listTags, refreshCalendar } from "../api";
import { useAct, useLoad } from "../hooks";
import { wipeExportFiles } from "../exports";
import { usePrefs, type Prefs } from "../prefs";
import { HIT, LIST_BOTTOM, MIN_TAP, mono, type, useAuth, useTheme } from "../theme";
import { toast } from "../ui/kit";

const CSV_TABLES = ["tasks", "goals", "goal_milestones", "goal_updates", "habits", "habit_logs", "journal_entries", "weekly_reviews"];
const localISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

function Label({ text }: { text: string }) {
  const t = useTheme();
  return <Text style={{ color: t.faint, fontFamily: mono, fontSize: 11, fontWeight: "500", letterSpacing: 0.8, marginTop: 24, marginBottom: 10, marginLeft: 4 }}>{text}</Text>;
}
function Card({ children }: { children: ReactNode }) {
  const t = useTheme();
  return <View style={{ backgroundColor: t.card, borderWidth: 1, borderColor: t.line, borderRadius: 18, overflow: "hidden" }}>{children}</View>;
}
function Seg<T extends string>({ options, value, onPick, label }: { options: { v: T; label: string }[]; value: T; onPick: (v: T) => void; label: string }) {
  const t = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: "row", backgroundColor: t.segTrack, borderRadius: 14, padding: 4 }}>
      {options.map((o) => (
        <Pressable hitSlop={HIT} key={o.v} onPress={() => onPick(o.v)} accessibilityRole="radio" accessibilityState={{ selected: value === o.v }}
          style={{ flex: 1, minHeight: 48, alignItems: "center", justifyContent: "center", paddingHorizontal: 4, borderRadius: 10, backgroundColor: value === o.v ? t.seg : "transparent" }}>
          <Text numberOfLines={1} style={{ color: value === o.v ? t.text : t.sub, fontSize: 14, fontWeight: "500" }}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function Settings() {
  const t = useTheme();
  const { signOut } = useAuth();
  const { prefs, setPref } = usePrefs();
  const act = useAct();
  const cal = useLoad(() => getCalendar(localISO(), localISO()));
  const tags = useLoad(listTags);
  const goals = useLoad(listGoals);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [exporting, setExporting] = useState<string | null>(null);
  const [csvPick, setCsvPick] = useState(false);
  const [lists, setLists] = useState(false);

  // The calendar check gives up after 8 s: "Could not check" and a Retry button, not "Checking..." forever.
  const [calSlow, setCalSlow] = useState(false);
  useEffect(() => {
    if (!cal.loading) { setCalSlow(false); return; }
    const id = setTimeout(() => setCalSlow(true), 8000);
    return () => clearTimeout(id);
  }, [cal.loading]);
  const status = cal.data?.calendar;
  const calFailed = !status && (!!cal.error || calSlow);
  const categories = [...new Map((goals.data ?? []).map((g) => [g.category, 0])).keys()].map((c) => ({ c, n: (goals.data ?? []).filter((g) => g.category === c).length }));
  const tz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "device time"; } catch { return "device time"; } })();

  function confirmSignOut() {
    Alert.alert("Log out of this device?", "You will need your ID and password to sign in again.", [
      { text: "Cancel", style: "cancel" },
      { text: "Log out", style: "destructive", onPress: async () => { await clearSession(); signOut(); } },
    ]);
  }
  async function syncNow() {
    setRefreshing(true);
    const e = await act(() => refreshCalendar());
    setRefreshing(false);
    setSyncMsg(e);
    if (!e) { toast("Calendar refreshed"); cal.reload(); }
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
      await Sharing.shareAsync(file.uri, { mimeType: format === "csv" ? "text/csv" : "application/json", dialogTitle: "Export Reachify data" });
    } catch (e) {
      if (e instanceof AuthError) { signOut(); return; }
      setSyncMsg(e instanceof Error ? e.message : "Export failed");
    } finally {
      setExporting(null);
    }
  }

  const row = { minHeight: 52, paddingHorizontal: 18, flexDirection: "row", alignItems: "center", justifyContent: "space-between" } as const;
  const divider = { borderTopWidth: 1, borderColor: t.divider } as const;
  const outline = { minHeight: 48, paddingHorizontal: 18, borderRadius: 12, borderWidth: 1, borderColor: t.line, alignItems: "center", justifyContent: "center" } as const;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: LIST_BOTTOM }}>
      <Text accessibilityRole="header" style={{ color: t.text, fontSize: type.title, fontWeight: "700", letterSpacing: -0.3, marginTop: 8 }}>Settings</Text>

      <Label text="APPEARANCE" />
      <Card>
        <View style={{ padding: 18 }}>
          <Text style={{ color: t.text, fontSize: 16, fontWeight: "500", marginBottom: 12 }}>Theme</Text>
          <Seg label="Theme" value={prefs.theme} onPick={(v) => setPref("theme", v)}
            options={[{ v: "dark", label: "Dark" }, { v: "light", label: "Light" }, { v: "system", label: "System" }]} />
        </View>
        <View style={{ padding: 18, ...divider }}>
          <Text style={{ color: t.text, fontSize: 16, fontWeight: "500", marginBottom: 12 }}>Layout</Text>
          <Seg<Prefs["layout"]> label="Layout" value={prefs.layout} onPick={(v) => setPref("layout", v)}
            options={[{ v: "auto", label: "Auto" }, { v: "vertical", label: "Vertical" }, { v: "horizontal", label: "Horizontal" }]} />
          <Text style={{ color: t.faint, fontSize: 12, marginTop: 8 }}>Saved on this device {"\u00b7"} Auto follows rotation</Text>
        </View>
      </Card>

      <Label text="CALENDAR AND TIME" />
      <Card>
        <View style={row}>
          <Text style={{ color: t.text, fontSize: 16, fontWeight: "500" }}>Week starts on</Text>
          <View style={{ width: 150 }}><Seg label="Week starts on" value={prefs.weekStart} onPick={(v) => setPref("weekStart", v)} options={[{ v: "mon", label: "Mon" }, { v: "sun", label: "Sun" }]} /></View>
        </View>
        <Pressable onPress={() => Alert.alert("Time zone", `This phone: ${tz}.\nDates and "today" on the server follow the server's time zone setting.`)} accessibilityRole="button" style={{ ...row, ...divider }}>
          <Text style={{ color: t.text, fontSize: 16, fontWeight: "500" }}>Timezone</Text>
          <Text style={{ color: t.sub, fontFamily: mono, fontSize: type.body }}>{tz}  {"\u203A"}</Text>
        </Pressable>
        <View style={{ ...row, ...divider }}>
          <View style={{ flex: 1, paddingRight: 12 }}>
            <Text style={{ color: t.text, fontSize: 16, fontWeight: "500" }}>Google Calendar</Text>
            <View style={{ flexDirection: "row", alignItems: "center", marginTop: 4 }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, marginRight: 8, backgroundColor: status?.configured && !status.error ? t.accent : t.faint }} />
              <Text style={{ color: t.sub, fontSize: type.small, flexShrink: 1 }}>
                {!status ? (calFailed ? "Could not check" : "Checking...") : !status.configured ? "Not connected" : status.error ?? `Read-only \u00b7 synced ${status.syncedMinutesAgo ?? 0} min ago`}
              </Text>
            </View>
          </View>
          {calFailed ? (
            <Pressable onPress={() => { setCalSlow(false); cal.reload(); }} accessibilityRole="button" accessibilityLabel="Retry calendar check" style={{ ...outline, marginRight: 8 }}>
              <Text style={{ color: t.text, fontSize: 14, fontWeight: "600" }}>Retry</Text>
            </Pressable>
          ) : null}
          <Pressable onPress={syncNow} disabled={refreshing || status?.configured === false} accessibilityRole="button" accessibilityLabel="Refresh Google Calendar" style={{ ...outline, opacity: refreshing || status?.configured === false ? 0.5 : 1 }}>
            <Text style={{ color: t.text, fontSize: 17 }}>{refreshing ? "..." : "Refresh"}</Text>
          </Pressable>
        </View>
      </Card>

      <Label text="ORGANIZE AND DATA" />
      <Card>
        <Pressable onPress={() => setLists(true)} accessibilityRole="button" style={row}>
          <Text style={{ color: t.text, fontSize: 16, fontWeight: "500" }}>Tags and goal categories</Text>
          <Text style={{ color: t.sub, fontFamily: mono, fontSize: type.body }}>{tags.data?.length ?? "-"}  {"\u00b7"}  {goals.data ? categories.length : "-"}  {"\u203A"}</Text>
        </Pressable>
        <View style={{ ...row, ...divider }}>
          <Text style={{ color: t.text, fontSize: 16, fontWeight: "500" }}>Export all data</Text>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Pressable onPress={() => doExport("json")} disabled={!!exporting} accessibilityRole="button" accessibilityLabel="Export as JSON" style={{ ...outline, opacity: exporting ? 0.5 : 1 }}>
              <Text style={{ color: t.text, fontFamily: mono, fontSize: 16 }}>{exporting === "json" ? "..." : "JSON"}</Text>
            </Pressable>
            <Pressable onPress={() => setCsvPick(true)} disabled={!!exporting} accessibilityRole="button" accessibilityLabel="Export as CSV" style={{ ...outline, opacity: exporting ? 0.5 : 1 }}>
              <Text style={{ color: t.text, fontFamily: mono, fontSize: 16 }}>{exporting === "csv" ? "..." : "CSV"}</Text>
            </Pressable>
          </View>
        </View>
      </Card>
      {syncMsg ? <Text accessibilityRole="alert" style={{ color: t.danger, fontSize: type.small, marginTop: 12 }}>{syncMsg}</Text> : null}

      <Pressable onPress={confirmSignOut} accessibilityRole="button" style={{ marginTop: 28, minHeight: 64, borderRadius: 18, borderWidth: 1, borderColor: t.line, flexDirection: "row", alignItems: "center", justifyContent: "center" }}>
        <Text style={{ color: t.warn, fontSize: 18, fontWeight: "600" }}>Log out of this device</Text>
      </Pressable>
      <Text selectable style={{ color: t.faint, fontSize: type.tiny, textAlign: "center", marginTop: 20 }}>{API_URL}  {"\u00b7"}  Reachify 1.0</Text>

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
