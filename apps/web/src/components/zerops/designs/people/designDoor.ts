/**
 * Where a design opens for the person reading a Mate (owner, 2026-12-23: only the person using a
 * Mate may use its design). On their own Mate it opens here; on a colleague's it opens in their own
 * Mate of the same project, the same design; with none of their own there, it opens nowhere and
 * says so. One decision, read by every press that would open a design.
 */
export type DesignDoor =
  | { readonly kind: "here" }
  | { readonly kind: "own"; readonly projectId: string; readonly name: string }
  | { readonly kind: "none"; readonly project: string | null };

export interface DoorMate {
  readonly projectId: string;
  readonly name: string;
  /** The project (application) it belongs to. */
  readonly groupId: string | null;
}

export function designDoor(input: {
  /** The person operates this Mate: its design is theirs to use. */
  readonly operates: boolean;
  readonly here: (DoorMate & { readonly project: string | null }) | null;
  /** The person's own Mates, everywhere. */
  readonly own: ReadonlyArray<DoorMate>;
}): DesignDoor {
  if (input.operates) return { kind: "here" };
  const here = input.here;
  const theirs =
    here === null || here.groupId === null
      ? undefined
      : input.own.find(
          (mate) => mate.groupId === here.groupId && mate.projectId !== here.projectId,
        );
  return theirs === undefined
    ? { kind: "none", project: here?.project ?? null }
    : { kind: "own", projectId: theirs.projectId, name: theirs.name };
}

/** What a press that would open a design says when it opens nowhere. */
export function noDoorWords(door: Extract<DesignDoor, { kind: "none" }>): string {
  return door.project === null
    ? "A design opens only in your own Mate, and you have none here."
    : `A design opens only in your own Mate, and you have none in ${door.project}.`;
}
