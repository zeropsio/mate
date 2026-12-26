/**
 * How much waits for the person in their other organizations: the dot on their photo in the menu's
 * capsule and the counts in the account panel's list read this one answer. HQ says when a number
 * changes. The tab also asks with the menu's fill and as the person comes back, for the role that
 * they have by then.
 */
import { otherWaits, otherWaitsDemand, type OtherWaits } from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { useCallback, useEffect, useRef } from "react";

import { useLoadFilled } from "~/lib/loadFills";

import { useAccountDataOptional, useProjection } from "./accountData";
import { useTabShown } from "./browserSignals";
import { useZeropsSessionOptional } from "./sessionContext";

/** The organization shown, once the menu has filled; null for a person in no other. */
function useAsker(): string | null {
  const orgId = useAccountDataOptional()?.orgId ?? null;
  const several = (useZeropsSessionOptional()?.organizations.length ?? 0) > 1;
  return useLoadFilled("menu") && several ? orgId : null;
}

const NONE = Atom.make<OtherWaits>({});

/** How much waits in each other organization, by its id: only where something does. */
export const useOtherOrganizationsWaits = (): OtherWaits =>
  useProjection(otherWaits, useAsker(), NONE);

/** Asks again how much waits in the others. */
export function useOtherOrganizationsAgain(): () => void {
  const orgId = useAsker();
  const retryDetail = useAccountDataOptional()?.retryDetail;
  return useCallback(() => {
    if (orgId !== null) retryDetail?.(otherWaitsDemand(orgId));
  }, [orgId, retryDetail]);
}

/** A return to the tab this soon asks nothing: HQ says what changed. */
const FRESH_MS = 60_000;

/** Asks again each time the person returns to the tab. The menu calls it, once. */
export function useOtherOrganizationsFollow(): void {
  const again = useOtherOrganizationsAgain();
  const shown = useTabShown();
  const leftAt = useRef<number | null>(null);
  useEffect(() => {
    if (!shown) {
      leftAt.current ??= Date.now();
      return;
    }
    const left = leftAt.current;
    leftAt.current = null;
    if (left !== null && Date.now() - left >= FRESH_MS) again();
  }, [again, shown]);
}
