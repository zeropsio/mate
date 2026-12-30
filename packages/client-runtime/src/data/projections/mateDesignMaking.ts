/** What a Mate makes into one design's boxes now, as the account holds it. */
import type { DesignMaking } from "@t3tools/contracts";

import { mateDesignId, type MateDesignKey } from "../families/mateDesign.ts";
import type { Projection } from "../store.ts";

/**
 * The Mate's own list, so a reader sees a change only when a make came, moved on or left; `null`
 * until the Mate told it.
 */
export const mateDesignMaking: Projection<MateDesignKey, ReadonlyArray<DesignMaking> | null> = {
  name: "mateDesignMaking",
  keyOf: mateDesignId,
  equals: (left, right) => left === right,
  derive: (read, key) => {
    const fact = read.fact("mateDesignMaking", mateDesignId(key));
    if (fact.kind !== "known") return null;
    return fact.value;
  },
};
