/** The Core's declared protocols, each read on its own: one this client does not know reads as absent. */
import { HQ_NAVIGATION_PROTOCOL, HqCoreProtocol } from "@t3tools/shared/hqStream";
import * as Schema from "effect/Schema";
import { hqDisagreesOn } from "../../zerops/hq/refusals.ts";
import { navigationRecord } from "./navigationRecord.ts";
import type { ScopeKey } from "../model.ts";
import type { ProjectionReads } from "../store.ts";
import type { StreamFault } from "../streamMachine.ts";
import { scopeOf, type FamilySpec } from "./spec.ts";

const Core = navigationRecord(HqCoreProtocol.fields);
export const decodeHqProtocol = Schema.decodeUnknownSync(Core);

declare module "../model.ts" {
  interface FamilyValues {
    readonly hqProtocol: typeof Core.Type;
  }
}

export const hqProtocolFamily: FamilySpec<"hqProtocol"> = {
  family: "hqProtocol",
  authority: "hq",
  scope: { source: "hq", suffix: "hq-protocol", leaving: "removed", demand: "navigation" },
};
export const hqProtocolScope = (orgId: string): ScopeKey => scopeOf(hqProtocolFamily, orgId);

export const hqProtocolOf = (read: ProjectionReads, orgId: string) => {
  const fact = read.fact("hqProtocol", orgId);
  return fact.kind === "known" && read.members(hqProtocolScope(orgId)).ids.includes(orgId)
    ? fact.value
    : null;
};

export const supportsHqCore = (core: typeof Core.Type): boolean =>
  core.protocol === HQ_NAVIGATION_PROTOCOL;

export const HQ_PROTOCOL_MISMATCH: StreamFault = {
  outcome: "definitive-refusal",
  code: "unreadable",
  message: hqDisagreesOn("changes"),
};
