/** A place's state and recovery in Settings, and the changes a release proposal carries. */
import {
  type FlowPullRequest,
  type FlowReleaseRow,
  type GroupEnvironmentTier,
} from "@t3tools/client-runtime/zerops";

import { NOTHING_DEPLOYED, type StopView } from "@t3tools/client-runtime/zerops/flow";

import type { FixProblem } from "~/zerops/fixRequest";
import type { PlaceDot, PlaceLine } from "../projects/projectCard.logic";
import { placeStateWord } from "../SidebarProductionChip.logic";

/** What a place's page says for an address that names no place of its project. */
export const NO_PLACE = {
  title: "Not in this project",
  why: "Removed, or the address is wrong",
} as const;

/**
 * Whether a place's address, which HQ names no environment for, names no place of its project at
 * all, so its page says so (`NO_PLACE`) instead of waiting: HQ told the project's environments and
 * the inventory is read, and no stop of a legacy bookmark's Zerops project is in it. Until both are
 * read it waits.
 */
export function placeAbsent(input: {
  readonly environmentsTold: boolean;
  readonly inventoryRead: boolean;
  readonly legacyStops: number;
}): boolean {
  return input.environmentsTold && input.inventoryRead && input.legacyStops === 0;
}

const newestFirst = (left: string | undefined, right: string | undefined) =>
  (right ?? "").localeCompare(left ?? "");

/**
 * The Mates' merged changes production does not run yet, newest first: what its next release
 * carries. Production runs what its live release names — a roll back's, what it went back to — so
 * every change merged after that is waiting, a release that didn't go live or was rolled back past
 * included; where what runs is not told, the newest release HQ made stands for it. Before any
 * release, every merged change waits. A change to the setup
 * repository goes to no release, so it is not one of them.
 */
export function changesWaitingForRelease(
  merged: ReadonlyArray<FlowPullRequest>,
  releases: ReadonlyArray<
    Pick<FlowReleaseRow, "tag" | "taggedAt" | "standing" | "rollbackOf" | "verdict">
  >,
): ReadonlyArray<FlowPullRequest> {
  // What production runs is not told: the newest release HQ made stands for it.
  const live =
    releases.find((release) => release.standing === "live") ??
    releases.find((release) => release.verdict !== "refused");
  const runs =
    live?.rollbackOf === undefined
      ? live
      : (releases.find((release) => release.tag === live.rollbackOf) ?? live);
  const since = runs === undefined ? undefined : Date.parse(runs.taggedAt);
  return merged
    .filter(
      (pull) =>
        pull.kind !== "recipe" &&
        pull.mergedAt !== undefined &&
        (since === undefined || Number.isNaN(since) || Date.parse(pull.mergedAt) > since),
    )
    .toSorted((left, right) => newestFirst(left.mergedAt, right.mergedAt));
}

/**
 * The place's state beside its title while its application's place line is unread.
 */
export function placeHeaderLine(input: {
  readonly tier: GroupEnvironmentTier;
  readonly name: string;
  readonly projectId: string | undefined;
  readonly view: Pick<StopView, "tone" | "word">;
  /** The release on its way to production; production only. */
  readonly releasing: string | undefined;
  /** A deploy of the place failed: production's release, or a stage's deploy. */
  readonly failed: boolean;
}): PlaceLine {
  const { view } = input;
  const tier = input.tier === "production" ? "prod" : "stage";
  const [dot, words]: readonly [PlaceDot, ReadonlyArray<string>] =
    input.tier === "production" && input.releasing !== undefined
      ? ["releasing", [`Releasing ${input.releasing}`]]
      : input.failed
        ? ["failed", [placeStateWord(tier, "failed")]]
        : view.tone === "pending"
          ? ["releasing", [view.word]]
          : view.tone === "bad"
            ? ["down", [view.word]]
            : view.tone === "good"
              ? ["running", [placeStateWord(tier, "ok")]]
              : view.word === NOTHING_DEPLOYED
                ? ["none", [placeStateWord(tier, "empty")]]
                : ["unknown", [view.word]];
  return {
    projectId: input.projectId,
    kind: input.tier,
    name: input.name,
    dot,
    words,
    trouble: dot === "failed" || dot === "down",
    addresses: [],
    ...(dot === "none" ? { nothingDeployed: true as const } : {}),
  };
}

/**
 * What "Ask <your Mate> to fix it" writes into the Mate's composer from a place's failure panel,
 * in the words the menu's production chip writes it in (`fixProblemOf`): what failed, HQ's words
 * for why, and the ask. Nothing where the panel says no failure.
 */
export function placeFixProblem(input: {
  readonly tier: GroupEnvironmentTier;
  /** The place as its page names it: "Production", "Stage", "Client demo". */
  readonly title: string;
  /** The panel's sentence and HQ's words under it. */
  readonly text: string;
  readonly detail: string | undefined;
  readonly down: boolean;
  /** What still serves there, where it is told. */
  readonly serving: string | undefined;
}): FixProblem {
  const what = input.text.replace(/[.]$/u, "");
  if (input.down) return { what, error: input.detail, ask: "Find out why and bring it back." };
  const serving = input.serving === undefined ? "" : `${input.serving} is still serving. `;
  return {
    what: input.tier === "production" ? what : `${input.title}: ${what}`,
    error: input.detail,
    ask:
      input.tier === "production"
        ? `${serving}Find out why, fix it, and release again.`
        : "Find out why and fix it.",
  };
}
