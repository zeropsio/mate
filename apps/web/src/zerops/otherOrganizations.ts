/**
 * How much waits for the person in their other organizations, and which they muted: the dot on their
 * photo in the menu's capsule and the account panel's list read this one answer. HQ says when it
 * changes. The tab also asks with the menu's fill and as the person comes back, for the role that
 * they have by then.
 */
import {
  otherWaits,
  otherWaitsDemand,
  otherWaitsWhole,
  type OtherWaits,
} from "@t3tools/client-runtime/data";
import { zeropsErrorMessage } from "@t3tools/client-runtime/zerops/errors";
import { Atom } from "effect/reactivity";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useLoadFilled } from "~/lib/loadFills";

import { useAccountDataOptional, useProjection } from "./accountData";
import { accountHqApi, configuredHq } from "./accountHq";
import { useTabShown } from "./browserSignals";
import { useZeropsSessionOptional } from "./sessionContext";

/** The organization shown, once the menu has filled; null for a person in no other. */
function useAsker(): string | null {
  const orgId = useAccountDataOptional()?.orgId ?? null;
  const several = (useZeropsSessionOptional()?.organizations.length ?? 0) > 1;
  return useLoadFilled("menu") && several ? orgId : null;
}

const NONE = Atom.make<OtherWaits>({});

/** What HQ says of each other organization, by its id. */
export const useOtherOrganizationsWaits = (): OtherWaits =>
  useProjection(otherWaits, useAsker(), NONE);

const NOT_WHOLE = Atom.make(false);

/** HQ has named every one of them: only then does one that is missing say anything. */
export const useOtherOrganizationsWhole = (): boolean =>
  useProjection(otherWaitsWhole, useAsker(), NOT_WHOLE);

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

export interface OrganizationMutes {
  /** What the person pressed and HQ has not said back yet, by organization. */
  readonly wished: Readonly<Record<string, boolean>>;
  /** Why HQ refused the last press. */
  readonly failure: string | null;
  readonly onMute: (orgId: string, muted: boolean) => void;
}

/**
 * Mutes an organization or lets it speak, on every device of the person. The word is kept by that
 * organization, so it is told there, and every tab hears it back in `waits`.
 */
export function useMutedOrganizations(waits: OtherWaits): OrganizationMutes {
  const client = useZeropsSessionOptional()?.client;
  const [wished, setWished] = useState<Readonly<Record<string, boolean>>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const open = Object.entries(wished).filter(
    ([id, muted]) => (waits[id]?.muted ?? false) !== muted,
  );
  if (open.length < Object.keys(wished).length) setWished(Object.fromEntries(open));
  const onMute = useCallback(
    (orgId: string, muted: boolean) => {
      const api = client === undefined ? null : accountHqApi(client, orgId, configuredHq());
      if (api === null) return;
      setFailure(null);
      setWished((held) => ({ ...held, [orgId]: muted }));
      api.muteOrganization(muted).catch((cause: unknown) => {
        setFailure(zeropsErrorMessage(cause));
        setWished(({ [orgId]: _refused, ...held }) => held);
      });
    },
    [client],
  );
  return useMemo(() => ({ wished, failure, onMute }), [failure, onMute, wished]);
}
