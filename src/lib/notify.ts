// Desktop notifications through tauri-plugin-notification (Linux, Windows, macOS).
// Outside Tauri (tests in a browser) every call is a silent no-op.

import { isPermissionGranted, requestPermission, sendNotification } from "@tauri-apps/plugin-notification";

const inTauri = () => "__TAURI_INTERNALS__" in window;

export type Permission = "granted" | "denied" | "unknown";

export async function permission(): Promise<Permission> {
  if (!inTauri()) return "unknown";
  try {
    return (await isPermissionGranted()) ? "granted" : "unknown";
  } catch {
    return "unknown";
  }
}

export async function askPermission(): Promise<Permission> {
  if (!inTauri()) return "unknown";
  try {
    const r = await requestPermission();
    return r === "granted" ? "granted" : r === "denied" ? "denied" : "unknown";
  } catch {
    return "unknown";
  }
}

export async function notify(title: string, body: string) {
  if (!inTauri()) return;
  try {
    if (!(await isPermissionGranted())) {
      if ((await requestPermission()) !== "granted") return;
    }
    sendNotification({ title, body });
  } catch {
    /* notifications unavailable: the in-app toast still shows the change */
  }
}
