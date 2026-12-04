/**
 * What a project's page says, from the reads its overview card already takes: its recent changes,
 * what the live release brought and its code's copies elsewhere. Pure: no React.
 */
import {
  type EnvironmentSlotRow,
  type FlowPullRequest,
  type GroupFlow,
} from "@t3tools/client-runtime/zerops";

import type { ZeropsProjectFlow } from "~/zerops/projectFlows";

import { costWords, listed } from "../projectAutomation/taskBoard.logic";
import { applicationStage } from "../system/applicationPlaces.logic";
import type { CardWait } from "../projects/ZeropsProjectsFlow";
import {
  broughtBy,
  cardChanges,
  mateChangesForReview,
  type CardChange,
  type PlaceLine,
} from "../projects/projectCard.logic";

/** How many recent changes the page holds for *All changes*. */
export const CHANGES_HELD = 40;

/** Main's pending work before a project has a production place. */
export function firstReleaseWaiting({ main, production }: Pick<GroupFlow, "main" | "production">) {
  if (production.kind !== "absent" || (main.changeCount ?? main.notLive) === 0) return undefined;
  return { count: main.notLive, atLeast: main.notLiveAtLeast, changeCount: main.changeCount };
}

export type ProjectWaitGroup = CardWait & {
  /** Each change to review, or one Mate row when the wait names no individual change. */
  readonly rows: ReadonlyArray<FlowPullRequest | null>;
};

/** The project page expands each Mate's review into the changes that wait on this reader. */
export function projectWaitGroups(
  flow: Pick<GroupFlow, "pullRequests">,
  waits: ReadonlyArray<CardWait>,
): ReadonlyArray<ProjectWaitGroup> {
  return waits.map((card) => {
    const { wait } = card;
    const changes = wait.kind === "review" ? mateChangesForReview(flow, wait.mate.projectId) : [];
    return { ...card, rows: changes.length === 0 ? [null] : changes };
  });
}

/**
 * The page's recent changes: the open ones first, then the merged ones newest first, each by where
 * it went — "Merged · waits for production", "Live in v0.1.3".
 */
export function pageChanges(input: {
  readonly flow: Pick<GroupFlow, "pullRequests" | "stages" | "production">;
  readonly read: ZeropsProjectFlow | undefined;
}): ReadonlyArray<CardChange> {
  const { flow, read } = input;
  return cardChanges({
    open: flow.pullRequests.map((change) => change.pull),
    merged: read?.merged ?? [],
    releases: read?.releasesKnown === true ? read.releases : [],
    // A stage whose deploys are unread runs nothing this can tell.
    stage:
      flow.stages.length === 0
        ? undefined
        : (applicationStage(read)?.stage ?? { runs: [], deploying: [], mainHeads: new Map() }),
    production: flow.production.kind !== "absent" && flow.production.kind !== "outside",
    productionOutside: flow.production.kind === "outside",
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

/** Production's slot, then every stage's — the order the project's card says them in. */
export function productionFirst(
  slots: ReadonlyArray<EnvironmentSlotRow>,
): ReadonlyArray<EnvironmentSlotRow> {
  const production = (slot: EnvironmentSlotRow) => "tier" in slot && slot.tier === "production";
  return [...slots.filter(production), ...slots.filter((slot) => !production(slot))];
}

/** Production's line, then every stage's. */
export function linesProductionFirst(lines: ReadonlyArray<PlaceLine>): ReadonlyArray<PlaceLine> {
  return [
    ...lines.filter((line) => line.kind === "production"),
    ...lines.filter((line) => line.kind === "stage"),
  ];
}

/**
 * What the project's automated Mates do, under its Mates' heading, by name: "Odo takes tasks from
 * the Board by itself", "Odo and Tess take tasks from the Board by themselves".
 */
export function automatedMatesLine(names: ReadonlyArray<string>): string {
  return names.length === 1
    ? `${names[0] ?? ""} takes tasks from the Board by itself`
    : `${listed(names)} take tasks from the Board by themselves`;
}

/** What one automated Mate spent this month, at its card's line end: "$2.10 this month". */
export function automatedMateSpent(usd: number): string {
  return `${costWords(usd)} this month`;
}
