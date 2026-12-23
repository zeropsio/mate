import type { HqApi } from "../../zerops/hq/client.ts";
import {
  newProjectAccessId,
  newProjectAccessLink,
  newProjectAccessScope,
  type NewProjectAccessKey,
} from "../families/hqNewProjectAccess.ts";
import { streamOf } from "../reducer.ts";
import type { AccountStore } from "../store.ts";
import { makeSettingsReads, type SettingRead } from "./hqSettingsReads.ts";

/** Who would reach a new project, asked of HQ each time a creation dialog opens. */
export function makeNewProjectAccess({
  store,
  api,
}: {
  readonly store: AccountStore;
  readonly api: Pick<HqApi, "newProjectAccess">;
}) {
  const reads = makeSettingsReads(store);
  const spec = (key: NewProjectAccessKey): SettingRead<"hqNewProjectAccess"> => ({
    family: "hqNewProjectAccess",
    id: newProjectAccessId(key),
    scope: newProjectAccessScope(key),
    link: newProjectAccessLink(key),
    read: (signal) => api.newProjectAccess(key.appId, key.kind, signal),
  });
  return {
    demand: (key: NewProjectAccessKey) => {
      const setting = spec(key);
      // A refusal ends the reading it met; a dialog opened again asks again.
      const refused = streamOf(store.state(), setting.link).phase === "refused";
      const release = reads.demand(setting);
      if (refused) reads.again(setting);
      return release;
    },
    close: reads.close,
  };
}
