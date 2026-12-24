/** How long what was drawn is said as saving after its answer while the Mate says nothing: the client's bound. */
export const OWN_SAVING_MS = 20_000;

/** What the Mate last said of the design's saving: `at`, the moment of the save it stands at. */
export type MateWord = { readonly _tag: string; readonly at?: string | null } | undefined;

/** A person's own write held as saving: the design, the save it stood at, and when it was answered. */
export interface OwnSaving {
  readonly path: string;
  readonly at: string | null;
  readonly answered: number | null;
}

/**
 * Whether what the person drew is still said as saving (`designStanding`'s `writing`): from their
 * write until the Mate itself says it saves (its word carries it from there: a Mate with steps
 * waiting never says saved), says saved anew, or says it is not saved; or, saying nothing at all,
 * for `OWN_SAVING_MS` after the answer. Another design opened lets it go. Null: not held.
 */
export function ownSaving(
  held: OwnSaving | null,
  now: {
    readonly path: string;
    readonly writing: boolean;
    readonly saved: MateWord;
    readonly now: number;
  },
): OwnSaving | null {
  const { saved } = now;
  const at = saved?._tag === "saved" ? (saved.at ?? null) : null;
  if (now.writing)
    return held !== null && held.path === now.path && held.answered === null
      ? held
      : { path: now.path, at: held?.path === now.path ? held.at : at, answered: null };
  if (held === null || held.path !== now.path) return null;
  // The Mate's own word from the answer on: saving, not saved, or saved anew.
  if (saved?._tag !== "saved" || at !== held.at) return null;
  const answered = held.answered ?? now.now;
  return now.now - answered > OWN_SAVING_MS ? null : { ...held, answered };
}
