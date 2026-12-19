/**
 * The follow settings of the organization, a project and a Mate, as the account holds them: each
 * level read while a screen demands it (supervised by the common retry and refusal policy), and
 * written through its own coordinator, whose answer from HQ is the level's value held. A write
 * changes what the levels below it read, so every other level read now is read again; a write HQ
 * may have taken without an answer is read again too.
 */
import * as Effect from "effect/Effect";
import type { HqFollowRequest } from "@t3tools/shared/hqFollow";
import type { HqApi } from "../../zerops/hq/client.ts";
import {
  followId,
  followLink,
  followRequestScope,
  followScope,
  type FollowKey,
} from "../families/hqFollow.ts";
import { makeOperations, type OperationExecutor } from "../operations/coordinator.ts";
import { FOLLOW_UNRESOLVED } from "../operations/hqFollow.ts";
import { readsOfState, type AccountStore } from "../store.ts";
import { commitOwn, makeSettingsReads, settingWrite, type SettingRead } from "./hqSettingsReads.ts";

const levelOf = (key: FollowKey) => {
  const { orgId: _orgId, ...level } = key;
  return level;
};

export function makeFollow(options: {
  readonly store: AccountStore;
  readonly api: Pick<HqApi, "follow" | "setFollow">;
  readonly makeId: () => string;
}) {
  const { store, api } = options;
  let closed = false;
  const reads = makeSettingsReads(store);
  const spec = (key: FollowKey): SettingRead<"hqFollow"> => ({
    family: "hqFollow",
    id: followId(key),
    scope: followScope(key),
    link: followLink(key),
    read: (signal) => api.follow(levelOf(key), signal),
  });
  const executor: OperationExecutor = {
    isCurrent: () => !closed,
    submit: (requestId, intent) => {
      if (intent.kind !== "set-follow")
        return Effect.fail({
          outcome: "definitive-refusal" as const,
          message: "This action is unavailable.",
        });
      const { orgId, at, setting, value } = intent;
      return settingWrite({
        requestId,
        orgId,
        write: () => api.setFollow(at, { setting, value }),
        unresolved: FOLLOW_UNRESOLVED,
        closed: () => closed,
        answered: (answer) => reads.answered(spec({ orgId, ...at }), answer),
      });
    },
  };
  const operations = makeOperations({ store, makeId: options.makeId, executors: { hq: executor } });

  return {
    demand: (key: FollowKey): (() => void) => (closed ? () => {} : reads.demand(spec(key))),
    again: (key: FollowKey) => {
      if (!closed) reads.again(spec(key));
    },
    save: async (key: FollowKey, request: HqFollowRequest): Promise<void> => {
      if (closed) return;
      const requestId = options.makeId();
      const id = followId(key);
      commitOwn(store, "hqFollowRequest", followRequestScope(key), id, { requestId });
      await Effect.runPromise(
        operations.submit(
          { kind: "set-follow", orgId: key.orgId, at: levelOf(key), ...request },
          requestId,
        ),
      );
      if (closed) return;
      const record = readsOfState(store.state()).operation(requestId);
      // HQ may have kept it without an answer: what it holds is read again.
      if (record?.receipt?.acceptance.kind !== "accepted") reads.readAfterWrite(spec(key));
      // What the other levels inherit may have changed with it.
      reads.againEvery("hqFollow", (other) => other !== id);
    },
    close: () => {
      closed = true;
      reads.close();
    },
  };
}
