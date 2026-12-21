/**
 * A review keeps its body during an outage; source refusals are explicit and final. The change
 * itself is the application's detail's where that lists it: HQ pushes it there as it moves (a
 * merge, a drop), while this read is taken once, so a sheet and the Board say one stage.
 */
import type { ChangeMetadataResponse, ChangeReview, HqChange } from "@t3tools/shared/hqChanges";
import { changeReadId, changeReadRequest } from "../families/hqChangeRead.ts";
import { changeMetadataScope } from "../families/hqChangeMetadata.ts";
import type { Projection } from "../store.ts";
import { hqAppDetail } from "./hqAppDetail.ts";
import { sameValue } from "./equal.ts";
export type HqChangeMetadata =
  | { readonly kind: "reading" }
  | {
      readonly kind: "read";
      readonly detail: ChangeMetadataResponse;
      readonly generation: number;
      readonly refreshing: boolean;
      readonly unavailable: boolean;
    }
  | { readonly kind: "gone" }
  | { readonly kind: "refused" | "unavailable"; readonly reason: string };
export const hqChangeMetadata: Projection<
  { readonly orgId: string; readonly owner: string },
  HqChangeMetadata
> = {
  name: "hqChangeMetadata",
  keyOf: ({ orgId, owner }) => changeReadId(orgId, owner),
  derive: (read, { orgId, owner }) => {
    const fact = read.fact("hqChangeMetadata", changeReadId(orgId, owner));
    const { generation, phase, fault } = read.stream(changeMetadataScope(orgId, owner));
    if (fact.kind === "deleted" || fact.kind === "withheld" || fault?.code === "not_found")
      return { kind: "gone" };
    if (fact.kind === "known") {
      const link = changeReadRequest(owner)?.link;
      const listed =
        link === undefined
          ? undefined
          : read
              .derived(hqAppDetail, { orgId, appId: link.appId })
              .changes?.find(({ number }) => number === link.number);
      return {
        kind: "read",
        detail: listed === undefined ? fact.value : { ...fact.value, change: listed },
        generation,
        refreshing: phase === "connecting" || phase === "baselining",
        unavailable: fault !== null,
      };
    }
    if (fault === null) return { kind: "reading" };
    return {
      kind:
        fault.outcome === "definitive-refusal" || fault.outcome === "authoritative-denial"
          ? "refused"
          : "unavailable",
      reason: fault.message,
    };
  },
  equals: sameValue,
};

/** A change's review not read yet: its files and commits are not recorded here (`ChangeReview`). */
const UNREAD_REVIEW: ChangeReview = {
  mergeBase: null,
  files: null,
  filesTruncated: false,
  conflictPaths: [],
  commits: null,
  commitsTruncated: false,
};

/**
 * The record a press of a change acts on: HQ's record of the change, which the application's
 * detail lists as HQ pushes it (`hqChangeMetadata` shows that one too). A press needs only the
 * change, never its review: while the review is still read, or its read went unanswered, the listed
 * change is the record, so a press made as the card opens goes once the application's detail is
 * held, not once a second read of the change answers.
 */
export function changePressRecord(
  read: HqChangeMetadata,
  listed: HqChange | undefined,
): HqChangeMetadata {
  if (listed === undefined || (read.kind !== "reading" && read.kind !== "unavailable")) return read;
  return {
    kind: "read",
    detail: { change: listed, review: UNREAD_REVIEW },
    generation: 0,
    refreshing: false,
    unavailable: false,
  };
}
