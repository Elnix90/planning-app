import { describe, expect, it } from "vitest";
import { registeredTwin, twinWarning, weekRange } from "./twins";
import type { EventView } from "./types";

const ev = (id: number, day: string, registered: boolean, title = "SUSIE", unit = 7): EventView => ({
  id,
  title,
  module: { unitInstanceId: unit, code: "G-SUS-100", name: "Susie" },
  start: `2026-11-${day}T14:00+01:00`,
  end: `2026-11-${day}T16:00+01:00`,
  registered,
  registrationClosesAt: "2026-11-01T00:00+01:00",
  registrationOpen: true,
  seats: { registered: 1, max: 20, full: false },
  usesSlots: false,
  slotsCount: 0,
  isExam: false,
});

describe("registeredTwin", () => {
  it("finds the session I already have the same week", () => {
    const mine = ev(1, "05", true);
    expect(registeredTwin(ev(2, "06", false), [mine])?.id).toBe(1);
  });

  it("ignores accents and case in the title", () => {
    expect(registeredTwin(ev(2, "06", false, "Défense"), [ev(1, "05", true, "defense")])?.id).toBe(1);
  });

  it("ignores another week, another module, another title, or a session I am not in", () => {
    const other = ev(2, "06", false);
    expect(registeredTwin(other, [ev(1, "12", true)])).toBeUndefined();
    expect(registeredTwin(other, [ev(1, "05", true, "SUSIE", 8)])).toBeUndefined();
    expect(registeredTwin(other, [ev(1, "05", true, "Kick-off")])).toBeUndefined();
    expect(registeredTwin(other, [ev(1, "05", false)])).toBeUndefined();
  });

  it("says nothing on a session I am registered to", () => {
    expect(registeredTwin(ev(2, "06", true), [ev(1, "05", true)])).toBeUndefined();
  });
});

describe("twinWarning", () => {
  it("names the activity and its day", () => {
    expect(twinWarning(ev(1, "05", true))).toBe("Tu es déjà inscrit au créneau SUSIE du jeudi 5 novembre (14:00).");
  });
});

describe("weekRange", () => {
  it("uses the Week page's key for the activity's week", () => {
    expect(weekRange("2026-11-05T14:00+01:00").key).toBe("week:2026-11-02:2026-11-09");
  });
});
