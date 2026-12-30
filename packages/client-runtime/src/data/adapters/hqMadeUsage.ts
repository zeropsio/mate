/**
 * A month of pictures and videos as the account holds it: read while a screen demands it, supervised by the common
 * retry and refusal policy.
 */
import type { HqApi } from "../../zerops/hq/client.ts";
import {
  madeUsageId,
  type MadeUsageKey,
  madeUsageLink,
  madeUsageScope,
} from "../families/hqMadeUsage.ts";
import type { AccountStore } from "../store.ts";
import { makeSettingsReads, type SettingRead } from "./hqSettingsReads.ts";

export function makeMadeUsage(options: {
  readonly store: AccountStore;
  readonly api: Pick<HqApi, "madeUsage">;
}) {
  const { store, api } = options;
  let closed = false;
  const reads = makeSettingsReads(store);
  const spec = (key: MadeUsageKey): SettingRead<"hqMadeUsage"> => ({
    family: "hqMadeUsage",
    id: madeUsageId(key),
    scope: madeUsageScope(key),
    link: madeUsageLink(key),
    read: () => api.madeUsage(key.month),
  });
  return {
    demand: (key: MadeUsageKey): (() => void) => (closed ? () => {} : reads.demand(spec(key))),
    again: (key: MadeUsageKey) => {
      if (!closed) reads.again(spec(key));
    },
    close: () => {
      closed = true;
      reads.close();
    },
  };
}
