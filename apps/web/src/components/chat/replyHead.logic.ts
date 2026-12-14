/** The reply head's words (product.md, One draft). */
export const REPLY_HEAD_WORDS = {
  try: "Try",
  menu: (number: number) => `Accept #${String(number)}`,
  accept: {
    label: "Accept",
    short: "Accept",
    menu: "Accept for review",
    tip: (number: number) =>
      `#${String(number)} waits for review, with a pull request where GitHub is connected.`,
  },
  "accept-merge": {
    label: "Accept and merge",
    short: "Merge",
    menu: "Accept and merge",
    tip: (number: number) => `Merges #${String(number)} into main once its check passes.`,
  },
  /** Beside the press, as the card says it: accepting this Draft accepts these too. */
  includes: (numbers: ReadonlyArray<number>) =>
    `Includes ${numbers.map((number) => `#${String(number)}`).join(", ")}`,
} as const;

/** #N's tooltip on the head: the commit this reply saved, short; none where zcp named none. */
export function savedWords(saved: string | undefined): string | undefined {
  return saved === undefined ? undefined : `Saved in commit ${saved.slice(0, 7)}`;
}
