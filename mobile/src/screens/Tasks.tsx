import { ComponentRef, useEffect, useRef, useState } from "react";
import { Pressable, RefreshControl, ScrollView, View, useWindowDimensions } from "react-native";
import { Text, TextInput } from "../ui/Text";
import { listTags, parseTask, queryTasks, quickAdd, setDone, type ParsedTaskPreview, type TaskRow } from "../api";
import { useAct, useLoad } from "../hooks";
import { HIT, LIST_BOTTOM, MIN_TAP, mono, type, useTheme } from "../theme";
import { Chips, FormModal } from "../ui/Form";
import { Diamond, Icon, Loading, toast, ErrorBanner, Segmented } from "../ui/kit";
import { dayLabel, SwipeTask } from "../ui/SwipeTask";
import { TaskEditor } from "../ui/TaskEditor";

type Tab = "today" | "upcoming" | "list" | "board";
const TABS: { key: Tab; label: string }[] = [
  { key: "today", label: "Today" }, { key: "upcoming", label: "Upcoming" }, { key: "list", label: "All" }, { key: "board", label: "Board" },
];
interface TabData { tab: Tab; overdue: TaskRow[]; main: TaskRow[]; done: TaskRow[]; next: TaskRow | null; today: string | null }

async function fetchTab(tab: Tab, tag?: string): Promise<TabData> {
  // The server decides what "today" is (APP_TIMEZONE); remember it so labels match the data, whatever zone the phone is in.
  let today: string | null = null;
  const run = async (query: Parameters<typeof queryTasks>[0]) => { const r = await queryTasks(query); today = r.today; return r.tasks; };
  const q = (view: "overdue" | "today" | "upcoming" | "done_today") => run({ view, tag });
  if (tab === "today") {
    // Today's list is the one that must load. Overdue, done-today and "next up" are extras: if one fails the list still shows.
    const [mainR, overdueR, doneR] = await Promise.allSettled([q("today"), q("overdue"), q("done_today")]);
    if (mainR.status === "rejected") throw mainR.reason;
    const main = mainR.value;
    const overdue = overdueR.status === "fulfilled" ? overdueR.value : [];
    const done = doneR.status === "fulfilled" ? doneR.value : [];
    const next = !overdue.length && !main.length ? (await q("upcoming").catch(() => []))[0] ?? null : null;
    return { tab, overdue, main, done, next, today };
  }
  if (tab === "upcoming") { const main = await q("upcoming"); return { tab, overdue: [], main, done: [], next: null, today }; }
  const main = await run({ status: "open", tag });
  return { tab, overdue: [], main, done: tab === "board" ? await q("done_today") : [], next: null, today };
}

const localISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

function Label({ text, count, color }: { text: string; count?: string; color: string }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", marginTop: 12, paddingVertical: 4 }}>
      <Text accessibilityRole="header" style={{ color, fontSize: 15, fontWeight: "600" }}>{text}</Text>
      {count ? <Text style={{ color, fontSize: 12, fontWeight: "600" }}>{count}</Text> : null}
    </View>
  );
}
export default function Tasks() {
  const t = useTheme();
  const winW = useWindowDimensions().width;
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
  const chip = (label: string, key: string, color = t.text, bg = t.raised) => (
    <View key={key} style={{ backgroundColor: bg, borderRadius: 6, paddingHorizontal: 8, height: 24, justifyContent: "center", marginRight: 6 }}>
      <Text style={{ color, fontSize: 12, fontWeight: "600" }}>{label}</Text>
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
          <View key={c.title} style={{ width: Math.min(280, winW - 124), marginRight: 12 }}>
            <Text style={{ color: t.faint, fontFamily: mono, fontSize: 11, fontWeight: "500", letterSpacing: 0.8, marginBottom: 8 }}>{c.title.toUpperCase()}  {c.rows.length}</Text>
            {c.rows.map((r) => {
              const meta = [r.due_date ? dayLabel(r.due_date) : null, ...(r.tags ?? []).map((x) => `#${x}`)].filter(Boolean);
              return (
                <Pressable key={r.id} onPress={() => setEditing(r)} accessibilityRole="button" accessibilityLabel={`Edit ${r.title}`}
                  style={{ alignSelf: "stretch", backgroundColor: t.card, borderWidth: 1, borderColor: t.line, borderRadius: 12, padding: 14, marginBottom: 8 }}>
                  <Text numberOfLines={3} style={{ color: r.status === "done" ? t.faint : t.text, fontSize: 16, fontWeight: "500", textDecorationLine: r.status === "done" ? "line-through" : "none" }}>{r.title}</Text>
                  {meta.length ? (
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 6 }}>
                      {meta.map((m) => <Text key={m} style={{ color: t.faint, fontFamily: mono, fontSize: 12 }}>{m}</Text>)}
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        ))}
      </ScrollView>
    );
  } else if (tab === "today") {
    const clear = !overdue.length && !main.length;
    body = (
      <>
        {overdue.length ? (<><Label text="Overdue" count={String(overdue.length)} color={t.accent} />{overdue.map((r) => row(r, { overdue: true, showDate: true }))}</>) : null}
        {main.length || overdue.length ? (
          <>
            <Label text="Today" count={`${(data.done ?? []).length} of ${(data.done ?? []).length + (data.main ?? []).length} done`} color={t.faint} />
            {main.map((r) => row(r))}
            {done.map((r) => row(r))}
          </>
        ) : null}
        {clear && !q ? (
          <View style={{ alignItems: "center", paddingTop: 72, paddingBottom: 40 }}>
            <View style={{ flexDirection: "row" }}>{[0, 1, 2, 3, 4].map((i) => <View key={i} style={{ marginHorizontal: -3 }}><Diamond size={34} fill={t.turmeric} /></View>)}</View>
            <Text accessibilityRole="header" style={{ color: t.text, fontSize: 20, fontWeight: "700", marginTop: 22 }}>All clear for today</Text>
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
              <View style={{ alignSelf: "stretch", marginTop: 56, backgroundColor: t.card, borderRadius: 10, overflow: "hidden" }}>
                <Pressable hitSlop={HIT} onPress={() => setDoneOpen((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: doneOpen }} accessibilityLabel={`Done today, ${done.length}`}
                  style={{ flexDirection: "row", alignItems: "center", minHeight: 56, paddingHorizontal: 14 }}>
                  <Diamond size={14} fill={t.turmeric} />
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
        <Label text={d ? dayLabel(d) : "No date"} count={String(main.filter((r) => (r.due_date ?? "") === d).length)} color={t.faint} />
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
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: LIST_BOTTOM }} keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={pull} colors={[t.accent]} tintColor={t.accent} progressBackgroundColor={t.card} />}>
      <View style={{ flexDirection: "row", alignItems: "center", minHeight: 56 }}>
        <View style={{ flex: 1 }}>
          <Text accessibilityRole="header" style={{ color: t.text, fontSize: 30, fontWeight: "700", letterSpacing: -0.3, lineHeight: 32 }}>Tasks</Text>
          <Text style={{ color: t.sub, fontSize: 13, marginTop: 2 }}>{!data || data.tab !== "today" ? "Open tasks" : (data.main.length + data.overdue.length) ? `${data.main.length + data.overdue.length} open${data.overdue.length ? ` \u00b7 ${data.overdue.length} overdue` : ""}` : "Nothing open today"}</Text>
        </View>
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

      <View style={{ borderWidth: boxOpen ? 1.5 : 1, borderColor: boxOpen ? t.accent : t.ruleStrong, backgroundColor: t.card, borderRadius: 12, paddingLeft: 14, paddingRight: 10, paddingVertical: 6, paddingBottom: boxOpen && parsed ? 10 : 6, marginTop: 4 }}>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <Icon name="plus" color={boxOpen ? t.accent : t.sub} size={18} />
          <TextInput ref={input} value={text} onChangeText={setText} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} onSubmitEditing={add} returnKeyType="done" maxLength={300}
            accessibilityLabel="New task" placeholder={"Capture a task: \u201CCall home sun 6pm\u201D"} placeholderTextColor={t.faint} selectionColor={t.accent}
            style={{ flex: 1, height: 36, marginLeft: 8, paddingVertical: 0, color: t.text, fontSize: 15, fontWeight: "500" }} />
          {text.trim() ? (
            <Pressable onPress={add} disabled={adding} accessibilityRole="button" accessibilityLabel="Add task" style={{ height: 36, paddingHorizontal: 14, borderRadius: 9, backgroundColor: t.accent, justifyContent: "center" }}>
              <Text style={{ color: t.onAccent, fontSize: 14, fontWeight: "600" }}>Add</Text>
            </Pressable>
          ) : null}
        </View>
        {text.trim() && parsed ? (
          <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", rowGap: 6, marginTop: 6 }}>
            {previewDate ? chip(previewDate, "d") : null}
            {parsed.tags.map((x) => chip(`#${x}`, `t${x}`))}
            {parsed.repeat ? chip(`\u21BB ${parsed.repeat}`, "r") : null}
            
          </View>
        ) : null}
      </View>

      <Segmented items={TABS} value={tab} onChange={setTab} style={{ marginTop: 10 }} />

      {error ? (
        <ErrorBanner title="Couldn't load tasks" text={error} onRetry={reload} />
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


