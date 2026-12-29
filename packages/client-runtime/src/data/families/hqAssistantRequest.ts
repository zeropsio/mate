/**
 * What an app asks of the person on its approval page (mate-hq `spec/assistants.md`), read while the
 * page demands it. HQ keeps no row for it: the request is the app's word and HQ's seal over it.
 */
import type { HqAssistantRequest } from "@t3tools/shared/hqAssistants";
import type { LinkKey, ScopeKey } from "../model.ts";
import type { FamilySpec } from "./spec.ts";

export interface AssistantRequestKey {
  readonly orgId: string;
  /** The request HQ sent the person to the page with. */
  readonly request: string;
}
export const assistantRequestId = (key: AssistantRequestKey): string =>
  JSON.stringify([key.orgId, key.request]);
export const assistantRequestScope = (key: AssistantRequestKey): ScopeKey =>
  `hq:${key.orgId}:assistant-request:${assistantRequestId(key)}`;
/** The link the request is read on: its fault is the read's own. */
export const assistantRequestLink = (key: AssistantRequestKey): LinkKey =>
  `hq:assistant-request-${encodeURIComponent(assistantRequestId(key))}`;

declare module "../model.ts" {
  interface FamilyValues {
    readonly hqAssistantRequest: HqAssistantRequest;
  }
}

export const hqAssistantRequestFamily: FamilySpec<"hqAssistantRequest"> = {
  family: "hqAssistantRequest",
  authority: "hq",
  scope: {
    source: "hq",
    suffix: "assistant-request",
    leaving: "removed",
    demand: "detail",
    mode: "once",
  },
};
