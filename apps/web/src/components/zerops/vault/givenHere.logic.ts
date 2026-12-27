/**
 * What a card says of a value given on it once something else closed the ask, and what brings a
 * value main's recipe gives. It knows how the ask stands and whether something was given, never
 * the value.
 */

/** An ask as its card holds it, by what these words need of it. */
export interface GivenAsk {
  readonly ask: {
    readonly key: string;
    readonly environment?: { readonly kind: string; readonly name: string } | undefined;
  };
  readonly record: {
    readonly state: string;
    readonly answer?: { readonly recipe?: boolean | undefined } | null | undefined;
  };
  /** A press under way; `null` for none. */
  readonly pending: object | null;
}

/** What brings a value main's recipe gives to an environment. */
export const recipeBringsWith = ({ kind, name }: { kind: string; name: string }): string =>
  kind === "production" ? "the next release" : `${name}'s next Update`;

/** How this tab's last write of the value from the card ended; `null` for none. */
export type VaultAskWritten = "saved" | "refused" | "unsure" | null;

/**
 * What became of the value typed or saved here, on a card closed by something else than this tab's
 * own press, whose field is gone with it; `null` where nothing was given here, or the card's own
 * line says it.
 */
export function givenHereWords(
  source: Pick<GivenAsk, "record" | "pending">,
  written: VaultAskWritten,
  typed: boolean,
): string | null {
  if (source.record.state === "open") return null;
  if (written === "saved")
    return source.record.state === "saved" ? null : "The value you gave is saved.";
  // Its own outcome is still to come, or the person pressed Not now over it.
  if (source.pending !== null) return null;
  if (written === "unsure")
    return "Zerops didn't say whether the value you gave was saved. The Vault shows it.";
  return typed || written === "refused" ? "The value you gave wasn't saved." : null;
}

/** The same for a card a list draws no more: the notice names the variable, and why nobody asks. */
export function givenHereNotice(
  source: GivenAsk,
  written: VaultAskWritten,
  typed: boolean,
): {
  readonly type: "info" | "warning";
  readonly title: string;
  readonly description: string;
} | null {
  const words = givenHereWords(source, written, typed);
  if (words === null) return null;
  const { ask, record } = source;
  const why =
    record.answer?.recipe === true && ask.environment !== undefined
      ? ` A merged change gives it: it comes with ${recipeBringsWith(ask.environment)}.`
      : "";
  return {
    type: written === "saved" ? "info" : "warning",
    title: `${ask.key} isn't asked for any more`,
    description: `${words}${why}`,
  };
}
