/** A review keeps its body during an outage; source refusals are explicit and final. */
import type { ChangeMetadataResponse } from "@t3tools/shared/hqChanges";
import { changeReadId } from "../families/hqChangeRead.ts";
import { changeMetadataScope } from "../families/hqChangeMetadata.ts";
import type { Projection } from "../store.ts";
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
    if (fact.kind === "known")
      return {
        kind: "read",
        detail: fact.value,
        generation,
        refreshing: phase === "connecting" || phase === "baselining",
        unavailable: fault !== null,
      };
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
