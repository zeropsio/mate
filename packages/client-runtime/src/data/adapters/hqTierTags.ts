/**
 * The organization's tier tags, as the account holds them: read while a screen demands them
 * (supervised by the common retry and refusal policy), and kept through their own coordinator,
 * whose answer from HQ is the value held. A write HQ may have taken without an answer is read again.
 */
import * as Effect from "effect/Effect";
import type { HqTierTagsRequest } from "@t3tools/shared/hqTierTags";
import type { HqApi } from "../../zerops/hq/client.ts";
import {
  tierTagsId,
  tierTagsLink,
  tierTagsRequestScope,
  tierTagsScope,
  type TierTagsKey,
} from "../families/hqTierTags.ts";
import { makeOperations, type OperationExecutor } from "../operations/coordinator.ts";
import { TIER_TAGS_UNRESOLVED } from "../operations/hqTierTags.ts";
import { readsOfState, type AccountStore } from "../store.ts";
import { commitOwn, makeSettingsReads, settingWrite, type SettingRead } from "./hqSettingsReads.ts";

export function makeTierTags(options: {
  readonly store: AccountStore;
  readonly api: Pick<HqApi, "tierTags" | "setTierTags">;
  readonly makeId: () => string;
}) {
  const { store, api } = options;
  let closed = false;
  const reads = makeSettingsReads(store);
  const spec = (key: TierTagsKey): SettingRead<"hqTierTags"> => ({
    family: "hqTierTags",
    id: tierTagsId(key),
    scope: tierTagsScope(key),
    link: tierTagsLink(key),
    read: (signal) => api.tierTags(signal),
  });
  const executor: OperationExecutor = {
    isCurrent: () => !closed,
    submit: (requestId, intent) => {
      if (intent.kind !== "set-tier-tags")
        return Effect.fail({
          outcome: "definitive-refusal" as const,
          message: "This action is unavailable.",
        });
      const { orgId, auto, stage, production } = intent;
      return settingWrite({
        requestId,
        orgId,
        write: () => api.setTierTags({ auto, stage, production }),
        unresolved: TIER_TAGS_UNRESOLVED,
        closed: () => closed,
        answered: (answer) => reads.answered(spec({ orgId }), answer),
      });
    },
  };
  const operations = makeOperations({ store, makeId: options.makeId, executors: { hq: executor } });

  return {
    demand: (key: TierTagsKey): (() => void) => (closed ? () => {} : reads.demand(spec(key))),
    again: (key: TierTagsKey) => {
      if (!closed) reads.again(spec(key));
    },
    save: async (key: TierTagsKey, request: HqTierTagsRequest): Promise<void> => {
      if (closed) return;
      const requestId = options.makeId();
      commitOwn(store, "hqTierTagsRequest", tierTagsRequestScope(key), tierTagsId(key), {
        requestId,
      });
      await Effect.runPromise(
        operations.submit({ kind: "set-tier-tags", orgId: key.orgId, ...request }, requestId),
      );
      const record = readsOfState(store.state()).operation(requestId);
      // HQ may have kept it without an answer: what it holds is read again.
      if (!closed && record?.receipt?.acceptance.kind !== "accepted")
        reads.readAfterWrite(spec(key));
    },
    close: () => {
      closed = true;
      reads.close();
    },
  };
}
