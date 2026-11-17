import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { savedLabel } from "../components/ui";
import { cached, clearCached, peekCached, peekEntry, prefetch, restoreCached, saveNow } from "./cache";

describe("page cache", () => {
  beforeEach(clearCached);

  it("loads a key once per version, whoever asks", async () => {
    const load = vi.fn(async () => "semaine");
    // Week page and watcher at the same moment, then a page switch and back.
    const [a, b] = await Promise.all([cached("week:1", 0, load), cached("week:1", 0, load)]);
    expect(await cached("week:1", 0, load)).toBe("semaine");
    expect([a, b]).toEqual(["semaine", "semaine"]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("loads again after a refresh, and never goes back to an older version", async () => {
    let n = 0;
    const load = vi.fn(async () => ++n);
    expect(await cached("k", 0, load)).toBe(1);
    expect(await cached("k", 1, load)).toBe(2);
    // A page still rendering with the old version reuses the newer value.
    expect(await cached("k", 0, load)).toBe(2);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("keys are independent", async () => {
    const load = vi.fn(async () => 1);
    await cached("week:1", 0, load);
    await cached("week:2", 0, load);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("retries after a failure instead of remembering it", async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error("hors ligne")).mockResolvedValueOnce("ok");
    await expect(cached("k", 0, load)).rejects.toThrow("hors ligne");
    expect(await cached("k", 0, load)).toBe("ok");
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("forgets the least recently used keys beyond 60", async () => {
    const load = vi.fn(async () => 1);
    for (let i = 0; i < 61; i++) await cached(`k${i}`, 0, load);
    await cached("k60", 0, load); // still there
    await cached("k0", 0, load); // evicted: loaded again
    expect(load).toHaveBeenCalledTimes(62);
  });
});

describe("planning kept on disk", () => {
  let disk: Record<string, string>;
  beforeEach(() => {
    disk = {};
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => disk[k] ?? null,
      setItem: (k: string, v: string) => void (disk[k] = v),
      removeItem: (k: string) => void delete disk[k],
    });
    clearCached();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("comes back at launch, is shown at once and reloaded in the background", async () => {
    await cached("week:2026-11-09:2026-11-16", 0, async () => ["lundi"]);
    saveNow();
    restoreCached(); // new launch

    expect(peekCached("week:2026-11-09:2026-11-16")).toEqual(["lundi"]);
    const load = vi.fn(async () => ["lundi", "mardi"]);
    expect(await cached("week:2026-11-09:2026-11-16", 0, load)).toEqual(["lundi", "mardi"]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("offline at launch: the saved planning stays, with its date and the error", async () => {
    const loadedAt = Date.now();
    await cached("modules", 0, async () => ["B-INN"]);
    saveNow();
    restoreCached();

    await expect(cached("modules", 0, () => Promise.reject(new Error("Pas de connexion")))).rejects.toThrow();
    const entry = peekEntry("modules");
    expect(entry?.value).toEqual(["B-INN"]);
    expect(entry?.error).toContain("Pas de connexion");
    expect(entry?.at).toBeGreaterThanOrEqual(loadedAt); // the date of the first launch, not of the failure
    expect(entry?.at).toBeLessThanOrEqual(Date.now());
  });

  it("never writes other students' names to disk", async () => {
    await cached("attendees:42", 0, async () => [{ firstname: "Efe" }]);
    await cached("event:42", 0, async () => ({ id: 42 }));
    await cached("person:Sovann Dufresne:2026-11-16:2026-11-23", 0, async () => [{ title: "Bootstrap" }]);
    await cached("advice:2026-11-03", 0, async () => ({ picks: [] }));
    saveNow();
    const saved = disk["planning.cache.v1"];
    expect(saved).toContain("advice:2026-11-03");
    expect(saved).not.toContain("attendees");
    expect(saved).not.toContain("Efe");
    expect(saved).not.toContain("event:42");
    expect(saved).not.toContain("Sovann"); // a followed person's schedule stays in memory
  });

  it("works without storage", async () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("full");
      },
    });
    await cached("week:a", 0, async () => 1);
    expect(() => saveNow()).not.toThrow();
    expect(() => restoreCached()).not.toThrow();
  });
});

describe("prefetch", () => {
  beforeEach(clearCached);

  it("a preloaded week is served without a call", async () => {
    const load = vi.fn(async () => ["semaine suivante"]);
    prefetch("week:next", 0, load);
    expect(await cached("week:next", 0, load)).toEqual(["semaine suivante"]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("a failed preload is not an unhandled error, and the page retries", async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error("hors ligne")).mockResolvedValueOnce("ok");
    prefetch("week:next", 0, load);
    await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    expect(await cached("week:next", 0, load)).toBe("ok");
  });
});

describe("saved label", () => {
  const now = new Date("2026-11-03T18:00:00");
  it("says today or the day", () => {
    expect(savedLabel(new Date("2026-11-03T14:32:00").getTime(), now)).toBe("aujourd'hui à 14:32");
    expect(savedLabel(new Date("2026-11-02T09:05:00").getTime(), now)).toBe("lundi 2 novembre à 09:05");
  });
});
