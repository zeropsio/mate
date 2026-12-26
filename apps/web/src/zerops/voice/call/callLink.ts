/**
 * The page's link to the Mate's server while a call is on: when it was last lost, for how long, and
 * whether its person was looking. It goes into the call's line in the Mate's log, so a call that
 * dropped tells what it dropped on.
 */
import type { VoiceCallTrace } from "@t3tools/contracts";

type Link = NonNullable<VoiceCallTrace["link"]>;

export function callLink(ports: {
  /** The press the call began with, on the same clock as `now`. */
  readonly since: number;
  readonly now: () => number;
  readonly hidden: () => boolean;
}) {
  const began = ports.since;
  let losses = 0;
  let last: { readonly at: number; readonly hidden: boolean; back: number | null } | null = null;
  return {
    sees: (up: boolean) => {
      const lost = last !== null && last.back === null;
      if (up === !lost) return;
      if (up) {
        last!.back = ports.now();
        return;
      }
      losses += 1;
      last = { at: ports.now(), hidden: ports.hidden(), back: null };
    },
    told: (): Link => ({
      losses,
      hiddenAtEnd: ports.hidden(),
      ...(last === null
        ? {}
        : {
            lostAtMs: Math.round(last.at - began),
            lostHidden: last.hidden,
            goneMs: last.back === null ? null : Math.round(last.back - last.at),
          }),
    }),
  };
}
