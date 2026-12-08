import { Alert, Text, View } from "react-native";
import { API_URL, clearSession } from "../api";
import { type, useAuth, useTheme } from "../theme";
import { Btn, Screen, Section } from "../ui/kit";

export function Settings() {
  const t = useTheme();
  const { signOut } = useAuth();

  function confirmSignOut() {
    Alert.alert("Sign out?", "You will need your ID and password to sign in again.", [
      { text: "Cancel", style: "cancel" },
      { text: "Sign out", style: "destructive", onPress: async () => { await clearSession(); signOut(); } },
    ]);
  }

  return (
    <Screen title="Settings">
      <Section title="Server">
        <View style={{ padding: 16 }}>
          <Text selectable style={{ color: t.text, fontSize: type.body }}>{API_URL}</Text>
          <Text style={{ color: t.sub, fontSize: type.small, marginTop: 6 }}>All traffic uses HTTPS. Your sign-in is stored in Android secure storage.</Text>
        </View>
      </Section>
      <Section title="Account">
        <View style={{ padding: 16 }}><Btn label="Sign out" kind="danger" onPress={confirmSignOut} /></View>
      </Section>
      <Text style={{ color: t.faint, fontSize: type.tiny, textAlign: "center" }}>Reachify 1.0</Text>
    </Screen>
  );
}
