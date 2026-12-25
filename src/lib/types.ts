import type { Day, Time } from "./day";

export type Area = { id: string; name: string; archived: boolean };

export type ItemKind = "task" | "decision";
export type ItemStatus = "open" | "done" | "dropped";

export type ItemInput = {
  kind: ItemKind;
  title: string;
  note: string;
  areaId: string | null;
  /** Uvek stvarni kalendarski datum. */
  dueDate: Day | null;
  dueTime: Time | null;
  endTime: Time | null;
};

export type Item = ItemInput & { id: string; status: ItemStatus; areaName: string | null };

/** Ranije upisana obaveza koja može da se doda jednim dodirom. */
export type Suggestion = Pick<ItemInput, "title" | "kind" | "areaId" | "dueTime" | "endTime">;

export type HabitSchedule = "daily" | "weekdays" | "weekly_count";

export type HabitInput = {
  name: string;
  areaId: string | null;
  schedule: HabitSchedule;
  /** 1 = ponedeljak ... 7 = nedelja; samo za "weekdays" */
  weekdays: number[] | null;
  /** Samo za "weekly_count" */
  weeklyTarget: number | null;
};

export type Habit = HabitInput & {
  id: string;
  areaName: string | null;
  startedOn: Day;
  /** Dani u poslednjih 12 nedelja kad je navika urađena. */
  days: Day[];
};

/** Rezultat akcije. Bez `error` je uspešna. */
export type ActionResult = { error?: string };
