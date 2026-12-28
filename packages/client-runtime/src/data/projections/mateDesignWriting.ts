/** The pages of one design agents' calls are writing now, as the account holds them. */
import { mateDesignId, type MateDesignKey } from "../families/mateDesign.ts";
import type { MateDesignWritingValue } from "../families/mateDesignWriting.ts";
import type { Projection } from "../store.ts";

/** What the Mate told of the pages being written: `pages` once it told any. */
export type MateDesignWritingRead =
  | { readonly told: false }
  | { readonly told: true; readonly pages: MateDesignWritingValue };

const UNTOLD: MateDesignWritingRead = { told: false };

/** The fact's own map, so a reader sees a change only when a page grew, came or ended. */
export const mateDesignWriting: Projection<MateDesignKey, MateDesignWritingRead> = {
  name: "mateDesignWriting",
  keyOf: mateDesignId,
  equals: (left, right) =>
    left.told === right.told && (!left.told || !right.told || left.pages === right.pages),
  derive: (read, key) => {
    const fact = read.fact("mateDesignWriting", mateDesignId(key));
    return fact.kind === "known" ? { told: true, pages: fact.value } : UNTOLD;
  },
};
