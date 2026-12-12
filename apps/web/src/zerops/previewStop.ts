/**
 * A Preview build's Stop, as an act (design-system §9, Answered): it ends on HQ's typed answer,
 * stopped, or the build had already ended; its failure is said under the press, never a toast.
 */
import { shownHqNavigationAtom } from "@t3tools/client-runtime/data";
import { useAtomValue } from "@effect/atom-react";
import { useMemo } from "react";

import { useAccountOrgId } from "./accountData";
import type { AccountOperations } from "./accountOperations";
import { useAct, type ActWords } from "./act";

/** The Stop's intent, as the account's operations take it. */
type StopIntent = Extract<
  Parameters<AccountOperations["submit"]>[0],
  { kind: "stop-preview-build" }
>;
type StopLink = StopIntent["link"];
type StopPin = Omit<StopIntent, "kind" | "link" | "orgId">;
/** HQ's answer: the build's state after the Stop, `stopped` or the end it had already reached. */
type StopAnswer = { readonly state: string } | null;

const REFUSALS: Readonly<Record<string, string>> = {
  revision_moved: "The draft changed before it could be stopped.",
  build_not_found: "That work is no longer available to stop.",
  not_your_change: "Only the draft's author can stop it.",
  not_author_or_admin: "You cannot stop this work.",
};

export const PREVIEW_STOP_WORDS: ActWords<StopAnswer> = {
  label: "Stop",
  working: "Stopping…",
  waitsOn: "HQ",
  unconfirmed: "HQ may have stopped it; its answer was lost. Press Stop to ask again.",
  failed: ({ code, reason }) =>
    (code === null ? undefined : REFUSALS[code]) ?? reason ?? "Could not stop it. Try again.",
  done: (result) =>
    result === null || result.state === "stopped" ? null : "It had already finished.",
};

/** The Stop of a change's running Preview build; `undefined` where it cannot be sent here. */
export function usePreviewStop(link: StopLink, pin: StopPin | undefined) {
  const orgId = useAccountOrgId();
  const hqLive = useAtomValue(shownHqNavigationAtom, (read) => read.link.kind === "live");
  const intent = useMemo(
    () =>
      orgId === null || pin === undefined || !hqLive
        ? undefined
        : ({ kind: "stop-preview-build", link, orgId, ...pin } as StopIntent),
    // The link and pin by value: a new object each render is the same press.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [orgId, hqLive, link.appId, link.number, JSON.stringify(pin)],
  );
  return useAct(PREVIEW_STOP_WORDS, "answer", intent);
}
