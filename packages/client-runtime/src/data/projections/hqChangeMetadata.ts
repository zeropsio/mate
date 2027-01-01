/**
 * A review keeps its body during an outage; source refusals are explicit and final. The change
 * itself is the application's detail's where that lists it, unless this read is newer
 * (`navigationRowDrawn`): HQ pushes the list as the change moves (a merge, a drop), so a sheet and
 * the Board say one stage, and a read asked by a press can answer before that push.
 */
import type { ChangeMetadataResponse, ChangeReview, HqChange } from "@t3tools/shared/hqChanges";
import { selectedChange } from "../../zerops/draftLook.ts";
import { changeReadId, changeReadRequest } from "../families/hqChangeRead.ts";
import { changeMetadataScope } from "../families/hqChangeMetadata.ts";
import type { Projection } from "../store.ts";
import { hqAppDetail } from "./hqAppDetail.ts";
import { sameValue } from "./equal.ts";
import { changeWithoutGone } from "./stageGone.ts";
import { navigationRowDrawn } from "./work/changeRecordDrawn.ts";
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

/** A change's review not read yet: its files and commits are not recorded here (`ChangeReview`). */
export const UNREAD_REVIEW: ChangeReview = {
  mergeBase: null,
  files: null,
  filesTruncated: false,
  conflictPaths: [],
  commits: null,
  commitsTruncated: false,
};

/** The newer of the change's own read and HQ's list; who merged here last, only its own read says. */
const newerChange = (own: HqChange, inList: HqChange | undefined): HqChange => {
  const listed = navigationRowDrawn(inList, own);
  if (listed === undefined) return own;
  return own.lastMerger === undefined ? listed : { ...listed, lastMerger: own.lastMerger };
};

export const hqChangeMetadata: Projection<
  { readonly orgId: string; readonly owner: string },
  HqChangeMetadata
> = {
  name: "hqChangeMetadata",
  keyOf: ({ orgId, owner }) => changeReadId(orgId, owner),
  derive: (read, { orgId, owner }) => {
    const fact = read.fact("hqChangeMetadata", changeReadId(orgId, owner));
    const { generation, phase, fault } = read.stream(changeMetadataScope(orgId, owner));
    const request = changeReadRequest(owner);
    const listed =
      request === null
        ? undefined
        : read
            .derived(hqAppDetail, { orgId, appId: request.link.appId })
            .changes?.find(({ number }) => number === request.link.number);
    const asking = phase === "connecting" || phase === "baselining";
    if (
      fact.kind === "deleted" ||
      fault?.code === "not_found" ||
      (fault?.code === "unreadable" &&
        fact.kind !== "known" &&
        listed !== undefined &&
        request?.snapshot?.version === undefined) ||
      (fact.kind === "withheld" && fault === null && !asking)
    ) {
      // HQ keeps the list current, while not found answers only the moment it was asked.
      if (listed === undefined || request?.snapshot?.version !== undefined) return { kind: "gone" };
      return {
        kind: "read",
        detail: { change: listed, review: UNREAD_REVIEW },
        generation,
        refreshing: false,
        unavailable: false,
      };
    }
    if (fact.kind === "known") {
      const version = request?.snapshot?.version;
      const change =
        version === undefined
          ? newerChange(fact.value.change, listed)
          : selectedChange(fact.value.change, version);
      return {
        kind: "read",
        detail: {
          ...fact.value,
          change:
            request === null
              ? change
              : changeWithoutGone(read, { orgId, appId: request.link.appId }, change),
        },
        generation,
        refreshing: asking,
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
