/** Each Mate's face as HQ records it, by its project's id: who a row about a project is led by. */
import { useAtomValue } from "@effect/atom-react";
import { type HqMateIdentity, shownHqMateIdentitiesAtom } from "@t3tools/client-runtime/data";
import { useMemo } from "react";

import { useMineMates } from "./mateScope";

export type KnownMateFace = HqMateIdentity;

export function useRecordedMateFaces(): Readonly<Record<string, KnownMateFace>> {
  return useAtomValue(shownHqMateIdentitiesAtom);
}

/** One project's Mate, following its face alone; undefined where the project holds none. */
export function useMateFaceOf(projectId: string): KnownMateFace | undefined {
  return useAtomValue(shownHqMateIdentitiesAtom, (faces) => faces[projectId]);
}

/** The person's own Mates, as HQ records their faces: whom their Chief gives work to. */
export function useMyMateFaces(): ReadonlyArray<KnownMateFace> {
  const faces = useRecordedMateFaces();
  const mine = useMineMates();
  return useMemo(() => (mine ?? []).flatMap((projectId) => faces[projectId] ?? []), [faces, mine]);
}
