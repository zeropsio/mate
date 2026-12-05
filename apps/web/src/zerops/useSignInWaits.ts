import { useAtomValue } from "@effect/atom-react";
import {
  accountReadsAtom,
  mateDeletionOfProject,
  mateGoing,
  mateSignIn,
} from "@t3tools/client-runtime/data";
import { hasMate, projectNameInApp } from "@t3tools/client-runtime/zerops";
import { mateSignInAttention, mateSignInNeeded } from "@t3tools/client-runtime/zerops/mateSignIn";
import type { ZeropsCandidate } from "@t3tools/client-runtime/zerops/candidates";
import { Atom } from "effect/reactivity";
import { useCallback, useMemo } from "react";

import { sameValue } from "@t3tools/client-runtime/data/projections/equal";
import { useZeropsSessionOptional } from "./sessionContext";

function signInWaitsAtom(
  candidates: ReadonlyArray<ZeropsCandidate>,
  viewer: string | undefined,
  linkedOnly: boolean,
) {
  return Atom.make((get): Readonly<Record<string, string>> => {
    const account = get(accountReadsAtom);
    if (account?.orgId == null || viewer === undefined) return {};
    const waits: Record<string, string> = {};
    for (const candidate of candidates) {
      if (!hasMate(candidate) || mateGoing(mateDeletionOfProject(candidate.project))) continue;
      if (linkedOnly && candidate.group !== "connected") continue;
      const projectId = candidate.project.id;
      const standing = get(
        account.data.project(mateSignIn, { orgId: account.orgId, projectId, viewer }),
      );
      if (!mateSignInNeeded(standing) || !standing.waitsOnViewer) continue;
      if (!linkedOnly && candidate.group !== "connected" && standing.need !== "first-sign-in")
        continue;
      const attention = mateSignInAttention(standing, projectNameInApp(candidate.project));
      if (attention !== null) waits[projectId] = attention.text;
    }
    return waits;
  }).pipe(Atom.withEquality(sameValue));
}

function useSignInWaitLines(candidates: ReadonlyArray<ZeropsCandidate>, linkedOnly: boolean) {
  const viewer = useZeropsSessionOptional()?.user?.id;
  return useAtomValue(
    useMemo(
      () => signInWaitsAtom(candidates, viewer, linkedOnly),
      [candidates, viewer, linkedOnly],
    ),
  );
}

/** A sign-in that holds the Add a Mate offer, including a first sign-in while connecting. */
export function useAwaitsYourSignIn(
  candidates: ReadonlyArray<ZeropsCandidate>,
): (candidate: ZeropsCandidate) => boolean {
  const waits = useSignInWaitLines(candidates, false);
  return useCallback(
    (candidate: ZeropsCandidate) => waits[candidate.project.id] !== undefined,
    [waits],
  );
}

/** The viewer's actionable sign-ins, for the count of Mates waiting on them. */
export function useSignInWaits(
  candidates: ReadonlyArray<ZeropsCandidate>,
): (candidate: ZeropsCandidate) => string | undefined {
  const waits = useSignInWaitLines(candidates, true);
  return useCallback((candidate: ZeropsCandidate) => waits[candidate.project.id], [waits]);
}
