/** What the reader may do to a project now, wherever its name stands; an act not theirs is none. */
import { releaseWaits } from "@t3tools/client-runtime/data/projections/project";
import { Atom } from "effect/reactivity";

import { useAccountOrgId, useProjection } from "./accountData";
import { useAddMateDoor } from "./addMateDoor";
import { useAddMate } from "./newMate";
import { useOpenNextRelease } from "./putLive";

type Waiting = ReturnType<typeof releaseWaits.derive>;

const NO_RELEASE_WAITS = Atom.make<Waiting>([]);

export function useProjectActs(groupId: string): {
  /** Opens the New Mate dialog over the view on screen. */
  readonly addMate: (() => void) | undefined;
  /** The release that waits, as its row's mark counts it, and the press that opens it. */
  readonly release: { readonly waits: Waiting[number][1]; readonly open: () => void } | undefined;
} {
  const addMate = useAddMate();
  const adds = useAddMateDoor()(groupId).kind === "offered";
  const waiting = useProjection(releaseWaits, useAccountOrgId(), NO_RELEASE_WAITS);
  const waits = waiting.find(([appId]) => appId === groupId)?.[1];
  const openNextRelease = useOpenNextRelease(groupId);
  return {
    addMate: adds ? () => addMate(groupId) : undefined,
    release: waits === undefined ? undefined : { waits, open: () => openNextRelease() },
  };
}
