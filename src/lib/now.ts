import { useEffect, useState } from "react";

/** Current time, refreshed every `everyMs`: keeps the "now" line and "today" right without a reload. */
export function useNow(everyMs = 60_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), everyMs);
    return () => window.clearInterval(id);
  }, [everyMs]);
  return now;
}
