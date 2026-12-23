/**
 * How a design opens for the person reading a Mate (owner, 2026-12-23: anyone who may read a Mate
 * looks at its designs right there; only the person using it changes them). On their own Mate it
 * opens to use; on a colleague's it opens to look, and where the person has a Mate of their own in
 * the same project the way on is to edit the same design there. One decision, read by every press
 * that opens a design and by what the canvas offers.
 */
export type DesignDoor =
  | { readonly kind: "use" }
  | {
      readonly kind: "look";
      /** Whose Mate it is, by name, where known. */
      readonly owner: string | null;
      /** The person's own Mate in the same project, where the same design is theirs to edit. */
      readonly edit: { readonly projectId: string; readonly name: string } | null;
    };

export interface DoorMate {
  readonly projectId: string;
  readonly name: string;
  /** The project (application) it belongs to. */
  readonly groupId: string | null;
}

export function designDoor(input: {
  /** The person operates this Mate: its design is theirs to use. */
  readonly operates: boolean;
  readonly here: DoorMate | null;
  /** Who operates the Mate, by name. */
  readonly owner: string | null;
  /** The person's own Mates, everywhere. */
  readonly own: ReadonlyArray<DoorMate>;
}): DesignDoor {
  if (input.operates) return { kind: "use" };
  const here = input.here;
  const theirs =
    here === null || here.groupId === null
      ? undefined
      : input.own.find(
          (mate) => mate.groupId === here.groupId && mate.projectId !== here.projectId,
        );
  return {
    kind: "look",
    owner: input.owner,
    edit: theirs === undefined ? null : { projectId: theirs.projectId, name: theirs.name },
  };
}

/**
 * The canvas's one line for a design opened to look: whose it is, with the press that edits it in
 * the person's own Mate ("Ana's design · Edit in Mira"); only "View only" where they have none.
 */
export function lookLine(door: Extract<DesignDoor, { kind: "look" }>): {
  readonly words: string;
  readonly press: string | null;
} {
  if (door.edit === null) return { words: "View only", press: null };
  return { words: `${door.owner ?? "Someone else"}'s design`, press: `Edit in ${door.edit.name}` };
}
