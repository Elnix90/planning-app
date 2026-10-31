/** Lower case, without accents: "Défense" and "defense" compare equal. */
export const fold = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** True when every word of the query appears in the text (any order, accents ignored). */
export function matchesAll(text: string, query: string) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  const hay = fold(text);
  return words.every((w) => hay.includes(w));
}
