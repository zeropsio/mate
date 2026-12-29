/**
 * An app's request as its approval page shows it: read while the page demands it, supervised by
 * the common retry and refusal policy.
 */
import type { HqApi } from "../../zerops/hq/client.ts";
import {
  assistantRequestId,
  type AssistantRequestKey,
  assistantRequestLink,
  assistantRequestScope,
} from "../families/hqAssistantRequest.ts";
import type { AccountStore } from "../store.ts";
import { makeSettingsReads, type SettingRead } from "./hqSettingsReads.ts";

export function makeAssistantRequest(options: {
  readonly store: AccountStore;
  readonly api: Pick<HqApi, "assistantRequest">;
}) {
  const { store, api } = options;
  let closed = false;
  const reads = makeSettingsReads(store);
  const spec = (key: AssistantRequestKey): SettingRead<"hqAssistantRequest"> => ({
    family: "hqAssistantRequest",
    id: assistantRequestId(key),
    scope: assistantRequestScope(key),
    link: assistantRequestLink(key),
    read: () => api.assistantRequest(key.request),
  });
  return {
    demand: (key: AssistantRequestKey): (() => void) =>
      closed ? () => {} : reads.demand(spec(key)),
    again: (key: AssistantRequestKey) => {
      if (!closed) reads.again(spec(key));
    },
    close: () => {
      closed = true;
      reads.close();
    },
  };
}
