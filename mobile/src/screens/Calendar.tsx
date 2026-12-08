import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, RefreshControl, ScrollView, useWindowDimensions, View } from "react-native";
import { Text } from "../ui/Text";
import { getCalendar, type CalendarItem } from "../api";
import { useLoad } from "../hooks";
import { usePrefs } from "../prefs";
import { HIT, LIST_BOTTOM, MIN_TAP, mono, type, useTheme } from "../theme";
import { Loading } from "../ui/kit";

type View_ = "agenda" | "day" | "week" | "month";
const VIEWS: { key: View_; label: string }[] = [{ key: "agenda", label: "Agenda" }, { key: "day", label: "Day" }, { key: "week", label: "Week" }, { key: "month", label: "Month" }];
const WD_MON = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const WD_SUN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const RANGE_DAYS = 28;
const HOUR_PX = 56;
const DAY_START = 6; // hour the Day view starts at; earlier items are drawn at the top edge

// Dates are plain "YYYY-MM-DD" strings. Noon avoids DST edges when stepping days.
const fromISO = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d, 12); };
const toISO = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** Same day number one month on (or the last day of that month). */
const addMonths = (iso: string, n: number) => {
  const d = fromISO(iso); const day = d.getDate();
  d.setDate(1); d.setMonth(d.getMonth() + n);
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return toISO(d);
};
const addDays = (iso: string, n: number) => { const d = fromISO(iso); d.setDate(d.getDate() + n); return toISO(d); };
const weekStartOf = (iso: string, sunday: boolean) => addDays(iso, -(sunday ? fromISO(iso).getDay() : (fromISO(iso).getDay() + 6) % 7));
const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const dur = (m: number) => (m < 60 ? `${m}m` : m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${Math.floor(m / 60)}h`);
const longDay = (iso: string) => `${WD_SUN[fromISO(iso).getDay()].toUpperCase()} ${fromISO(iso).getDate()}`;

export default function Calendar() {
  const t = useTheme();
  // "Today" is the server day (APP_TIMEZONE), taken from the first response. The phone date is used only until then.
  const [serverToday, setServerToday] = useState<string | null>(null);
  const todayIso = serverToday ?? toISO(new Date());
  const [picked, setSel] = useState<string | null>(null);
  const sel = picked ?? todayIso;
  const [view, setView] = useState<View_>("agenda");
  const sunday = usePrefs().prefs.weekStart === "sun";
  const WD = sunday ? WD_SUN : WD_MON;
  const start = weekStartOf(sel, sunday);
  // Month view needs the whole 6-week grid; the other views need the selected week and the weeks after it.
  const monthGrid = view === "month";
  const from = monthGrid ? weekStartOf(`${sel.slice(0, 8)}01`, sunday) : start;
  const to = addDays(from, monthGrid ? 41 : RANGE_DAYS - 1);
  const { data, error, loading, refreshing, reload, pull } = useLoad(() => getCalendar(from, to), [from, to]);

  const loadedAt = useRef(Date.now());
  const [, setTick] = useState(0);
  useEffect(() => { if (data) { loadedAt.current = Date.now(); setServerToday(data.today); } }, [data]);
  useEffect(() => { const i = setInterval(() => setTick((n) => n + 1), 60000); return () => clearInterval(i); }, []);

  const byDay = useMemo(() => {
    const m = new Map<string, CalendarItem[]>();
    for (const it of data?.items ?? []) m.set(it.date, [...(m.get(it.date) ?? []), it]);
    return m;
  }, [data]);

  // Minutes now on the server clock: its value at load plus the time since, re-read every minute.
  const nowMin = data ? Math.min(1439, data.nowMin + Math.floor((Date.now() - loadedAt.current) / 60000)) : new Date().getHours() * 60 + new Date().getMinutes();
  const strip = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const dot = (iso: string) => {
    const items = byDay.get(iso) ?? [];
    if (items.some((i) => i.kind === "task" && !i.done && iso < todayIso)) return t.warn;
    if (items.some((i) => i.kind === "event")) return t.info;
    if (items.length) return t.accent;
    return null;
  };
  /** Up to three dots under a month cell: overdue task (warn), Google event (info), task (accent). */
  const dots = (iso: string): string[] => {
    const items = byDay.get(iso) ?? [];
    const out: string[] = [];
    if (items.some((i) => i.kind === "task" && !i.done && iso < todayIso)) out.push(t.warn);
    if (items.some((i) => i.kind === "event")) out.push(t.info);
    if (items.some((i) => i.kind === "task" && !(iso < todayIso && !i.done))) out.push(t.accent);
    return out;
  };
  const winW = useWindowDimensions().width;
  const dm = fromISO(sel);
  const color = (it: CalendarItem) => (it.kind === "event" ? t.info : t.accent);

  const synced = !data ? "" : !data.calendar.configured ? "Google Calendar is not connected"
    : data.calendar.error ? data.calendar.error
    : `Google events are read-only \u00b7 synced ${data.calendar.syncedMinutesAgo ?? 0} min ago`;

  const dayHeader = (iso: string) => {
    const rel = iso === todayIso ? "TODAY" : iso === addDays(todayIso, 1) ? "TOMORROW" : null;
    return (
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 16, marginBottom: 6 }}>
        <Text style={{ color: t.sub, fontSize: type.small, fontWeight: "700", letterSpacing: 1 }}>{rel ? `${rel} \u00b7 ${longDay(iso)}` : longDay(iso)}</Text>
        {view === "agenda" && iso === sel ? (
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: t.accent, marginRight: 6 }} /><Text style={{ color: t.sub, fontSize: type.small, marginRight: 14 }}>Task</Text>
            <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: t.info, marginRight: 6 }} /><Text style={{ color: t.sub, fontSize: type.small }}>Google</Text>
          </View>
        ) : null}
      </View>
    );
  };

  const nowLine = (
    <View key="now" accessibilityLabel={`Now, ${hhmm(nowMin)}`} style={{ flexDirection: "row", alignItems: "center", minHeight: 28 }}>
      <Text style={{ width: 62, color: t.accent, fontFamily: mono, fontSize: type.body }}>{hhmm(nowMin)}</Text>
      <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: t.accent, marginRight: 8 }} />
      <View style={{ flex: 1, height: 1, backgroundColor: t.accent }} />
    </View>
  );

  const itemRow = (it: CalendarItem, past: boolean) => {
    const len = it.startMin !== null && it.endMin !== null ? it.endMin - it.startMin : null;
    return (
      <View key={it.key} style={{ flexDirection: "row", alignItems: "center", minHeight: 44, opacity: past ? 0.5 : 1 }}>
        <Text style={{ width: 62, color: t.sub, fontFamily: mono, fontSize: type.body }}>{it.startMin === null ? "" : hhmm(it.startMin)}</Text>
        <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: color(it), marginRight: 14 }} />
        <Text numberOfLines={1} style={{ flex: 1, color: it.done ? t.faint : t.text, fontSize: 18, textDecorationLine: it.done ? "line-through" : "none" }}>{it.title}</Text>
        {len ? <Text style={{ color: t.faint, fontFamily: mono, fontSize: type.small, marginLeft: 8 }}>{dur(len)}</Text> : null}
      </View>
    );
  };

  /** One day as rows: all-day and untimed first, then timed items with the now line in place. */
  const dayRows = (iso: string) => {
    const items = byDay.get(iso) ?? [];
    const head = items.filter((i) => i.startMin === null);
    const timed = items.filter((i) => i.startMin !== null);
    const out: React.ReactNode[] = [];
    for (const it of head) {
      out.push(
        <View key={it.key} style={{ flexDirection: "row", alignItems: "center", minHeight: 40 }}>
          <Text style={{ width: 62, color: t.faint, fontFamily: mono, fontSize: type.small }}>{it.allDay ? "all day" : "any"}</Text>
          <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: color(it), marginRight: 14 }} />
          <Text numberOfLines={1} style={{ flex: 1, color: it.done ? t.faint : t.text, fontSize: 18, textDecorationLine: it.done ? "line-through" : "none" }}>{it.title}</Text>
        </View>,
      );
    }
    let lineDone = iso !== todayIso;
    for (const it of timed) {
      if (!lineDone && (it.startMin ?? 0) > nowMin) { out.push(nowLine); lineDone = true; }
      out.push(itemRow(it, iso === todayIso && (it.endMin ?? it.startMin ?? 0) <= nowMin));
    }
    if (!lineDone) out.push(nowLine);
    if (!items.length) out.push(<Text key="none" style={{ color: t.faint, fontSize: type.body, paddingVertical: 10 }}>Nothing scheduled.</Text>);
    return out;
  };

  let body: React.ReactNode = null;
  if (!data) body = loading ? <Loading /> : null;
  else if (view === "agenda") {
    // Selected day, then each later day in the loaded range that has something on it.
    const days = [sel, ...Array.from({ length: RANGE_DAYS }, (_, i) => addDays(start, i)).filter((d) => d > sel && (byDay.get(d)?.length ?? 0) > 0)];
    body = days.map((d) => <View key={d}>{dayHeader(d)}{dayRows(d)}</View>);
  } else if (view === "day") {
    const items = byDay.get(sel) ?? [];
    const timed = items.filter((i) => i.startMin !== null);
    const hours = Array.from({ length: 24 - DAY_START }, (_, i) => DAY_START + i);
    const y = (m: number) => ((Math.max(m, DAY_START * 60) - DAY_START * 60) / 60) * HOUR_PX;
    body = (
      <View>
        {dayHeader(sel)}
        {items.filter((i) => i.startMin === null).map((it) => (
          <View key={it.key} style={{ flexDirection: "row", alignItems: "center", minHeight: 36 }}>
            <Text style={{ width: 62, color: t.faint, fontFamily: mono, fontSize: type.small }}>{it.allDay ? "all day" : "any"}</Text>
            <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: color(it), marginRight: 14 }} />
            <Text numberOfLines={1} style={{ flex: 1, color: t.text, fontSize: type.body }}>{it.title}</Text>
          </View>
        ))}
        <View style={{ height: hours.length * HOUR_PX, marginTop: 8 }}>
          {hours.map((h) => (
            <View key={h} style={{ position: "absolute", top: (h - DAY_START) * HOUR_PX, left: 0, right: 0, flexDirection: "row" }}>
              <Text style={{ width: 62, color: t.faint, fontFamily: mono, fontSize: type.small, marginTop: -8 }}>{hhmm(h * 60)}</Text>
              <View style={{ flex: 1, height: 1, backgroundColor: t.divider }} />
            </View>
          ))}
          {timed.map((it) => {
            const len = Math.max(30, (it.endMin ?? (it.startMin ?? 0) + 30) - (it.startMin ?? 0));
            return (
              <View key={it.key} style={{ position: "absolute", left: 70, right: 0, top: y(it.startMin ?? 0), height: Math.max(28, (len / 60) * HOUR_PX - 2),
                backgroundColor: it.kind === "event" ? t.infoSoft : t.accentSoft, borderLeftWidth: 3, borderLeftColor: color(it), borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 }}>
                <Text numberOfLines={1} style={{ color: t.text, fontSize: type.small, textDecorationLine: it.done ? "line-through" : "none" }}>{it.title}</Text>
              </View>
            );
          })}
          {sel === todayIso && nowMin >= DAY_START * 60 ? (
            <View style={{ position: "absolute", left: 62, right: 0, top: y(nowMin), flexDirection: "row", alignItems: "center" }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: t.accent }} /><View style={{ flex: 1, height: 1, backgroundColor: t.accent }} />
            </View>
          ) : null}
        </View>
      </View>
    );
  } else {
    if (view === "week") {
      // Seven day columns on one time grid. On a phone three columns fit; the grid scrolls sideways, the hour labels stay put.
      const hours = Array.from({ length: 24 - DAY_START }, (_, i) => DAY_START + i);
      const y = (m: number) => ((Math.max(m, DAY_START * 60) - DAY_START * 60) / 60) * HOUR_PX;
      const colW = Math.max(96, (winW - 40 - 46) / 3);
      const allDay = strip.map((d) => (byDay.get(d) ?? []).filter((i) => i.startMin === null));
      const rows = Math.max(0, ...allDay.map((a) => a.length));
      body = (
        <View style={{ flexDirection: "row", marginTop: 8 }}>
          <View style={{ width: 46 }}>
            <View style={{ height: 44 + rows * 26 }} />
            <View style={{ height: hours.length * HOUR_PX }}>
              {hours.map((h) => <Text key={h} style={{ position: "absolute", top: (h - DAY_START) * HOUR_PX - 8, color: t.faint, fontFamily: mono, fontSize: type.tiny }}>{hhmm(h * 60)}</Text>)}
            </View>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} nestedScrollEnabled>
            {strip.map((d, ci) => {
              const items = byDay.get(d) ?? [];
              const timed = items.filter((i) => i.startMin !== null);
              return (
                <View key={d} style={{ width: colW, borderLeftWidth: 1, borderLeftColor: t.divider }}>
                  <Pressable hitSlop={HIT} onPress={() => { setSel(d); setView("day"); }} accessibilityRole="button" accessibilityLabel={`Open ${d} in Day view`}
                    style={{ height: 44, alignItems: "center", justifyContent: "center" }}>
                    <Text style={{ color: d === todayIso ? t.accent : t.sub, fontFamily: mono, fontSize: type.tiny }}>{WD[ci].toUpperCase()} {fromISO(d).getDate()}</Text>
                  </Pressable>
                  {Array.from({ length: rows }, (_, ri) => {
                    const it = allDay[ci][ri];
                    return <View key={ri} style={{ height: 26, paddingHorizontal: 3 }}>{it ? <View style={{ flex: 1, borderRadius: 6, backgroundColor: it.kind === "event" ? t.infoSoft : t.accentSoft, justifyContent: "center", paddingHorizontal: 6 }}><Text numberOfLines={1} style={{ color: t.text, fontSize: type.tiny }}>{it.title}</Text></View> : null}</View>;
                  })}
                  <View style={{ height: hours.length * HOUR_PX }}>
                    {hours.map((h) => <View key={h} style={{ position: "absolute", top: (h - DAY_START) * HOUR_PX, left: 0, right: 0, height: 1, backgroundColor: t.divider }} />)}
                    {timed.map((it) => {
                      const len = Math.max(30, (it.endMin ?? (it.startMin ?? 0) + 30) - (it.startMin ?? 0));
                      return (
                        <Pressable key={it.key} onPress={() => { setSel(d); setView("day"); }} accessibilityRole="button" accessibilityLabel={`${it.title}, ${hhmm(it.startMin ?? 0)}`}
                          style={{ position: "absolute", left: 3, right: 3, top: y(it.startMin ?? 0), height: Math.max(28, (len / 60) * HOUR_PX - 2), backgroundColor: it.kind === "event" ? t.infoSoft : t.accentSoft,
                            borderLeftWidth: 3, borderLeftColor: color(it), borderRadius: 6, paddingHorizontal: 6, paddingVertical: 3, overflow: "hidden" }}>
                          <Text numberOfLines={2} style={{ color: t.text, fontSize: type.tiny, textDecorationLine: it.done ? "line-through" : "none" }}>{it.title}</Text>
                        </Pressable>
                      );
                    })}
                    {d === todayIso && nowMin >= DAY_START * 60 ? <View style={{ position: "absolute", left: 0, right: 0, top: y(nowMin), height: 2, backgroundColor: t.accent }} /> : null}
                  </View>
                </View>
              );
            })}
          </ScrollView>
        </View>
      );
    } else {
      // Month grid: a dot and the number of items per day; tap a day to list it underneath.
      const cells = Array.from({ length: 42 }, (_, i) => addDays(from, i));
      const month = fromISO(sel).getMonth();
      body = (
        <View>
          <View style={{ flexDirection: "row", marginTop: 6 }}>
            {WD.map((w) => <Text key={w} style={{ flex: 1, textAlign: "center", color: t.faint, fontSize: type.small }}>{w}</Text>)}
          </View>
          {Array.from({ length: 6 }, (_, r) => (
            <View key={r} style={{ flexDirection: "row" }}>
              {cells.slice(r * 7, r * 7 + 7).map((d) => {
                const on = d === sel;
                const n = byDay.get(d)?.length ?? 0;
                const dc = dots(d);
                const inMonth = fromISO(d).getMonth() === month;
                return (
                  <Pressable hitSlop={HIT} key={d} onPress={() => setSel(d)} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${fromISO(d).getDate()} ${MONTHS[fromISO(d).getMonth()]}, ${n} items`}
                    style={{ flex: 1, height: 58, alignItems: "center", justifyContent: "center", borderRadius: 12, margin: 1, backgroundColor: on ? t.accent : "transparent", borderWidth: d === todayIso && !on ? 1 : 0, borderColor: t.accent }}>
                    <Text style={{ color: on ? t.onAccent : inMonth ? t.text : t.faint, fontFamily: mono, fontSize: 17 }}>{fromISO(d).getDate()}</Text>
                    <View style={{ flexDirection: "row", alignItems: "center", height: 12, marginTop: 2 }}>
                      {dc.slice(0, 3).map((c, k) => <View key={k} style={{ width: 6, height: 6, borderRadius: 3, marginHorizontal: 1, backgroundColor: on ? t.onAccent : c }} />)}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ))}
          {dayHeader(sel)}
          {dayRows(sel)}
        </View>
      );
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: LIST_BOTTOM }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={pull} colors={[t.accent]} tintColor={t.accent} progressBackgroundColor={t.card} />}>
        <View style={{ flexDirection: "row", alignItems: "center", minHeight: 56 }}>
          <Text accessibilityRole="header" style={{ flex: 1, color: t.text, fontSize: type.title, fontWeight: "700", letterSpacing: -0.3 }}>
            {MONTHS[dm.getMonth()]} <Text style={{ color: t.sub }}>{dm.getFullYear()}</Text>
          </Text>
          <Pressable onPress={() => setSel(monthGrid ? addMonths(sel, -1) : addDays(sel, -7))} accessibilityRole="button" accessibilityLabel={monthGrid ? "Previous month" : "Previous week"} style={{ width: 40, height: MIN_TAP, alignItems: "center", justifyContent: "center" }}><Text style={{ color: t.sub, fontSize: 24 }}>{"\u2039"}</Text></Pressable>
          <Pressable onPress={() => setSel(monthGrid ? addMonths(sel, 1) : addDays(sel, 7))} accessibilityRole="button" accessibilityLabel={monthGrid ? "Next month" : "Next week"} style={{ width: 40, height: MIN_TAP, alignItems: "center", justifyContent: "center" }}><Text style={{ color: t.sub, fontSize: 24 }}>{"\u203A"}</Text></Pressable>
          <Pressable onPress={() => setSel(todayIso)} accessibilityRole="button" accessibilityLabel="Go to today" style={{ minHeight: 44, paddingHorizontal: 18, borderRadius: 12, borderWidth: 1, borderColor: t.line, justifyContent: "center", marginLeft: 4 }}>
            <Text style={{ color: t.text, fontSize: type.body, fontWeight: "600" }}>Today</Text>
          </Pressable>
        </View>

        <View style={{ flexDirection: "row", borderWidth: 1, borderColor: t.line, borderRadius: 16, padding: 6, marginTop: 8 }}>
          {VIEWS.map((v) => (
            <Pressable hitSlop={HIT} key={v.key} onPress={() => setView(v.key)} accessibilityRole="tab" accessibilityState={{ selected: view === v.key }}
              style={{ flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 11, backgroundColor: view === v.key ? t.seg : "transparent" }}>
              <Text style={{ color: view === v.key ? t.text : t.sub, fontSize: type.body, fontWeight: view === v.key ? "600" : "400" }}>{v.label}</Text>
            </Pressable>
          ))}
        </View>

        <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 14, display: monthGrid ? "none" : "flex" }}>
          {strip.map((iso, i) => {
            const on = iso === sel;
            const dc = dot(iso);
            return (
              <Pressable hitSlop={HIT} key={iso} onPress={() => setSel(iso)} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${WD[i]} ${fromISO(iso).getDate()}`}
                style={{ width: 48, height: 72, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: on ? t.accent : "transparent" }}>
                <Text style={{ color: on ? t.onAccent : t.sub, fontSize: type.small }}>{WD[i]}</Text>
                <Text style={{ color: on ? t.onAccent : t.text, fontSize: 22, fontFamily: mono, marginVertical: 2 }}>{fromISO(iso).getDate()}</Text>
                <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: dc ? (on ? t.onAccent : dc) : "transparent" }} />
              </Pressable>
            );
          })}
        </View>

        {error ? (
          <Pressable onPress={reload} accessibilityRole="button" style={{ borderWidth: 1, borderColor: t.danger, borderRadius: 12, padding: 14, marginTop: 14 }}>
            <Text style={{ color: t.danger, fontSize: type.small }}>{error}</Text>
            <Text style={{ color: t.text, fontSize: type.small, fontWeight: "700", marginTop: 4 }}>Retry</Text>
          </Pressable>
        ) : null}
        {body}
      </ScrollView>
      {data ? (
        <View style={{ borderTopWidth: 1, borderColor: t.line, paddingVertical: 14, alignItems: "center" }}>
          <Text style={{ color: t.sub, fontSize: type.small }}>{"\uD83D\uDD12"} {synced}</Text>
        </View>
      ) : null}
    </View>
  );
}
