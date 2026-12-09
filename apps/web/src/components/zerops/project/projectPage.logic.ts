/**
 * What a project's page says: its recent changes from the reads its overview card already takes,
 * what the live release brought from HQ's Work on the application, and its code's copies
 * elsewhere. Pure: no React.
 */
import type { AppWorkRead } from "@t3tools/client-runtime/data";
import { type GroupFlow } from "@t3tools/client-runtime/zerops";

import type { ZeropsProjectFlow } from "~/zerops/projectFlows";

import { costWords } from "@t3tools/client-runtime/zerops/work/taskStatus";
import { cardChanges, type CardChange } from "../projects/projectCard.logic";

/** How many recent changes the page holds for *All changes*. */
export const CHANGES_HELD = 40;

/**
 * The page's recent changes: the open ones first, then the merged ones newest first, each by where
 * it went — "Merged · waits for production", "Live in v0.1.3".
 */
export function pageChanges(input: {
  readonly flow: Pick<GroupFlow, "pullRequests">;
  readonly read: ZeropsProjectFlow | undefined;
}): ReadonlyArray<CardChange> {
  const { flow, read } = input;
  return cardChanges({
    open: flow.pullRequests.map((change) => change.pull),
    merged: read?.merged ?? [],
    limit: CHANGES_HELD,
  });
}

/** How many of what the live release brought are named before "+ N". */
export const BROUGHT_SHOWN = 3;

/**
 * What the release production runs brought, by title: the Work HQ says its latest landed release
 * carries (`phases.live`), when that release is the one `tag` names, each by the title its Work row
 * gives. None while HQ's answer is unread or names another release.
 */
export function liveBrought(
  work: { readonly answer: AppWorkRead["answer"] | undefined; readonly rows: AppWorkRead["rows"] },
  tag: string | undefined,
): ReadonlyArray<string> {
  const { answer, rows } = work;
  if (tag === undefined || answer?.live?.tag !== tag) return [];
  return (answer.phases.live ?? []).flatMap((key) => {
    const row = rows.get(key);
    return row === undefined ? [] : [row.title];
  });
}

/** What one automated Mate spent this month, at its card's line end: "$2.10 this month". */
export function automatedMateSpent(usd: number): string {
  return `${costWords(usd)} this month`;
}
