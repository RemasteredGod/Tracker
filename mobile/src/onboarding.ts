import AsyncStorage from "@react-native-async-storage/async-storage";

/** Onboarding state kept on this phone only. "done" = the 3-step intro was finished or skipped; "spotlight" = the habit tip on Today is still to show. */
const DONE = "reachify_onboarded";
const SPOT = "reachify_spotlight";

export const isOnboarded = (): Promise<boolean> => AsyncStorage.getItem(DONE).then((v) => v === "1").catch(() => true);
export const finishOnboarding = async (spotlight: boolean) => {
  await AsyncStorage.setItem(DONE, "1").catch(() => {});
  if (spotlight) await AsyncStorage.setItem(SPOT, "1").catch(() => {});
};
export const replayOnboarding = () => AsyncStorage.removeItem(DONE).catch(() => {});
export const spotlightPending = (): Promise<boolean> => AsyncStorage.getItem(SPOT).then((v) => v === "1").catch(() => false);
export const clearSpotlight = () => AsyncStorage.removeItem(SPOT).catch(() => {});
