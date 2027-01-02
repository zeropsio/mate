import { countWords, oneOrMany } from "@t3tools/shared/listWords";

/** A kind of source a project takes tasks from. */
export type SourceKind = "github" | "slack" | "discord" | "webhook" | "schedule";

/** The source kinds a project can take tasks from, in the words *Add* offers them in. */
export const SOURCE_KINDS: ReadonlyArray<{ readonly kind: SourceKind; readonly label: string }> = [
  { kind: "github", label: "GitHub issues" },
  { kind: "slack", label: "Slack channel" },
  { kind: "discord", label: "Discord channel" },
  { kind: "webhook", label: "Webhook" },
  { kind: "schedule", label: "Schedule" },
];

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
