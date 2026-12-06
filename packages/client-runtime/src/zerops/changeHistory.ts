/**
 * The release a change went live in, and the words for Stage refusing it.
 *
 * Pure: no network, no clock, no platform globals (rule R1).
 *
 * @module changeHistory
 */
import type { HqChange } from "@t3tools/shared/hqChanges";

import type { ReleaseEndedEvent } from "./projectFlow.ts";

/** The recorded release that brought a change to production, and when it landed there. */
export interface ChangeLiveRelease {
  readonly tag: string;
  /** When its deploy there ended; absent where HQ said no time. */
  readonly at?: string;
}

/** Attach a recorded deploy time to the release HQ names in the Work verdict. */
export function changeLiveRelease(
  work: HqChange["work"],
  ended: ReadonlyArray<Pick<ReleaseEndedEvent, "tag" | "outcome" | "endedAt">>,
): ChangeLiveRelease | undefined {
  const tag = work?.stands?.liveIn;
  if (work?.state !== "live" || tag == null) return undefined;
  const at = ended.find((event) => event.tag === tag && event.outcome === "live")?.endedAt;
  return at === undefined ? { tag } : { tag, at };
}

/** Stage's refusal of a merged change, with HQ's reason where it gave one. */
export function stageDidNotTakeWords(reason: string | null | undefined): string {
  return `Stage did not take it${reason ? `: ${reason}` : ""}`;
}
