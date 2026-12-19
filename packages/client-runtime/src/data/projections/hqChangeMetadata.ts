/**
 * A review keeps its body during an outage; source refusals are explicit and final. The change
 * itself is the application's detail's where that lists it: HQ pushes it there as it moves (a
 * merge, a drop), while this read is taken once, so a sheet and the Board say one stage.
 */
import type { ChangeMetadataResponse } from "@t3tools/shared/hqChanges";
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
