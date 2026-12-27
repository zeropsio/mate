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

/**
 * How long a person's work stands unsaved after their last act before the sign says so. A Mate
 * saves a lone act a second after the drawing rests, a run of acts three seconds after, and the
 * save itself takes one to three more: measured live, 1.9 to 5.8 s from the act to saved.
 */
export const SAVING_QUIET_MS = 10_000;
/**
 * How long anything stands unsaved, however busy the drawing, before the sign says so: a Mate
 * saves a design drawn on without a pause at least every twenty seconds, and the save takes more.
 */
export const SAVING_LONGEST_MS = 30_000;

/** A spell of unsaved work: since when, and the person's last write in it. */
export interface SavingSpell {
  readonly from: number;
  /** Null: none of theirs, only the Mate's own saving (an agent's drawing). */
  readonly last: number | null;
  readonly writing: boolean;
}

/**
 * The spell of unsaved work as it stands now: it begins when saving does, takes each of the
 * person's writes as it begins, and ends with the saving. The same spell while nothing changed.
 */
export function savingSpell(
  spell: SavingSpell | null,
  now: { readonly saving: boolean; readonly writing: boolean; readonly now: number },
): SavingSpell | null {
  if (!now.saving) return null;
  if (spell !== null && spell.writing === now.writing) return spell;
  return {
    from: spell?.from ?? now.now,
    last: now.writing ? now.now : (spell?.last ?? null),
    writing: now.writing,
  };
}

/**
 * When the sign says the spell's saving: once its work stood unsaved longer than a save ordinarily
 * takes. Until then the sign keeps what it said, as nothing in it has changed for anybody else.
 */
export const savingSaidAt = (spell: SavingSpell): number =>
  Math.min(
    spell.from + SAVING_LONGEST_MS,
    spell.last === null ? Infinity : spell.last + SAVING_QUIET_MS,
  );
