import type { VaultView } from "@t3tools/client-runtime/data";

import { notLiveLine } from "./vault.logic";
import { vaultGroups, vaultNeeds } from "./vaultGroups.logic";

/** Counts and needs from the same user-owned scopes as the vault sheet. */
export function vaultOverview(view: VaultView, mateName: string | null) {
  const groups = vaultGroups(view, { kind: "everything" }, "");
  const values = groups.reduce((count, group) => count + group.entries.length, 0);
  const { unset } = vaultNeeds(groups);
  const notLive = notLiveLine(view.notLive, mateName);
  const status =
    view.status === "failed"
      ? "Vault unavailable"
      : view.status === "unread"
        ? "Reading vault…"
        : view.complete
          ? null
          : "Vault read incomplete";
  const count =
    values > 0 || view.complete
      ? `${values} ${values === 1 ? "value" : "values"}${view.complete ? "" : " read"}`
      : null;
  return {
    line: [count, unset.length > 0 ? `${unset.length} not set` : null, notLive?.text, status]
      .filter(Boolean)
      .join(" · "),
    attention: unset.length > 0 || notLive !== null,
  };
}
