import { invoke } from "@tauri-apps/api/core";
import type { ActionResult, Advice, EventDetail, ModuleView, Profile, Settings, WeekItem } from "./types";

// One typed wrapper per Rust command (src-tauri/src/main.rs).
export const api = {
  profile: () => invoke<Profile>("profile"),
  week: (start: string, end: string) => invoke<WeekItem[]>("week", { start, end }),
  modules: () => invoke<ModuleView[]>("modules"),
  eventDetail: (id: number) => invoke<EventDetail>("event_detail", { id }),
  advice: (start: string) => invoke<Advice>("advice", { start }),
  register: (id: number, slot: number | null, dryRun: boolean, allowOverlap = false) =>
    invoke<ActionResult>("register", { id, slot, dryRun, allowOverlap }),
  unregister: (id: number, dryRun: boolean) => invoke<ActionResult>("unregister", { id, dryRun }),
  getSettings: () => invoke<Settings>("get_settings"),
  saveSettings: (settings: Settings) => invoke<void>("save_settings", { newSettings: settings }),
  getRefused: () => invoke<number[]>("get_refused"),
  setRefused: (ids: number[]) => invoke<void>("set_refused", { ids }),
  writesEnabled: () => invoke<boolean>("writes_enabled"),
};
