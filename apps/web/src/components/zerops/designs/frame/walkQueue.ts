/**
 * The walks of saves that land one on another: a save that lands while the walk before it is still
 * drawn is drawn after it, so pieces that land at once come one after the other, each with its
 * hand; one that would wait past `most` has what is drawn stand at once. A hand's pointer takes a
 * walk whole, so a walk told carries first the steps its hand still had to go of the walks before.
 * Sent as its own source with the frame's runtime (`FRAME_RUNTIME`): it references nothing outside
 * itself.
 */
export function walkQueue(most: number) {
  /** When the walk drawn now ends, on the page's clock. */
  let endsAt = 0;
  /** The steps told of the walks under way, by hand, at their times on the page's clock. */
  let told: Array<{
    readonly hand: string | undefined;
    readonly at: number;
    readonly step: object;
  }> = [];
  return {
    /**
     * A change comes at `now`: how long its walk waits for the one drawn, and whether what is
     * drawn stands at once first (`settle`): a change nobody marked (the person's), or one that
     * would wait too long.
     */
    change: (
      now: number,
      marked: boolean,
    ): { readonly after: number; readonly settle: boolean } => {
      const behind = endsAt - now;
      if (!marked || behind > most) {
        endsAt = 0;
        told = [];
        return { after: 0, settle: true };
      }
      return { after: Math.max(0, behind), settle: false };
    },
    /** A walk of `hand` drawn from `now`, its steps at their times from then: what is told of it. */
    tell: <Step extends { readonly at: number; readonly span: number }>(
      now: number,
      hand: string | undefined,
      steps: ReadonlyArray<Step>,
    ): ReadonlyArray<Step | (object & { readonly at: number })> => {
      told = told.filter((one) => one.at > now);
      const before = told
        .filter((one) => one.hand === hand)
        .map((one) => ({ ...one.step, at: one.at - now }));
      for (const step of steps) {
        told.push({ hand, at: now + step.at, step });
        endsAt = Math.max(endsAt, now + step.at + step.span);
      }
      return [...before, ...steps];
    },
  };
}
