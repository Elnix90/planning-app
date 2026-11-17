// Mirrors the camelCase JSON of planning-core (crates/planning-core/src).

export interface ModuleRef {
  unitInstanceId: number;
  code: string;
  name: string;
}

export interface Seats {
  registered: number;
  max: number | null;
  full: boolean;
}

export interface EventView {
  id: number;
  title: string;
  module: ModuleRef;
  start: string; // local ISO, e.g. 2026-10-27T13:00+01:00
  end: string;
  registered: boolean;
  registrationClosesAt: string;
  registrationOpen: boolean;
  seats: Seats;
  usesSlots: boolean;
  slotsCount: number;
  isExam: boolean;
}

export interface Classification {
  hidden: boolean;
  reason: string;
  recommended: boolean;
  people: string[];
}

/** An activity of the week with what the rules say about it. */
export interface WeekItem {
  event: EventView;
  rule: Classification;
}

export interface ModuleView {
  unitInstanceId: number;
  unitCode: string;
  name: string;
  registered: boolean;
  registrationClosesAt: string;
  registrationOpen: boolean;
}

export interface SlotView {
  id: number;
  start: string;
  end: string;
  taken: boolean;
  mine: boolean;
  /** Free but not open yet: slots fill in order and an earlier block still has room. */
  locked: boolean;
}

export interface EventDetail {
  event: EventView;
  description: string;
  slots: SlotView[];
  moduleRegistered: boolean;
}

export interface Conflict {
  id: number;
  title: string;
  start: string;
}

export interface ActionResult {
  ok: boolean;
  dryRun: boolean;
  error: string | null;
  conflicts: Conflict[] | null;
  would: Record<string, unknown> | null;
  done: Record<string, unknown> | null;
}

export interface Pick {
  ev: EventView;
  score: number;
  reasons: string[];
  recommended: boolean;
}

export interface SkipCount {
  reason: string;
  count: number;
}

export interface ModuleAdvice {
  module: ModuleView;
  days: number;
  matches: number;
  urgent: boolean;
}

export interface Advice {
  picks: Pick[];
  skipped: SkipCount[];
  modules: ModuleAdvice[];
}

export interface Settings {
  always: string[];
  people: string[];
  never: string[];
  noWeekends: boolean;
  earliestHour: number;
  latestHour: number;
  maxOptionalPerDay: number;
  avoidOverlaps: boolean;
  alertDays: number;
  /** Followed people whose schedule can be shown in Semaine (app only, not in rules.md). */
  schedules: string[];
  /** Promotions whose planning can be shown in Semaine, as "cursusCode:promotion". */
  promotions: string[];
}

export interface Profile {
  login: string;
  firstname: string;
  lastname: string;
  cursus: string;
  semester: number;
  cursusSchoolYear: number;
}

/** Someone registered to an event (shown in the app only, never sent to the agent). */
export interface Person {
  firstname: string;
  lastname: string;
  login: string;
  slot: string | null;
  me: boolean;
  followed: boolean;
}
