/**
 * A builder's ask to show its work on the shared dev site, answered on its own Needs you row: Let
 * it (`claimGrant`) and Not now (`claimDeny`) at the crew and dev service its row names
 * (`crewDevAskOf`), the presses its row on the Crew tab and its run card send. A refusal is said
 * once.
 */
import { EnvironmentId } from "@t3tools/contracts";

import { toastManager } from "~/lib/toasts";

import { crewDevAskOf, type WaitingItem } from "../waiting.logic";
import { crewPressFailedWords, useCrewRequests } from "./useCrewCommand";

/** The row's presses; `null` for an item its row opens where it is answered. */
export function useCrewDevAsk(
  item: WaitingItem,
): { readonly letIt: () => void; readonly notNow: () => void } | null {
  const requestsOf = useCrewRequests();
  const ask = crewDevAskOf(item);
  if (ask === null) return null;
  const requests = requestsOf(EnvironmentId.make(ask.environmentId), ask.crewId);
  const press = (tag: "claimGrant" | "claimDeny") => {
    void requests.send({ _tag: tag, host: ask.host }).then((answer) => {
      if (answer === null)
        toastManager.add({ type: "error", title: crewPressFailedWords(requests.lastFailure()) });
    });
  };
  return { letIt: () => press("claimGrant"), notNow: () => press("claimDeny") };
}
