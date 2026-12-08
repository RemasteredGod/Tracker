import { Pressable, Text, View } from "react-native";
import { useNav } from "../nav";
import { MIN_TAP, type, useTheme } from "../theme";
import { Empty, Icon } from "../ui/kit";

/** Header with a back link, used by screens pushed over the tabs. */
export function PushedHeader({ title, back = "Dashboard" }: { title?: string; back?: string }) {
  const t = useTheme();
  const { pop } = useNav();
  return (
    <View style={{ paddingHorizontal: 8, paddingTop: 4 }}>
      <Pressable onPress={pop} accessibilityRole="button" accessibilityLabel={`Back to ${back}`}
        style={{ flexDirection: "row", alignItems: "center", minHeight: MIN_TAP, paddingHorizontal: 8 }}>
        <Icon name="back" color={t.sub} size={20} />
        <Text style={{ color: t.sub, fontSize: type.body, marginLeft: 4 }}>{back}</Text>
      </Pressable>
      {title ? <Text accessibilityRole="header" style={{ color: t.text, fontSize: type.title, fontWeight: "700", paddingHorizontal: 8, letterSpacing: -0.4 }}>{title}</Text> : null}
    </View>
  );
}

function Placeholder({ title, back, text }: { title: string; back?: string; text: string }) {
  const t = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <PushedHeader title={title} back={back} />
      <Empty text={text} hint="Coming in a later step." icon="today" />
    </View>
  );
}

export const Growth = () => <Placeholder title="Growth" text="Growth is not built yet" />;
export const GoalDetail = ({ id }: { id: string }) => <Placeholder title="Goal" back="Goals" text={`Goal ${id.slice(0, 8)}`} />;
