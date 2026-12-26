import { releaseWait, type ReadAfresh, type ReleaseWait } from "@t3tools/client-runtime/data";
import { changeWorkKey } from "@t3tools/shared/hqWork";
import { Atom } from "effect/reactivity";
import { useEffect, useState } from "react";

import { useAccountDataOptional, useAccountOrgId, useProjection } from "./accountData";
import { useHeldForKey } from "./useHeldFor";

const UNREAD = Atom.make<ReleaseWait>("unread");
/** How long the press waits for HQ before Needs you opens without its answer. */
const ANSWER_WAIT_MS = 8_000;

/** Where a pressed release request opens. */
export type PressedAskPlace = "needs-you" | "board";

/** The work a pressed ask to merge opens on its application's Task Board: the change's own sheet. */
export const pressedMergeWork = (number: number): string => changeWorkKey(number);

/**
 * Needs you while the request waits on the person, the application's Task Board once it does not,
 * `null` while HQ has not said. `heard` is a read HQ began after the press; without one by the
 * deadline Needs you opens, which says itself what it waits for.
 */
export function pressedAskPlace(input: {
  readonly heard: ReadAfresh | null;
  readonly wait: ReleaseWait;
  readonly overdue: boolean;
}): PressedAskPlace | null {
  if (input.heard === "refused") return "board";
  if (input.heard === "answered" && input.wait !== "unread")
    return input.wait === "waits" ? "needs-you" : "board";
  return input.heard === "unanswered" || input.overdue ? "needs-you" : null;
}

/**
 * Where the release request of `appId` opens, `null` until HQ says or without one. A phone wakes
 * with the page it left, so only HQ's answer to a read begun now says how the request stands.
 */
export function usePressedAsk(appId: string | null): PressedAskPlace | null {
  const orgId = useAccountOrgId();
  const readAfresh = useAccountDataOptional()?.readAfresh;
  const [heard, setHeard] = useState<{ readonly of: string; readonly read: ReadAfresh } | null>(
    null,
  );
  const overdue = useHeldForKey(appId, ANSWER_WAIT_MS);
  const wait = useProjection(
    releaseWait,
    orgId === null || appId === null ? null : { orgId, appId },
    UNREAD,
  );
  useEffect(() => {
    if (readAfresh === undefined || orgId === null || appId === null) return;
    const stop = new AbortController();
    void readAfresh(
      { family: "hqAppDetail", ownerId: appId },
      { within: ANSWER_WAIT_MS, signal: stop.signal },
    ).then((read) => {
      if (!stop.signal.aborted) setHeard({ of: appId, read });
    });
    return () => stop.abort();
  }, [appId, orgId, readAfresh]);
  return appId === null
    ? null
    : pressedAskPlace({ heard: heard?.of === appId ? heard.read : null, wait, overdue });
}
