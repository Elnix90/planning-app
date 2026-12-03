import { invoke as tauriInvoke } from "@tauri-apps/api/core";
import { frenchError } from "./errors";
import type { ActionResult, Advice, EventDetail, ModuleView, Person, Profile, Settings, WeekItem } from "./types";

/** Every failure reaches the UI as a French sentence (see errors.ts). */
async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await tauriInvoke<T>(cmd, args);
  } catch (e) {
    throw frenchError(e);
  }
}

const translated = (r: ActionResult): ActionResult => (r.error ? { ...r, error: frenchError(r.error) } : r);

// One typed wrapper per Rust command (src-tauri/src/main.rs).
export const api = {
  profile: () => invoke<Profile>("profile"),
  week: (start: string, end: string) => invoke<WeekItem[]>("week", { start, end }),
  modules: () => invoke<ModuleView[]>("modules"),
  eventDetail: (id: number) => invoke<EventDetail>("event_detail", { id }),
  advice: (start: string) => invoke<Advice>("advice", { start }),
  register: (id: number, slot: number | null, dryRun: boolean, allowOverlap = false) =>
    invoke<ActionResult>("register", { id, slot, dryRun, allowOverlap }).then(translated),
  unregister: (id: number, dryRun: boolean) => invoke<ActionResult>("unregister", { id, dryRun }).then(translated),
  getSettings: () => invoke<Settings>("get_settings"),
  saveSettings: (settings: Settings) => invoke<void>("save_settings", { newSettings: settings }),
  getRefused: () => invoke<number[]>("get_refused"),
  setRefused: (ids: number[]) => invoke<void>("set_refused", { ids }),
  writesEnabled: () => invoke<boolean>("writes_enabled"),
  eventAttendees: (id: number) => invoke<Person[]>("event_attendees", { id }),
  /** Activities of a followed person ticked in Règles, rebuilt from the attendee lists of every cursus. */
  personWeek: (name: string, start: string, end: string) => invoke<WeekItem[]>("person_week", { name, start, end }),
  /** Activities of a promotion listed in Règles ("cursusCode:promotion"). */
  promotionWeek: (promotion: string, start: string, end: string) =>
    invoke<WeekItem[]>("promotion_week", { promotion, start, end }),
  /** Followed people per event id (events without any are absent). */
  followedIn: (ids: number[]) => invoke<Record<string, string[]>>("followed_in", { ids }),
  /** Drops the backend's short read cache (before a refresh). */
  clearCache: () => invoke<void>("clear_cache"),
};
