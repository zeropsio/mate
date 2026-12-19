/**
 * The organization's tier tags, as the account holds them: read while a screen demands them
 * (supervised by the common retry and refusal policy), and kept through their own coordinator,
 * whose answer from HQ is the value held. A write HQ may have taken without an answer is read again.
 */
import * as Effect from "effect/Effect";
import type { HqTierTagsRequest } from "@t3tools/shared/hqTierTags";
import { HqError, type HqApi } from "../../zerops/hq/client.ts";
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
import { commitOwn, makeSettingsReads, type SettingRead } from "./hqSettingsReads.ts";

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
  const refused = (message: string) => ({ outcome: "definitive-refusal" as const, message });
  const executor: OperationExecutor = {
    isCurrent: () => !closed,
    submit: (requestId, intent) =>
      Effect.gen(function* () {
        if (intent.kind !== "set-tier-tags")
          return yield* Effect.fail(refused("This action is unavailable."));
        const { orgId, auto, stage, production } = intent;
        const answer = yield* Effect.tryPromise({
          try: () => api.setTierTags({ auto, stage, production }),
          catch: (cause) =>
            cause instanceof HqError && cause.kind === "refused"
              ? refused(cause.message)
              : { outcome: "uncertain-acceptance" as const, message: TIER_TAGS_UNRESOLVED },
        });
        if (closed)
          return yield* Effect.fail({
            outcome: "uncertain-acceptance" as const,
            message: "The account changed before HQ answered.",
          });
        reads.answered(spec({ orgId }), answer);
        return {
          requestId,
          operationId: requestId,
          executor: "hq" as const,
          handles: [orgId],
          affected: [],
          acceptance: { kind: "accepted" as const, result: answer },
          outcome: { kind: "succeeded" as const, evidence: "HQ answered this change." },
        };
      }),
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
