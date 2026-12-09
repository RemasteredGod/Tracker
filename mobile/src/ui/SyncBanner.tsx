import { useState } from "react";
import { Modal, Pressable, ScrollView, View } from "react-native";
import { clearConflicts, syncNow, useSyncStatus } from "../local/sync";
import { MIN_TAP, mono, type, useTheme } from "../theme";
import { Icon } from "./kit";
import { Text } from "./Text";

/**
 * One strip under the status bar for the whole app.
 *  - offline, or changes waiting: "Offline - N changes waiting" / "N changes waiting"
 *  - the server replaced some of the phone's changes: "Some changes were updated from the server" (tap for the list, last 20)
 */
export function SyncBanner() {
  const t = useTheme();
  const s = useSyncStatus();
  const [open, setOpen] = useState(false);
  const waiting = s.pending === 1 ? "1 change waiting" : `${s.pending} changes waiting`;
  const line = !s.online ? (s.pending ? `Offline - ${waiting}` : "Offline") : s.pending ? (s.syncing ? `Sending ${s.pending} ${s.pending === 1 ? "change" : "changes"}...` : `${waiting}${s.error ? ` \u00b7 ${s.error}` : ""}`) : s.error;
  const strip = { flexDirection: "row", alignItems: "center", paddingHorizontal: 20, minHeight: 52, paddingVertical: 8, borderBottomWidth: 1, borderColor: t.line } as const;
  return (
    <>
      {line ? (
        <Pressable accessibilityRole="alert" disabled={s.online && !s.syncing ? false : true} onPress={() => { void syncNow({ pull: true }); }} style={{ ...strip, backgroundColor: t.seg }}>
          <Icon name={s.online ? "refresh" : "wifioff"} color={t.accent} size={18} />
          <View style={{ flex: 1, marginLeft: 10 }}>
            <Text style={{ color: t.text, fontSize: 14, fontWeight: "600" }}>{s.online ? line : "Can\u2019t reach the server"}</Text>
            {!s.online ? <Text style={{ color: t.sub, fontSize: 12 }}>{line}. Saved on this phone.</Text> : null}
          </View>
          {s.online && !s.syncing ? <View style={{ height: 32, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: t.ring, justifyContent: "center" }}><Text style={{ color: t.text, fontSize: 13, fontWeight: "600" }}>Retry</Text></View> : null}
        </Pressable>
      ) : null}
      {s.conflicts.length ? (
        <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel="Some changes were updated from the server. Show the list." style={{ ...strip, backgroundColor: t.card }}>
          <Icon name="refresh" color={t.info} size={18} />
          <Text style={{ color: t.text, fontSize: type.small, marginLeft: 8, flex: 1 }}>Some changes were updated from the server</Text>
          <Text style={{ color: t.sub, fontSize: type.small }}>View</Text>
        </Pressable>
      ) : null}
      <Modal transparent animationType="slide" visible={open} onRequestClose={() => setOpen(false)}>
        <Pressable style={{ flex: 1, backgroundColor: t.scrim, justifyContent: "flex-end" }} onPress={() => setOpen(false)} accessibilityLabel="Close">
          <Pressable style={{ backgroundColor: t.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: "75%", paddingBottom: 24 }}>
            <ScrollView contentContainerStyle={{ padding: 20 }}>
              <Text style={{ color: t.text, fontSize: type.h2, fontWeight: "600" }}>Updated from the server</Text>
              <Text style={{ color: t.sub, fontSize: type.small, marginTop: 4 }}>The server is the truth. These phone changes were replaced.</Text>
              {s.conflicts.map((c) => (
                <View key={c.id} style={{ paddingVertical: 10, borderTopWidth: 1, borderColor: t.divider, marginTop: 8 }}>
                  <Text numberOfLines={2} style={{ color: t.text, fontSize: type.body }}>{c.label}</Text>
                  <Text style={{ color: t.sub, fontSize: type.small, marginTop: 2 }}>{c.detail}</Text>
                  <Text style={{ color: t.faint, fontFamily: mono, fontSize: type.tiny, marginTop: 2 }}>{c.at.slice(0, 16).replace("T", " ")} {"\u00b7"} {c.tbl.replace(/_/g, " ")}</Text>
                </View>
              ))}
              <Pressable onPress={() => { void clearConflicts(); setOpen(false); }} accessibilityRole="button" style={{ minHeight: MIN_TAP, justifyContent: "center", marginTop: 12 }}>
                <Text style={{ color: t.accent, fontSize: type.body, fontWeight: "600" }}>Clear list</Text>
              </Pressable>
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

