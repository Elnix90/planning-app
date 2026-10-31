// One colour per Epitech unit family, read from the module code ("G-CPE-110" -> "CPE").
// The actual hues live in index.css (--mod-*), so every theme can tune them for contrast.

const KNOWN = new Set(["CPE", "MUL", "MAT", "PSU", "CUS", "INN", "ADM", "PRO", "ENG"]);

export function familyOf(code: string) {
  return code.split("-")[1] ?? code;
}

export function moduleColor(code: string) {
  const family = familyOf(code);
  return KNOWN.has(family) ? `var(--mod-${family.toLowerCase()})` : "var(--mod-x)";
}

export const EXAM_COLOR = "var(--color-red)";

/** A colour (hex or var()) at a given opacity, mixed by the browser. */
export function tint(color: string, alpha: number) {
  return `color-mix(in srgb, ${color} ${Math.round(alpha * 100)}%, transparent)`;
}
