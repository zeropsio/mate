/**
 * The person's devices HQ rings, as the account holds them: read while a screen demands them
 * (supervised by the common retry and refusal policy), and read again after a press that changed
 * them, whose answer is the value held.
 */
import type { HqApi } from "../../zerops/hq/client.ts";
import { bellId, bellLink, bellScope, type BellKey } from "../families/hqBellDevices.ts";
import type { AccountStore } from "../store.ts";
import { makeSettingsReads, type SettingRead } from "./hqSettingsReads.ts";

export function makeBell(options: {
  readonly store: AccountStore;
  readonly api: Pick<HqApi, "bell">;
}) {
  const { store, api } = options;
  let closed = false;
  const reads = makeSettingsReads(store);
  const spec = (key: BellKey): SettingRead<"hqBellDevices"> => ({
    family: "hqBellDevices",
    id: bellId(key),
    scope: bellScope(key),
    link: bellLink(key),
    read: () => api.bell(),
  });
  return {
    demand: (key: BellKey): (() => void) => (closed ? () => {} : reads.demand(spec(key))),
    again: (key: BellKey) => {
      if (!closed) reads.again(spec(key));
    },
    /** Reads the devices now, after a press that changed them: its answer is the value held. */
    readNow: async (key: BellKey): Promise<void> => {
      const view = await api.bell();
      if (!closed) reads.answered(spec(key), view);
    },
    close: () => {
      closed = true;
      reads.close();
    },
  };
}
