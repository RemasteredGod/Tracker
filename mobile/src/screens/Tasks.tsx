import { ComponentRef, useEffect, useRef, useState } from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { Text, TextInput } from "../ui/Text";
import { listTags, parseTask, queryTasks, quickAdd, setDone, type ParsedTaskPreview, type TaskRow } from "../api";
import { useAct, useLoad } from "../hooks";
import { HIT, LIST_BOTTOM, MIN_TAP, mono, type, useTheme } from "../theme";
import { Chips, FormModal } from "../ui/Form";
import { Icon, Loading, toast } from "../ui/kit";
import { dayLabel, SwipeTask } from "../ui/SwipeTask";
import { TaskEditor } from "../ui/TaskEditor";

type Tab = "today" | "upcoming" | "list" | "board";
const TABS: { key: Tab; label: string }[] = [
  { key: "today", label: "Today" }, { key: "upcoming", label: "Upcoming" }, { key: "list", label: "List" }, { key: "board", label: "Board" },
];
interface TabData { tab: Tab; overdue: TaskRow[]; main: TaskRow[]; done: TaskRow[]; next: TaskRow | null; today: string | null }

async function fetchTab(tab: Tab, tag?: string): Promise<TabData> {
  // The server decides what "today" is (APP_TIMEZONE); remember it so labels match the data, whatever zone the phone is in.
  let today: string | null = null;
  const run = async (query: Parameters<typeof queryTasks>[0]) => { const r = await queryTasks(query); today = r.today; return r.tasks; };
  const q = (view: "overdue" | "today" | "upcoming" | "done_today") => run({ view, tag });
  if (tab === "today") {
    const [overdue, main, done] = await Promise.all([q("overdue"), q("today"), q("done_today")]);
    const next = !overdue.length && !main.length ? (await q("upcoming"))[0] ?? null : null;
    return { tab, overdue, main, done, next, today };
  }
  if (tab === "upcoming") { const main = await q("upcoming"); return { tab, overdue: [], main, done: [], next: null, today }; }
  const main = await run({ status: "open", tag });
  return { tab, overdue: [], main, done: tab === "board" ? await q("done_today") : [], next: null, today };
}

const localISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

function Label({ text, count, color }: { text: string; count?: string; color: string }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 18, marginBottom: 4 }}>
      <Text style={{ color, fontSize: type.small, fontWeight: "700", letterSpacing: 1 }}>{text}</Text>
      {count ? <Text style={{ color, fontFamily: mono, fontSize: type.small }}>{count}</Text> : null}
    </View>
  );
}

export default function Tasks() {
  const t = useTheme();
  const act = useAct();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [tab, setTab] = useState<Tab>("today");
  const [tag, setTag] = useState<string | undefined>();
  const { data, error, loading, refreshing, reload, pull } = useLoad(() => fetchTab(tab, tag), [tab, tag]);
  const [text, setText] = useState("");
  const [focus, setFocus] = useState(false);
  const [parsed, setParsed] = useState<ParsedTaskPreview | null>(null);
  const [adding, setAdding] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [editing, setEditing] = useState<TaskRow | null>(null);
  const [search, setSearch] = useState<string | null>(null);
  const [filter, setFilter] = useState<{ draft: string } | null>(null);
  const [doneOpen, setDoneOpen] = useState(false);
  const tags = useLoad(listTags);

  // Preview what quick-add will make. Waits 350 ms after typing; a late answer for old text is dropped.
  useEffect(() => {
    const v = text.trim();
    if (!v) { setParsed(null); return; }
    let live = true;
    const timer = setTimeout(() => { parseTask(v).then((p) => live && setParsed(p)).catch(() => live && setParsed(null)); }, 350);
    return () => { live = false; clearTimeout(timer); };
  }, [text]);

  const run = async (fn: () => Promise<unknown>) => {
    const err = await act(fn);
    setMsg(err);
    await reload();
    return err === null;
  };
  const add = async () => {
    const v = text.trim();
    if (!v || adding) return;
    setAdding(true);
    if (await run(() => quickAdd(v))) { setText(""); setParsed(null); toast("Task added"); }
    setAdding(false);
  };
  const toggle = (task: TaskRow) => run(() => setDone(task.id, task.status !== "done"));

  const q = (search ?? "").trim().toLowerCase();
  const match = (r: TaskRow) => !q || r.title.toLowerCase().includes(q) || (r.tags ?? []).some((x) => x.toLowerCase().includes(q));
  const overdue = (data?.overdue ?? []).filter(match);
  const main = (data?.main ?? []).filter(match);
  const done = (data?.done ?? []).filter(match);
  const row = (r: TaskRow, o: { overdue?: boolean; showDate?: boolean } = {}) => (
    <SwipeTask key={r.id} task={r} overdue={o.overdue} showDate={o.showDate} onDone={() => toggle(r)} onOpen={() => setEditing(r)} />
  );

  const todayIso = data?.today ?? localISO();
  const chip = (label: string, key: string, color = t.sub, bg = t.raised) => (
    <View key={key} style={{ backgroundColor: bg, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, marginRight: 8 }}>
      <Text style={{ color, fontFamily: mono, fontSize: type.small }}>{label}</Text>
    </View>
  );
  const previewDate = parsed?.due_date ? `${dayLabel(parsed.due_date)}${parsed.due_time ? ` \u00b7 ${parsed.due_time}` : ""}` : null;
  const boxOpen = focus || !!text;

  let body: React.ReactNode = null;
  // Rows from the previous tab stay in `data` until the new request ends; do not show (or let a swipe act on) them.
  if (!data || data.tab !== tab) body = error && !data ? null : <Loading />;
  else if (tab === "board") {
    const cols = [
      { title: "To do", rows: main.filter((r) => r.status === "todo") },
      { title: "Doing", rows: main.filter((r) => r.status === "doing") },
      { title: "Done today", rows: done },
    ];
    body = (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 16, marginHorizontal: -20 }} contentContainerStyle={{ paddingHorizontal: 20 }}>
        {cols.map((c) => (
          <View key={c.title} style={{ width: 250, marginRight: 12 }}>
            <Text style={{ color: t.sub, fontSize: type.small, fontWeight: "700", letterSpacing: 1, marginBottom: 8 }}>{c.title.toUpperCase()}  <Text style={{ fontFamily: mono }}>{c.rows.length}</Text></Text>
            {c.rows.map((r) => (
              <Pressable key={r.id} onPress={() => setEditing(r)} accessibilityRole="button" accessibilityLabel={`Edit ${r.title}`}
                style={{ backgroundColor: t.card, borderWidth: 1, borderColor: t.line, borderRadius: 14, padding: 14, marginBottom: 10 }}>
                <Text style={{ color: r.status === "done" ? t.faint : t.text, fontSize: type.body, textDecorationLine: r.status === "done" ? "line-through" : "none" }}>{r.title}</Text>
                <Text style={{ color: t.sub, fontFamily: mono, fontSize: type.small, marginTop: 6 }}>
                  {[r.due_date ? dayLabel(r.due_date) : null, ...(r.tags ?? []).map((x) => `#${x}`)].filter(Boolean).join("  \u00b7  ")}
                </Text>
              </Pressable>
            ))}
          </View>
        ))}
      </ScrollView>
    );
  } else if (tab === "today") {
    const clear = !overdue.length && !main.length;
    body = (
      <>
        {overdue.length ? (<><Label text="OVERDUE" count={String(overdue.length)} color={t.warn} />{overdue.map((r) => row(r, { overdue: true, showDate: true }))}</>) : null}
        {main.length || overdue.length ? (
          <>
            <Label text={`TODAY \u00b7 ${dayLabel(todayIso).toUpperCase()}`} count={`${(data.done ?? []).length}/${(data.done ?? []).length + (data.main ?? []).length}`} color={t.sub} />
            {main.map((r) => row(r))}
            {done.map((r) => row(r))}
          </>
        ) : null}
        {clear && !q ? (
          <View style={{ alignItems: "center", paddingTop: 72, paddingBottom: 40 }}>
            <View style={{ width: 72, height: 72, borderRadius: 36, borderWidth: 2, borderColor: t.accent, alignItems: "center", justifyContent: "center" }}>
              <Icon name="check" color={t.accent} size={36} />
            </View>
            <Text accessibilityRole="header" style={{ color: t.text, fontSize: 24, fontWeight: "700", marginTop: 22 }}>All clear for today</Text>
            <Text style={{ color: t.sub, fontSize: type.body, textAlign: "center", marginTop: 10, lineHeight: 24 }}>
              {done.length ? `You finished ${done.length} task${done.length === 1 ? "" : "s"}. ` : ""}
              {data.next ? <>Next up is <Text style={{ color: t.text }}>{data.next.title}</Text>{data.next.due_date ? `, ${dayLabel(data.next.due_date).split(" ")[0]}` : ""}{data.next.due_time ? <Text style={{ fontFamily: mono }}> at {data.next.due_time.slice(0, 5)}</Text> : null}.</> : "Nothing is planned yet."}
            </Text>
            <View style={{ flexDirection: "row", marginTop: 24, gap: 12 }}>
              <Pressable onPress={() => setTab("upcoming")} accessibilityRole="button" style={{ minHeight: 48, paddingHorizontal: 22, borderRadius: 12, borderWidth: 1, borderColor: t.line, justifyContent: "center" }}>
                <Text style={{ color: t.text, fontSize: type.body, fontWeight: "600" }}>See upcoming</Text>
              </Pressable>
              <Pressable onPress={() => input.current?.focus()} accessibilityRole="button" style={{ minHeight: 48, paddingHorizontal: 22, borderRadius: 12, backgroundColor: t.accent, justifyContent: "center" }}>
                <Text style={{ color: t.onAccent, fontSize: type.body, fontWeight: "700" }}>Add a task</Text>
              </Pressable>
            </View>
            {done.length ? (
              <View style={{ alignSelf: "stretch", marginTop: 56, backgroundColor: t.card, borderWidth: 1, borderColor: t.line, borderRadius: 14, overflow: "hidden" }}>
                <Pressable hitSlop={HIT} onPress={() => setDoneOpen((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: doneOpen }} accessibilityLabel={`Done today, ${done.length}`}
                  style={{ flexDirection: "row", alignItems: "center", minHeight: 56, paddingHorizontal: 14 }}>
                  <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: t.line, alignItems: "center", justifyContent: "center" }}><Icon name="check" color={t.sub} size={14} /></View>
                  <Text style={{ color: t.text, fontSize: type.body, marginLeft: 12, flex: 1 }}>Done today</Text>
                  <Text style={{ color: t.sub, fontFamily: mono, marginRight: 12 }}>{done.length}</Text>
                  <Text style={{ color: t.sub, fontSize: 16 }}>{doneOpen ? "\u2303" : "\u2304"}</Text>
                </Pressable>
                {doneOpen ? <View style={{ paddingHorizontal: 8 }}>{done.map((r) => row(r))}</View> : null}
              </View>
            ) : null}
          </View>
        ) : null}
      </>
    );
  } else if (tab === "upcoming") {
    const days = [...new Set(main.map((r) => r.due_date ?? ""))];
    body = main.length ? days.map((d) => (
      <View key={d || "none"}>
        <Label text={d ? dayLabel(d).toUpperCase() : "NO DATE"} count={String(main.filter((r) => (r.due_date ?? "") === d).length)} color={t.sub} />
        {main.filter((r) => (r.due_date ?? "") === d).map((r) => row(r))}
      </View>
    )) : <Text style={{ color: t.sub, textAlign: "center", marginTop: 48, fontSize: type.body }}>Nothing upcoming.</Text>;
  } else {
    body = main.length ? <View style={{ marginTop: 8 }}>{main.map((r) => row(r, { showDate: true, overdue: !!r.due_date && r.due_date < todayIso }))}</View>
      : <Text style={{ color: t.sub, textAlign: "center", marginTop: 48, fontSize: type.body }}>No open tasks.</Text>;
  }

  const iconBtn = (name: "search" | "filter", label: string, on: boolean, onPress: () => void) => (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={{ width: MIN_TAP, height: MIN_TAP, alignItems: "center", justifyContent: "center" }}>
      <Icon name={name} color={on ? t.accent : t.sub} size={24} />
    </Pressable>
  );

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: LIST_BOTTOM }} keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={pull} colors={[t.accent]} tintColor={t.accent} progressBackgroundColor={t.card} />}>
      <View style={{ flexDirection: "row", alignItems: "center", minHeight: 56 }}>
        <Text accessibilityRole="header" style={{ flex: 1, color: t.text, fontSize: type.title, fontWeight: "700", letterSpacing: -0.3 }}>Tasks</Text>
        {iconBtn("search", "Search tasks", search !== null, () => setSearch((s) => (s === null ? "" : null)))}
        {iconBtn("filter", "Filter by tag", !!tag, () => setFilter({ draft: tag ?? "" }))}
      </View>

      {search !== null ? (
        <TextInput value={search} onChangeText={setSearch} autoFocus placeholder="Search title or tag" placeholderTextColor={t.faint} selectionColor={t.accent} accessibilityLabel="Search tasks"
          style={{ minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: t.line, backgroundColor: t.card, color: t.text, paddingHorizontal: 14, fontSize: type.body, marginBottom: 12 }} />
      ) : null}
      {tag ? (
        <Pressable hitSlop={HIT} onPress={() => setTag(undefined)} accessibilityRole="button" accessibilityLabel={`Clear tag filter ${tag}`} style={{ alignSelf: "flex-start", marginBottom: 10 }}>
          {chip(`#${tag}  \u00d7`, "tagf", t.accent, t.accentSoft)}
        </Pressable>
      ) : null}

      <View style={{ borderWidth: 1, borderColor: boxOpen ? t.accent : t.line, backgroundColor: t.card, borderRadius: 16, paddingHorizontal: 16, paddingTop: 6, paddingBottom: boxOpen && parsed ? 14 : 6, marginTop: 4 }}>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <Text style={{ color: boxOpen ? t.accent : t.sub, fontSize: 26, marginRight: 14 }}>+</Text>
          <TextInput ref={input} value={text} onChangeText={setText} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} onSubmitEditing={add} returnKeyType="done" maxLength={300}
            accessibilityLabel="New task" placeholder={"Add a task \u2014 \u201CCall home sun 6pm\u201D"} placeholderTextColor={t.faint} selectionColor={t.accent}
            style={{ flex: 1, minHeight: 52, color: t.text, fontSize: 18 }} />
        </View>
        {text.trim() && parsed ? (
          <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", rowGap: 8 }}>
            {previewDate ? chip(previewDate, "d", t.info, t.infoSoft) : null}
            {parsed.tags.map((x) => chip(`#${x}`, `t${x}`))}
            {parsed.repeat ? chip(`\u21BB ${parsed.repeat}`, "r") : null}
            <Pressable onPress={add} disabled={adding} accessibilityRole="button" accessibilityLabel="Add task" hitSlop={8}><Text style={{ color: t.sub, fontFamily: mono, fontSize: type.small }}>Return to add</Text></Pressable>
          </View>
        ) : null}
      </View>

      <View style={{ flexDirection: "row", borderWidth: 1, borderColor: t.line, borderRadius: 16, padding: 6, marginTop: 14 }}>
        {TABS.map((x) => (
          <Pressable hitSlop={HIT} key={x.key} onPress={() => setTab(x.key)} accessibilityRole="tab" accessibilityState={{ selected: tab === x.key }}
            style={{ flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 11, backgroundColor: tab === x.key ? t.seg : "transparent" }}>
            <Text style={{ color: tab === x.key ? t.text : t.sub, fontSize: type.body, fontWeight: tab === x.key ? "600" : "400" }}>{x.label}</Text>
          </Pressable>
        ))}
      </View>

      {error ? (
        <Pressable onPress={reload} accessibilityRole="button" style={{ borderWidth: 1, borderColor: t.danger, borderRadius: 12, padding: 14, marginTop: 14 }}>
          <Text style={{ color: t.danger, fontSize: type.small }}>{error}</Text>
          <Text style={{ color: t.text, fontSize: type.small, fontWeight: "700", marginTop: 4 }}>Tap to retry</Text>
        </Pressable>
      ) : null}
      {msg ? <Text accessibilityRole="alert" style={{ color: t.danger, fontSize: type.small, marginTop: 12 }}>{msg}</Text> : null}
      {body}

      <TaskEditor task={editing} onClose={() => setEditing(null)} onSaved={reload} />
      {filter ? (
        <FormModal title="Filter by tag" onClose={() => setFilter(null)} onSave={() => { setTag(filter.draft || undefined); setFilter(null); }}>
          <Chips label="Tag" value={filter.draft} onPick={(v) => setFilter({ draft: v })}
            options={[{ v: "", label: "All" }, ...(tags.data ?? []).map((x) => ({ v: x.tag, label: `#${x.tag} (${x.count})` }))]} />
        </FormModal>
      ) : null}
    </ScrollView>
  );
}
