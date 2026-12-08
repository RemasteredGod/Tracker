import { Pressable, View } from "react-native";
import { Text } from "../ui/Text";
import { useNav } from "../nav";
import { MIN_TAP, type, useTheme } from "../theme";
import { Icon } from "../ui/kit";

/** Header with a back link, used by screens pushed over the tabs. */
export function PushedHeader({ title, back = "Dashboard" }: { title?: string; back?: string }) {
  const t = useTheme();
  const { pop } = useNav();
  return (
    <View style={{ paddingHorizontal: 12, paddingTop: 4 }}>
      <Pressable onPress={pop} accessibilityRole="button" accessibilityLabel={`Back to ${back}`}
        style={{ flexDirection: "row", alignItems: "center", minHeight: MIN_TAP, paddingHorizontal: 8 }}>
        <Icon name="back" color={t.sub} size={22} />
        <Text style={{ color: t.sub, fontSize: type.body, marginLeft: 4 }}>{back}</Text>
      </Pressable>
      {title ? <Text accessibilityRole="header" style={{ color: t.text, fontSize: type.title, fontWeight: "700", paddingHorizontal: 8, letterSpacing: -0.4 }}>{title}</Text> : null}
    </View>
  );
}
