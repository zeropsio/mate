/** The orders an opening's questions are answered in: the recording's own, never the machine's. */

/** A question that waits for its answer. */
export interface Held {
  /** Whom it asks and what. */
  readonly asked: string;
  /** The whole question: two of one path differ only here. */
  readonly said: string;
  /** The page's rest it was asked before: the machine alone orders what comes within one. */
  readonly rest: number;
}

/**
 * Which answer comes first decides what a page asks next, so each opening is counted under both
 * orders in which growths showed. The answers named here come once no other waits, the first named
 * first.
 */
export const orders = {
  "HQ's menu late": [/^hq scope navigation$/u, /^zerops POST .*\/search$/u],
  "Zerops last": [/^zerops /u],
} as const satisfies Readonly<Record<string, readonly RegExp[]>>;
export type Order = keyof typeof orders;

/** The question answered next: the one asked first, by its words where one rest asked several. */
export function nextAnswered<One extends Held>(
  held: readonly One[],
  order: Order,
): One | undefined {
  const late = ({ asked }: Held) => orders[order].findIndex((one) => one.test(asked));
  return held.toSorted(
    (one, other) =>
      late(one) - late(other) ||
      one.rest - other.rest ||
      (`${one.asked} ${one.said}` < `${other.asked} ${other.said}` ? -1 : 1),
  )[0];
}
