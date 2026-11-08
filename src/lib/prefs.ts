// App preferences (look, notifications, behaviour). Stored in the webview's localStorage,
// separate from the planning rules (rules.md), which the /planning agent also reads.

import { createContext, useContext } from "react";

export type ThemeId = "system" | "night" | "mocha" | "nord" | "day" | "latte";
export type StartPage = "inbox" | "week";

export interface Prefs {
  theme: ThemeId;
  transparency: boolean;
  startPage: StartPage;
  refreshMinutes: number;
  notifyChanges: boolean;
  notifyProposals: boolean;
  reminderMinutes: number; // 0 = no reminder
  leaveReminder: boolean; // 5 min before my slot / the activity
  hourStart: number;
  hourEnd: number;
}

export const isLinux = /linux/i.test(navigator.userAgent) && !/android/i.test(navigator.userAgent);

export const DEFAULT_PREFS: Prefs = {
  theme: "night",
  transparency: isLinux,
  startPage: "inbox",
  refreshMinutes: 5,
  notifyChanges: true,
  notifyProposals: true,
  reminderMinutes: 30,
  leaveReminder: true,
  hourStart: 8,
  hourEnd: 19,
};

export const THEMES: { id: ThemeId; label: string; dark: boolean | null; swatch: string[] }[] = [
  { id: "system", label: "Système", dark: null, swatch: ["#101018", "#e1e2e7", "#bb9af7"] },
  { id: "night", label: "Tokyo Night", dark: true, swatch: ["#101018", "#c0caf5", "#bb9af7"] },
  { id: "mocha", label: "Catppuccin Mocha", dark: true, swatch: ["#1e1e2e", "#cdd6f4", "#cba6f7"] },
  { id: "nord", label: "Nord", dark: true, swatch: ["#2e3440", "#eceff4", "#88c0d0"] },
  { id: "day", label: "Tokyo Night Day", dark: false, swatch: ["#e1e2e7", "#3760bf", "#9854f1"] },
  { id: "latte", label: "Catppuccin Latte", dark: false, swatch: ["#eff1f5", "#4c4f69", "#8839ef"] },
];

const KEY = "planning.prefs";

/** localStorage can be missing or throw (private mode, cleared data): defaults are always usable. */
export function loadPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...DEFAULT_PREFS, ...JSON.parse(raw) } : DEFAULT_PREFS;
  } catch {
    return DEFAULT_PREFS;
  }
}

export function savePrefs(p: Prefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* preferences then last for this session only */
  }
}

const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");

/** Applies theme + transparency to <html>; "system" follows the OS light/dark setting. */
export function applyTheme(p: Prefs) {
  const id = p.theme === "system" ? (darkQuery.matches ? "night" : "day") : p.theme;
  const root = document.documentElement;
  if (id === "night") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", id);
  root.setAttribute("data-transparent", String(isLinux && p.transparency));
}

export function onSystemThemeChange(cb: () => void) {
  darkQuery.addEventListener("change", cb);
  return () => darkQuery.removeEventListener("change", cb);
}

export const PrefsContext = createContext<{ prefs: Prefs; setPrefs: (p: Partial<Prefs>) => void }>({
  prefs: DEFAULT_PREFS,
  setPrefs: () => {},
});

export const usePrefs = () => useContext(PrefsContext);
