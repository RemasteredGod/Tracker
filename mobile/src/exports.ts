import { Directory, Paths } from "expo-file-system";

/** Only plain names ever reach the file system, whatever the server header says. */
export const safeFileName = (name: string, fallback: string) => {
  const clean = name.replace(/[^A-Za-z0-9._-]/g, "_").replace(/^\.+/, "");
  return /^(yearlong|tracker)-/.test(clean) && clean.length <= 80 ? clean : fallback;
};

/** Delete export files left in the app cache (called after sharing, and on sign-out). */
export function wipeExportFiles(): void {
  try {
    for (const item of new Directory(Paths.cache).list()) {
      if (!(item instanceof Directory) && /^(yearlong|tracker)-/.test(item.uri.split("/").pop() ?? "")) item.delete();
    }
  } catch { /* nothing to clean, or the cache is not readable */ }
}
