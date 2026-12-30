/**
 * What a Mate makes into one design's boxes now on HQ's key (`DesignMaking`): its whole list at
 * each change, from HQ taking a make until its file stands in its box, or a failure until read.
 * One fact per Mate and folder, beside the design's own (`mateDesign`).
 */
import type { DesignMaking } from "@t3tools/contracts";

import { scopeOf, type FamilySpec } from "./spec.ts";
import { mateDesignId, type MateDesignKey } from "./mateDesign.ts";

export type MateDesignMakingValue = ReadonlyArray<DesignMaking>;

declare module "../model.ts" {
  interface FamilyValues {
    readonly mateDesignMaking: MateDesignMakingValue;
  }
}

export const mateDesignMakingFamily: FamilySpec<"mateDesignMaking"> = {
  family: "mateDesignMaking",
  authority: "mate",
  scope: {
    source: "mate",
    suffix: "design-making",
    leaving: "removed",
    demand: "detail",
    mode: "realtime",
  },
};

export const mateDesignMakingLink = (key: MateDesignKey) =>
  `mate:design-making-${mateDesignId(key)}` as const;
export const mateDesignMakingScope = (key: MateDesignKey) =>
  scopeOf(mateDesignMakingFamily, `design-making-${mateDesignId(key)}`);
