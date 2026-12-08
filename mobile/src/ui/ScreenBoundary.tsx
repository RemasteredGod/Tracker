import { Component, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { Text } from "./Text";
import { useTheme } from "../theme";

function Card({ onRetry }: { onRetry: () => void }) {
  const t = useTheme();
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24, backgroundColor: t.bg }}>
      <View style={{ borderWidth: 1, borderColor: t.danger, borderRadius: 16, padding: 20, alignItems: "center", alignSelf: "stretch" }}>
        <Text accessibilityRole="alert" style={{ color: t.text, fontSize: 18, fontWeight: "700" }}>Something went wrong</Text>
        <Pressable onPress={onRetry} accessibilityRole="button" style={{ minHeight: 48, paddingHorizontal: 28, borderRadius: 12, borderWidth: 1, borderColor: t.line, justifyContent: "center", marginTop: 14 }}>
          <Text style={{ color: t.text, fontSize: 16, fontWeight: "600" }}>Retry</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** Catches a render error in one screen so the rest of the app stays up. Retry mounts the screen again. */
export class ScreenBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: unknown) { console.warn("Screen error", e); }
  render() { return this.state.failed ? <Card onRetry={() => this.setState({ failed: false })} /> : this.props.children; }
}
