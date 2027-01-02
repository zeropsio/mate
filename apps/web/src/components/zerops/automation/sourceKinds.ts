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
