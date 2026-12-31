import { Clipboard, Platform } from "react-native";

let clearTimer: ReturnType<typeof setTimeout> | null = null;

export const copyToClipboard = async (text: string, autoClearMs = 0): Promise<void> => {
  if (
    Platform.OS === "web" &&
    typeof globalThis.navigator !== "undefined" &&
    globalThis.navigator.clipboard?.writeText
  ) {
    await globalThis.navigator.clipboard.writeText(text);
  } else if (Clipboard && typeof Clipboard.setString === "function") {
    Clipboard.setString(text);
  } else {
    throw new Error("Clipboard is unavailable on this platform");
  }

  if (clearTimer) {
    clearTimeout(clearTimer);
    clearTimer = null;
  }

  if (autoClearMs > 0) {
    clearTimer = setTimeout(() => {
      try {
        if (
          Platform.OS === "web" &&
          typeof globalThis.navigator !== "undefined" &&
          globalThis.navigator.clipboard?.writeText
        ) {
          void globalThis.navigator.clipboard.writeText("").catch(() => {});
        } else if (Clipboard && typeof Clipboard.setString === "function") {
          Clipboard.setString("");
        }
      } catch {
        // ignore clipboard clear errors
      }
      clearTimer = null;
    }, autoClearMs);
  }
};
