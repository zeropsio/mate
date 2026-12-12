import {
  appBirthDeletes,
  sharedBirthsAtom,
  type SharedBirth,
  type SharedBirthState,
} from "@t3tools/client-runtime/data";
import { useAtomValue } from "@effect/atom-react";
import { useMemo } from "react";
import { useZeropsSession } from "./ZeropsSessionProvider";

export { birthPresentation as sharedBirthPresentation } from "@t3tools/client-runtime/data";

/** The organization's births, proven by the account data layer for this person. */
export function useSharedBirthState(): SharedBirthState {
  const { user } = useZeropsSession();
  return useAtomValue(sharedBirthsAtom(user?.id ?? ""));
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

/** An application's births as its deletion offers them to this person (`appBirthDeletes`). */
export function useAppBirthDeletes(appId: string | undefined) {
  const births = useSharedBirths();
  return useMemo(() => appBirthDeletes(births, appId), [births, appId]);
}
