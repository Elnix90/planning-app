import { describe, expect, it } from "vitest";
import { frenchError } from "./errors";
import { addDays, isoWeek, minutesOf, rangeLabel, upcomingMonday, ymd } from "./format";
import { layoutDay } from "./layout";
import { fold, matchesAll } from "./text";
import type { EventView, WeekItem } from "./types";
import { diffPlanning } from "./watcher";

const item = (id: number, start: string, end: string): WeekItem => ({
  event: {
    id,
    title: `A${id}`,
    module: { unitInstanceId: 1, code: "G-CPE-110", name: "C" },
    start: `2026-11-02T${start}+01:00`,
    end: `2026-11-02T${end}+01:00`,
    registered: true,
    registrationClosesAt: "2026-11-01T00:00+01:00",
    registrationOpen: true,
    seats: { registered: 1, max: 10, full: false },
    usesSlots: false,
    slotsCount: 0,
    isExam: false,
  } satisfies EventView,
  rule: { hidden: false, reason: "", recommended: false, people: [] },
});

describe("layoutDay", () => {
  it("gives separate activities the full width", () => {
    const out = layoutDay([item(1, "09:00", "10:00"), item(2, "10:00", "11:00")]);
    expect(out.map((p) => [p.col, p.cols])).toEqual([
      [0, 1],
      [0, 1],
    ]);
  });

  it("puts overlapping activities side by side", () => {
    const out = layoutDay([item(1, "09:00", "12:00"), item(2, "09:30", "10:00"), item(3, "11:00", "11:30")]);
    const byId = Object.fromEntries(out.map((p) => [p.event.id, [p.col, p.cols]]));
    expect(byId[1]).toEqual([0, 2]);
    expect(byId[2]).toEqual([1, 2]);
    expect(byId[3]).toEqual([1, 2]); // column 1 is free again at 11:00
  });
});

describe("diffPlanning", () => {
  const ev = (start: string) => ({ title: "Midterm", start: `2099-11-05T${start}+01:00`, end: `2099-11-05T17:00+01:00` });

  it("announces nothing when nothing changed", () => {
    expect(diffPlanning({ 1: ev("14:40") }, { 1: ev("14:40") })).toEqual([]);
  });

  it("detects added, moved and removed activities", () => {
    const changes = diffPlanning({ 1: ev("14:40"), 2: ev("09:00") }, { 1: ev("15:20"), 3: ev("10:00") });
    expect(changes.map((c) => c.title).sort()).toEqual(["Ajouté à ton planning", "Horaire modifié", "Retiré de ton planning"]);
  });

  it("does not announce past activities that left the 4-week window", () => {
    const past = { title: "Old", start: "2000-01-01T09:00+01:00", end: "2000-01-01T10:00+01:00" };
    expect(diffPlanning({ 9: past }, {})).toEqual([]);
  });
});

describe("dates", () => {
  it("computes ISO week numbers", () => {
    expect(isoWeek(new Date(2026, 10, 2))).toBe(45);
    expect(isoWeek(new Date(2027, 0, 1))).toBe(53); // Friday 1 Jan 2027 belongs to 2026-W53
  });

  it("opens next week on Saturday and Sunday", () => {
    expect(ymd(upcomingMonday(new Date(2026, 9, 31)))).toBe("2026-11-02"); // Saturday
    expect(ymd(upcomingMonday(new Date(2026, 10, 4)))).toBe("2026-11-02"); // Wednesday
  });

  it("formats ranges across months", () => {
    expect(rangeLabel(new Date(2026, 10, 2), 7)).toBe("du 2 au 8 novembre");
    expect(rangeLabel(new Date(2026, 10, 30), 7)).toBe("du 30 novembre au 6 décembre");
  });

  it("reads minutes from Paris ISO strings", () => {
    expect(minutesOf("2026-11-02T13:30+01:00")).toBe(810);
    expect(ymd(addDays(new Date(2026, 9, 25), 7))).toBe("2026-11-01"); // across the DST change
  });
});

describe("search", () => {
  it("ignores accents and case", () => {
    expect(fold("Défense ÉCRITE")).toBe("defense ecrite");
    expect(matchesAll("Midterm Défense - Setting Up", "defense setting")).toBe(true);
    expect(matchesAll("Midterm Défense", "defense rust")).toBe(false);
  });
});

describe("frenchError", () => {
  it("translates planning-core messages", () => {
    expect(frenchError("Event is full.")).toBe("Plus de place sur cette activité.");
    expect(frenchError("Not registered to module G-CPE-110 (register the module first).")).toBe(
      "Inscris-toi d'abord au module G-CPE-110.",
    );
  });

  it("explains network and session problems", () => {
    expect(frenchError(new Error("error sending request for url"))).toMatch(/connexion/);
    expect(frenchError("HTTP 401: Unauthorized")).toMatch(/epiplan login/);
  });

  it("keeps unknown messages as they are", () => {
    expect(frenchError("Cette activité n'est pas dans ton planning.")).toBe("Cette activité n'est pas dans ton planning.");
  });
});
