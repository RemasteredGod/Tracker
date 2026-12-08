import { useRef } from "react";
import { Animated, PanResponder, Pressable, View } from "react-native";
import { Text } from "./Text";
import type { TaskRow } from "../api";
import { MIN_TAP, mono, priorityColor, type, useTheme } from "../theme";
import { Icon } from "./kit";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** "Wed 2 Dec" from "2026-12-02". */
export function dayLabel(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${DAYS[new Date(y, m - 1, d).getDay()]} ${d} ${MONTHS[m - 1]}`;
}
const SWIPE = 90;

/**
 * One task row (design 06). Swipe right past 90px to mark it done; the tick also works.
 * `mode` picks the first meta item: overdue rows show the date, others the time.
 */
export function SwipeTask({ task, overdue, showDate, onDone, onOpen, disabled }: {
  task: TaskRow; overdue?: boolean; showDate?: boolean; onDone: () => void; onOpen: () => void; disabled?: boolean;
}) {
  const t = useTheme();
  const x = useRef(new Animated.Value(0)).current;
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const isDone = task.status === "done";
  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => g.dx > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 2,
    onPanResponderMove: (_, g) => x.setValue(Math.max(0, g.dx)),
    onPanResponderRelease: (_, g) => {
      if (g.dx > SWIPE) Animated.timing(x, { toValue: 400, duration: 150, useNativeDriver: true }).start(() => { doneRef.current(); x.setValue(0); });
      else Animated.spring(x, { toValue: 0, useNativeDriver: true }).start();
    },
    onPanResponderTerminate: () => Animated.spring(x, { toValue: 0, useNativeDriver: true }).start(),
  })).current;

  const when = isDone
    ? `done ${task.completed_at ? new Date(task.completed_at).toTimeString().slice(0, 5) : ""}`.trim()
    : showDate && task.due_date ? `${dayLabel(task.due_date)}${task.due_time ? ` ${task.due_time.slice(0, 5)}` : ""}` : task.due_time ? task.due_time.slice(0, 5) : "";
  const ring = isDone ? t.faint : overdue ? t.warn : priorityColor(t, task.priority);
  const meta: string[] = [];
  if (task.subtasks && task.subtasks.total) meta.push(`${task.subtasks.done}/${task.subtasks.total}`);
  if (task.goal_title) meta.push(`\u25CE ${task.goal_title}`);
  for (const tag of task.tags ?? []) meta.push(`#${tag}`);
  if (task.repeat) meta.push(`\u21BB ${task.repeat}`);

  return (
    <View style={{ borderBottomWidth: 1, borderColor: t.divider }}>
      {!isDone && !disabled ? (
        <View style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 150, backgroundColor: t.accent, flexDirection: "row", alignItems: "center", paddingLeft: 24 }}>
          <Icon name="check" color={t.onAccent} size={22} />
          <Text style={{ color: t.onAccent, fontWeight: "700", fontSize: 18, marginLeft: 10 }}>Done</Text>
        </View>
      ) : null}
      <Animated.View {...(disabled || isDone ? {} : pan.panHandlers)} style={{ transform: [{ translateX: x }], backgroundColor: t.bg, flexDirection: "row", alignItems: "center", minHeight: 64 }}>
        <Pressable onPress={onDone} disabled={disabled} accessibilityRole="checkbox" accessibilityState={{ checked: isDone }}
          accessibilityLabel={`${isDone ? "Reopen" : "Complete"} ${task.title}`} style={{ width: MIN_TAP, height: MIN_TAP, justifyContent: "center" }}>
          <View style={{ width: 26, height: 26, borderRadius: 13, borderWidth: isDone ? 0 : 2, borderColor: ring, backgroundColor: isDone ? t.line : "transparent", alignItems: "center", justifyContent: "center" }}>
            {isDone ? <Icon name="check" color={t.sub} size={16} /> : null}
          </View>
        </Pressable>
        <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`Edit ${task.title}`} style={{ flex: 1, paddingVertical: 10, paddingRight: 8, minHeight: MIN_TAP, justifyContent: "center" }}>
          <Text style={{ color: isDone ? t.faint : t.text, fontSize: 18, textDecorationLine: isDone ? "line-through" : "none" }}>{task.title}</Text>
          {when || meta.length ? (
            <Text numberOfLines={1} style={{ fontFamily: mono, fontSize: type.small, marginTop: 4, color: t.sub }}>
              {when ? <Text style={{ color: overdue && !isDone ? t.warn : t.sub }}>{when}</Text> : null}
              {when && meta.length ? "  \u00b7  " : ""}
              {meta.join("  \u00b7  ")}
            </Text>
          ) : null}
        </Pressable>
      </Animated.View>
    </View>
  );
}
