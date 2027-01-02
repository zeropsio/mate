import { countWords, oneOrMany } from "@t3tools/shared/listWords";

/** Automation's words, as its page, the Board's press and the organization's settings say them. */
export const AUTOMATION_WORDS = {
  title: "Automation",
  tasksFrom: "Tasks from",
  mates: "Mates",
  runsOn: "Runs on",
  maySpend: "May spend",
  board: "The Board",
  byHand: "Tasks added by hand",
  add: "Add",
  addMates: "Add Mates",
  noneYet: "None yet",
  /** Whose the organization's rows are, at a group's end: "Fernhill · every project". */
  everyProject: (organization: string) => `${organization} · every project`,
  waiting: (count: number) => `${String(count)} waiting`,
  tasksWait: (count: number) => `${countWords(count, "task")} ${oneOrMany(count, "waits", "wait")}`,
} as const;
