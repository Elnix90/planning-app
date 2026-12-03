import { describe, expect, it } from "vitest";
import { withMySlot } from "./slots";
import type { WeekItem } from "./types";

const item = (id: number, registered: boolean, usesSlots: boolean): WeekItem => ({
  event: {
    id,
    title: "Mid-term ORGANIZED",
    module: { unitInstanceId: 1, code: "G-PRO-100", name: "P" },
    start: "2026-11-05T12:00+01:00",
    end: "2026-11-05T16:00+01:00",
    registered,
    registrationClosesAt: "2026-11-01T00:00+01:00",
    registrationOpen: true,
    seats: { registered: 1, max: 40, full: false },
    usesSlots,
    slotsCount: 12,
    isExam: false,
  },
  rule: { hidden: false, reason: "", recommended: false, people: [] },
});

const slot = { start: "2026-11-05T14:10+01:00", end: "2026-11-05T14:30+01:00" };

describe("withMySlot", () => {
  it("draws my slot instead of the whole activity", () => {
    const [out] = withMySlot([item(1, true, true)], { 1: slot });
    expect([out.event.start, out.event.end]).toEqual([slot.start, slot.end]);
  });

  it("keeps the full range without a known slot, or once I am no longer registered", () => {
    expect(withMySlot([item(1, true, true)], {})[0].event.start).toBe("2026-11-05T12:00+01:00");
    expect(withMySlot([item(1, false, true)], { 1: slot })[0].event.start).toBe("2026-11-05T12:00+01:00");
  });
});
