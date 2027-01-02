import type { GitMiss } from "../release.ts";
import type { ProcessPart, WorkProcess } from "./processSteps.ts";
export type ChangeNow =
  /** No Draft yet: not begun, its Mate at it, or a builder's piece on its own part. */
  | { readonly is: "not-started" }
  | { readonly is: "making" }
  | { readonly is: "piece"; readonly part: ProcessPart }
  | { readonly is: "said"; readonly words: string; readonly runs?: true | undefined }
  /** Merged: a release carries it out, stopped, or Stage did not build it. */
  | {
      readonly is: "releasing";
      readonly tag?: string | undefined;
      readonly done?: number | undefined;
      readonly total?: number | undefined;
    }
  | { readonly is: "stage-failed" }
  | {
      readonly is: "release-failed";
      readonly tag?: string | undefined;
      readonly missed?: GitMiss | undefined;
    }
  | { readonly is: "merged-setup" }
  | {
      readonly is: "goes-live";
      readonly tag?: string | undefined;
      readonly others?: number | undefined;
    }
  | { readonly is: "goes-out-elsewhere" }
  | { readonly is: "live"; readonly tag?: string | undefined; readonly again: boolean };

/** What goes on, by name alone: what a mark beside a change's number carries of it. */
export type ChangeSituation = ChangeNow["is"];

/** The situation of a change for this reader. */
export function changeNow(work: WorkProcess): ChangeNow {
  switch (work.at) {
    case "planning":
      return work.part === undefined ? { is: "not-started" } : { is: "piece", part: work.part };
    case "building":
    case "opening":
      return work.part === undefined ? { is: "making" } : { is: "piece", part: work.part };
    case "draft":
    case "checking":
    case "checked":
    case "setup":
      if (work.offered) {
        const { now } = work.offered.reading;
        return { is: "said", words: now.line, ...(now.moving && { runs: true }) };
      }
      return { is: "said", words: work.step.word };
    case "merged":
      return mergedNow(work);
    case "live":
      return { is: "live", tag: work.live?.tag, again: work.live?.again === true };
  }
}

function mergedNow(work: Extract<WorkProcess, { readonly at: "merged" }>): ChangeNow {
  const elsewhere = work.outsideProduction === true;
  if (work.release?.state === "running" && work.setup !== true && !elsewhere)
    return { is: "releasing", ...work.release };
  if (work.stage === "failed") return { is: "stage-failed" };
  if (elsewhere) return { is: "goes-out-elsewhere" };
  if (work.release?.state === "failed")
    return { is: "release-failed", tag: work.release.tag, missed: work.release.missed };
  return work.setup === true
    ? { is: "merged-setup" }
    : { is: "goes-live", tag: work.release?.tag, others: work.others };
}
