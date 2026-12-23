import { useAtomValue } from "@effect/atom-react";
import { NOT_READ_VAULT, vaultAtom, type VaultView } from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";

import { useDetailDemand } from "~/zerops/ZeropsAccountData";

const UNREAD = Atom.make(NOT_READ_VAULT);

/**
 * One Zerops project's vault as the account reads it, held while its caller is drawn: the project's
 * variables, its services' variables and its process history (without which no reader's state is
 * known), shared with every other holder and let go by the last. Unread for `null`. A caller that
 * draws only the keys (`readers: false`) holds no history.
 */
export function useProjectVault(projectId: string | null, readers = true): VaultView {
  useDetailDemand("projectVariables", undefined, projectId);
  useDetailDemand("serviceVariable", undefined, projectId);
  useDetailDemand("process", "history", readers ? projectId : null);
  return useAtomValue(projectId === null ? UNREAD : vaultAtom(projectId));
}
