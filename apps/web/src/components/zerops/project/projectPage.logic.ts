/**
 * What a project's page says, from the reads its overview card already takes: its recent changes,
 * what the live release brought and its code's copies elsewhere. Pure: no React.
 */
import type { AppWorkRead } from "@t3tools/client-runtime/data";
import { type FlowPullRequest, type GroupFlow } from "@t3tools/client-runtime/zerops";

import type { ZeropsProjectFlow } from "~/zerops/projectFlows";

import { costWords } from "../projectAutomation/taskBoard.logic";
import { broughtBy, cardChanges, type CardChange } from "../projects/projectCard.logic";

/** How many recent changes the page holds for *All changes*. */
export const CHANGES_HELD = 40;

/**
 * The page's recent changes: the open ones first, then the merged ones newest first, each by where
 * it went — "Merged · waits for production", "Live in v0.1.3".
 */
export function pageChanges(input: {
  readonly flow: Pick<GroupFlow, "pullRequests">;
  readonly workRows: AppWorkRead["rows"];
  readonly read: ZeropsProjectFlow | undefined;
}): ReadonlyArray<CardChange> {
  const { flow, read } = input;
  return cardChanges({
    open: flow.pullRequests.map((change) => change.pull),
    merged: read?.merged ?? [],
    workRows: input.workRows,
    limit: CHANGES_HELD,
  });
}

/** How many of what the live release brought are named before "+ N". */
export const BROUGHT_SHOWN = 3;

/** What production's live release brought, by title; none while its releases are unread. */
export function liveBrought(read: ZeropsProjectFlow | undefined): ReadonlyArray<FlowPullRequest> {
  if (read === undefined || !read.releasesKnown) return [];
  return broughtBy(read.merged, read.releases);
}

/** What one automated Mate spent this month, at its card's line end: "$2.10 this month". */
export function automatedMateSpent(usd: number): string {
  return `${costWords(usd)} this month`;
}
