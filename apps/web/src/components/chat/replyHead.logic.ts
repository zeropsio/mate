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
  release: {
    label: "Merge and release…",
    short: "Release…",
    menu: "Merge and release…",
    tip: (number: number) => `Merges #${String(number)}, then releases everything merged by then.`,
    title: (number: number) => `Merge and release #${String(number)}?`,
    description: (number: number) =>
      `This merges #${String(number)}, then releases everything merged by then to Production.`,
    confirm: "Merge and release",
  },
} as const;

/** #N's tooltip on the head: the commit this reply saved, short; none where zcp named none. */
export function savedWords(saved: string | undefined): string | undefined {
  return saved === undefined ? undefined : `Saved in commit ${saved.slice(0, 7)}`;
}
