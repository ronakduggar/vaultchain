import { Alert as NativeAlert, AlertButton, Platform } from "react-native";

// react-native-web's Alert does nothing, so use browser dialogs on web.
export const Alert = {
  alert(title: string, message?: string, buttons?: AlertButton[]): void {
    if (Platform.OS !== "web") {
      NativeAlert.alert(title, message, buttons);
      return;
    }
    const w = globalThis as any;
    const text = message ? `${title}\n\n${message}` : title;
    const cancel = buttons?.find((b) => b.style === "cancel");
    const action = buttons?.find((b) => b.style !== "cancel");
    if (cancel && action) {
      if (w.confirm(text)) action.onPress?.();
      else cancel.onPress?.();
      return;
    }
    w.alert(text);
    action?.onPress?.();
  },
};
