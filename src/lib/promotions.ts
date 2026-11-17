// Promotions whose planning can be shown, stored as "cursusCode:promotion" (the `promotions`
// filter of /events), e.g. "PGE:2029".

const PAIR = /^[A-Za-z0-9_-]+:\d{4}$/;

/** "2029" means that promotion of my own cursus; "MSC:2027" is taken as is. Null if unreadable. */
export function parsePromotion(raw: string, myCursus: string | null): string | null {
  const text = raw.trim().replace(/\s+/g, "");
  if (/^\d{4}$/.test(text)) return myCursus ? `${myCursus}:${text}` : null;
  return PAIR.test(text) ? text : null;
}

/** "Promotion 2029" for my cursus, "MSC 2027" for another one. */
export function promotionLabel(pair: string, myCursus: string | null): string {
  const [cursus, year] = pair.split(":");
  return cursus === myCursus ? `Promotion ${year}` : `${cursus} ${year}`;
}
