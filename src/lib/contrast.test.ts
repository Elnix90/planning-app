// Every theme keeps text readable: WCAG AA, 4.5:1, for each text colour on each background.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../index.css", import.meta.url), "utf8");
/** Theme ids offered on the settings page (read as text: prefs.ts needs a browser window). */
const offered = [...readFileSync(new URL("./prefs.ts", import.meta.url), "utf8").matchAll(/\{ id: "([\w-]+)", label:/g)]
  .map((m) => m[1])
  .filter((id) => id !== "system");

/** Colour tokens of each theme: the default one (@theme) and every [data-theme="…"] block. */
function themes(): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {};
  const blocks = [...css.matchAll(/(@theme|:root\[data-theme="([\w-]+)"\])\s*\{([^}]*)\}/g)];
  for (const [, , name, body] of blocks) {
    const vars: Record<string, string> = {};
    for (const [, key, value] of body.matchAll(/--color-([\w-]+):\s*(#[0-9a-fA-F]{6})/g)) vars[key] = value;
    out[name ?? "night"] = vars;
  }
  return out;
}

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function ratio(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const TEXT = ["fg", "muted", "faint", "accent", "blue", "green", "yellow", "red"];
const BACKGROUNDS = ["bg", "card"];

describe("theme contrast", () => {
  const all = themes();

  it("finds every theme of the settings page", () => {
    // Every theme of the settings page has its colours, and every colour block is a known theme.
    expect(offered.length).toBeGreaterThan(10);
    expect(Object.keys(all).sort()).toEqual([...offered].sort());
  });

  for (const [name, vars] of Object.entries(all)) {
    it(`${name}: text colours reach 4.5:1 on its backgrounds`, () => {
      const failures = TEXT.flatMap((t) =>
        BACKGROUNDS.filter((b) => vars[t] && vars[b] && ratio(vars[t], vars[b]) < 4.5).map(
          (b) => `${t} on ${b}: ${ratio(vars[t], vars[b]).toFixed(2)}`,
        ),
      );
      expect(failures).toEqual([]);
    });
  }
});
