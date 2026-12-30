/**
 * A member's take-over, as the account holds it: the tokens HQ reads for the member while their
 * page demands them, again after each replace of ours and as the operation that replaces a listed
 * token moves in navigation; the replaces themselves, through their own coordinator. Reads use the
 * common retry and refusal policy.
 */
import * as Effect from "effect/Effect";
import type { HqApi } from "../../zerops/hq/client.ts";
import {
  takeOverId,
  takeOverLink,
  takeOverRequestScope,
  takeOverScope,
  type TakeOverKey,
} from "../families/hqTakeOver.ts";
import { makeOperations } from "../operations/coordinator.ts";
import { makeTakeOverExecutor, type TakeOverWrites } from "../operations/executors/hqTakeOver.ts";
import { sameValue } from "../projections/equal.ts";
import { takeOverOperation } from "../projections/hqTakeOver.ts";
import { readsOfState, type AccountStore } from "../store.ts";
import { commitOwn, makeSettingsReads, type SettingRead } from "./hqSettingsReads.ts";

type TakeOverApi = TakeOverWrites & Pick<HqApi, "takeOverList">;

export function makeTakeOver(options: {
  readonly store: AccountStore;
  readonly api: TakeOverApi;
  readonly makeId: () => string;
}) {
  const { store, api } = options;
  let closed = false;
  const reads = makeSettingsReads(store);
  const listRead = (key: TakeOverKey): SettingRead<"hqTakeOver"> => ({
    family: "hqTakeOver",
    id: takeOverId(key),
    scope: takeOverScope(key),
    link: takeOverLink(key),
    read: () => api.takeOverList(key.userId),
  });
  const operations = makeOperations({
    store,
    makeId: options.makeId,
    executors: { hq: makeTakeOverExecutor({ api, current: () => !closed }) },
  });
  const held = new Set<() => void>();
  return {
    demand: (key: TakeOverKey): (() => void) => {
      if (closed) return () => {};
      const read = listRead(key);
      const letGo = reads.demand(read);
      // A token leaves the list only as its operation ends, which navigation tells.
      const operations = () => {
        const current = readsOfState(store.state());
        const list = current.fact("hqTakeOver", takeOverId(key));
        if (list.kind !== "known") return new Map<string, ReturnType<typeof takeOverOperation>>();
        return new Map(
          list.value.items.map((item) => [item.tokenId, takeOverOperation(current, item)]),
        );
      };
      let prior = operations();
      const stop = store.subscribe(() => {
        const old = prior;
        prior = operations();
        for (const [tokenId, operation] of prior)
          if (old.has(tokenId) && !sameValue(old.get(tokenId), operation)) {
            reads.again(read);
            return;
          }
      });
      const release = () => {
        if (!held.delete(release)) return;
        stop();
        letGo();
      };
      held.add(release);
      return release;
    },
    again: (key: TakeOverKey) => {
      if (!closed) reads.again(listRead(key));
    },
    /**
     * Takes one token over, the request's id the operation's that replaces it; a Mate's key goes to
     * `ownerUserId` when given, else to its owner.
     */
    replace: async (key: TakeOverKey, tokenId: string, ownerUserId?: string): Promise<string> => {
      const requestId = options.makeId();
      if (!closed) {
        const made = readsOfState(store.state()).fact("hqTakeOverRequest", takeOverId(key));
        const asked = { requestId, tokenId };
        commitOwn(
          store,
          "hqTakeOverRequest",
          takeOverRequestScope(key),
          takeOverId(key),
          made.kind === "known"
            ? [...made.value.filter((one) => one.tokenId !== tokenId), asked]
            : [asked],
        );
      }
      try {
        await Effect.runPromise(
          operations.submit(
            {
              kind: "take-over-token",
              ...key,
              tokenId,
              id: requestId,
              ...(ownerUserId === undefined ? {} : { ownerUserId }),
            },
            requestId,
          ),
        );
        return requestId;
      } finally {
        if (!closed) reads.readAfterWrite(listRead(key));
      }
    },
    close: () => {
      closed = true;
      for (const release of held) release();
      reads.close();
    },
  };
}
