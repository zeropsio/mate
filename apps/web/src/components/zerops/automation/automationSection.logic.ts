/**
 * What the head of a project's Automation says: what feeds it, each once by its own name, and the
 * one thing that stops it in words, with the press that mends it.
 */
import { oneOrMany } from "@t3tools/shared/listWords";

import type { SourceRow } from "../projectAutomation/projectAutomation.logic";
import type { AutomationTrouble } from "./automationStanding";
import type { SourceKind } from "./sourceKinds";

/** One thing that feeds a project's Automation. */
export interface Feed {
  readonly key: string;
  readonly kind: SourceKind | "board";
  readonly name: string;
  /** The label its issues carry. */
  readonly label?: string | undefined;
  /** How many tasks wait for a Mate there. */
  readonly waiting: number;
  /** The app it comes through is no longer connected. */
  readonly disconnected: boolean;
}

/** What feeds it: the Board first and always; webhooks and schedules one by its name, more counted. */
export function feedsOf(rows: ReadonlyArray<SourceRow>, waiting: number): ReadonlyArray<Feed> {
  const feeds: Array<Feed> = [
    { key: "board", kind: "board", name: "The Board", waiting, disconnected: false },
  ];
  const many = (kind: "webhook" | "schedule") => {
    const of = rows.filter((row) => row.kind === kind);
    const [first] = of;
    if (first === undefined) return;
    feeds.push({
      key: kind,
      kind,
      name: oneOrMany(of.length, first.title, `${String(of.length)} ${kind}s`),
      waiting: 0,
      disconnected: false,
    });
  };
  for (const row of rows) {
    if (row.kind === "github")
      feeds.push({
        key: row.key,
        kind: row.kind,
        name: (row.detail ?? row.title).split("/").at(-1) ?? row.title,
        label: row.label,
        waiting: 0,
        disconnected: false,
      });
    if (row.kind === "slack" || row.kind === "discord")
      feeds.push({
        key: row.key,
        kind: row.kind,
        name: row.title.replace(/^#/u, ""),
        waiting: 0,
        disconnected: row.disconnected,
      });
  }
  many("webhook");
  many("schedule");
  return feeds;
}

/** What stops it, and the press that mends it for who may (`admin`). */
export function troubleSaid(
  trouble: AutomationTrouble,
  admin: boolean,
): {
  readonly words: string;
  readonly tone: "warning" | "danger" | "neutral";
  readonly press?: string;
} {
  switch (trouble.kind) {
    case "key":
      return admin
        ? { words: "No key", tone: "warning", press: "Set the key" }
        : { words: "An Owner or Admin sets its key", tone: "warning" };
    case "budget":
      return { words: "Budget reached", tone: "danger" };
    case "no-mates":
      return {
        words:
          trouble.waiting === 0
            ? "No Mates yet"
            : oneOrMany(trouble.waiting, "1 task waits", `${String(trouble.waiting)} tasks wait`),
        tone: "neutral",
        ...(admin ? { press: "Add Mates" } : {}),
      };
    case "source":
      return {
        words: `${trouble.source === "slack" ? "Slack" : "Discord"} is not connected`,
        tone: "warning",
      };
  }
}
