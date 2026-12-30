import type { HqChange } from "@t3tools/shared/hqChanges";
import type { HqWorkVerdict } from "@t3tools/shared/hqWork";

import { knownStructure } from "../families/hqNavigation.ts";
import type { ProjectionReads } from "../store.ts";

type StageWork = Pick<HqWorkVerdict, "ask" | "busy" | "failed"> & {
  readonly stands: { readonly stage: boolean } | null;
};

/** Whether HQ holds a Stage of the application the reader may not see. */
export const stageHidden = (read: ProjectionReads, appId: string): boolean =>
  knownStructure(read, appId)?.hiddenEnvironments?.some(({ tier }) => tier === "stage") === true;

/**
 * A Work without what it says of Stage, for a reader who may not see one: HQ writes one answer for
 * all the application's Stages, the hidden one with them.
 */
export function withoutStage<Work extends StageWork>(work: Work): Work {
  const elsewhere = work.failed?.filter((build) => build !== "stage");
  const stageFailed = elsewhere?.length !== work.failed?.length;
  return {
    ...work,
    stands: work.stands === null ? null : { ...work.stands, stage: false },
    ...(work.busy === undefined ? {} : { busy: work.busy.filter((build) => build !== "stage") }),
    ...(elsewhere === undefined ? {} : { failed: elsewhere }),
    ...(stageFailed && elsewhere?.length === 0 && work.ask?.kind === "fix" ? { ask: null } : {}),
  };
}

/** A change without what its Work says of Stage (`withoutStage`). */
export const changeWithoutStage = (change: HqChange): HqChange =>
  change.work === undefined ? change : { ...change, work: withoutStage(change.work) };
