import {
  appBirthsOf,
  helloDeadline,
  sharedBirthsAtom,
  type SharedBirth,
  type SharedBirthState,
} from "@t3tools/client-runtime/data";
import { useAtomValue } from "@effect/atom-react";
import { useWakeAt } from "./useNowMs";
import { useMemo } from "react";
import { useZeropsSession } from "./ZeropsSessionProvider";

export { birthPresentation as sharedBirthPresentation } from "@t3tools/client-runtime/data";

/** The organization's births, proven by the account data layer for this person. */
export function useSharedBirthState(): SharedBirthState {
  const { user } = useZeropsSession();
  const state = useAtomValue(sharedBirthsAtom(user?.id ?? ""));
  const wokeAt = useWakeAt(state.open.flatMap((birth) => helloDeadline(birth) ?? []));
  return useMemo(() => {
    const observedAt = Math.max(Date.now(), wokeAt);
    return {
      ...state,
      open: state.open.map((birth) =>
        helloDeadline(birth) === undefined ? birth : { ...birth, observedAt },
      ),
    };
  }, [state, wokeAt]);
}

export function useSharedBirths(): ReadonlyArray<SharedBirth> {
  return useSharedBirthState().open;
}

/** A person's Chief remains visible during its shared birth, including after a reload. */
export function useOwnChiefBirth(): SharedBirth | undefined {
  const { user } = useZeropsSession();
  const { open } = useSharedBirthState();
  return user == null
    ? undefined
    : open.find((birth) => birth.chief === true && birth.madeBy === user.id);
}

/** An application's births as its deletion reads them (`appBirthsOf`). */
export function useAppBirths(appId: string | undefined) {
  const births = useSharedBirths();
  return useMemo(() => appBirthsOf(births, appId), [births, appId]);
}
