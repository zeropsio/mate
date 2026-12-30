import type { HqChange } from "@t3tools/shared/hqChanges";
import type { HqWorkVerdict } from "@t3tools/shared/hqWork";

import { applicationLadder } from "../../zerops/applicationLadder.ts";
import { changeOnStage, type StageLandings } from "../../zerops/stageMarks.ts";
import { knownStructure } from "../families/hqNavigation.ts";
import type { ProjectionReads } from "../store.ts";
import { appEnvironments } from "./appEnvironments.ts";

type StageWork = Pick<HqWorkVerdict, "ask" | "busy" | "failed" | "state"> & {
  readonly stands: { readonly stage: boolean } | null;
};

/** Whether HQ holds a Stage of the application the reader may not see. */
export const stageHidden = (read: ProjectionReads, appId: string): boolean =>
  knownStructure(read, appId)?.hiddenEnvironments?.some(({ tier }) => tier === "stage") === true;

/** What the Stages the reader may see say of a change, by its own deploys there. */
interface SeenStage {
  readonly runs: boolean;
  readonly moving: boolean;
  readonly failed: boolean;
}

const NOTHING_SEEN: SeenStage = { runs: false, moving: false, failed: false };

/** What the visible Stages following `main` say of these landings; a failure only while current. */
function seenStage(
  read: ProjectionReads,
  key: { readonly orgId: string; readonly appId: string },
  change: StageLandings | undefined,
): SeenStage {
  if (change === undefined) return NOTHING_SEEN;
  const { mainStages } = applicationLadder(read.derived(appEnvironments, key));
  const now = changeOnStage(change, mainStages, "current")?.kind;
  return {
    runs: changeOnStage(change, mainStages)?.kind === "live",
    moving: now === "waiting" || now === "building",
    failed: now === "failed",
  };
}

/** `seenStage` of the changes these numbers name, their landings read from the application's detail. */
export function seenStageOf(
  read: ProjectionReads,
  key: { readonly orgId: string; readonly appId: string },
  numbers: ReadonlyArray<number>,
): SeenStage {
  const detail = read.fact("hqAppDetail", `${key.appId}/changes`);
  if (detail.kind !== "known" || detail.value.kind !== "changes") return NOTHING_SEEN;
  const listed = detail.value.value.filter(({ number }) => numbers.includes(number));
  return seenStage(read, key, { repos: listed.flatMap(({ repos }) => repos) });
}

/**
 * A Work that says of Stage only what the reader's own Stages say too, for a reader who may not see
 * one: HQ writes one answer for all the application's Stages, the hidden one with them.
 */
export function withoutStage<Work extends StageWork>(
  work: Work,
  seen: SeenStage = NOTHING_SEEN,
): Work {
  // HQ asks a fix of merged work for its Stage alone.
  const asksStage =
    work.ask?.kind === "fix" &&
    (work.state === "merged" || work.failed?.includes("stage") === true);
  return {
    ...work,
    stands: work.stands === null ? null : { ...work.stands, stage: work.stands.stage && seen.runs },
    ...(work.busy === undefined
      ? {}
      : { busy: work.busy.filter((build) => build !== "stage" || seen.moving) }),
    ...(work.failed === undefined
      ? {}
      : { failed: work.failed.filter((build) => build !== "stage" || seen.failed) }),
    ...(asksStage && !seen.failed ? { ask: null } : {}),
  };
}

/** A change whose Work says of Stage only what the reader may see (`withoutStage`). */
export const changeWithoutStage = (
  read: ProjectionReads,
  key: { readonly orgId: string; readonly appId: string },
  change: HqChange,
): HqChange =>
  change.work === undefined
    ? change
    : { ...change, work: withoutStage(change.work, seenStage(read, key, change)) };
