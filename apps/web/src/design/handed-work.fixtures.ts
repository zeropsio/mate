/**
 * A Mate's changes as a design state or a case hands them to a run's result: the work door's
 * reading of what HQ would say of them, for one application, at a fixed clock.
 */
import {
  handedReading,
  type HandedWork,
} from "@t3tools/client-runtime/data/projections/work/__fixtures__/handedWork";

import type { ResultFacts } from "~/components/chat/runResult.logic";

/** What HQ says of a Mate's changes in one application, and the clock the state reads them at. */
export interface HandedRunWork extends HandedWork {
  readonly groupId: string;
  readonly clock?: (iso: string) => string;
}

/** The changes a run's result reads for the state: every change its records list. */
export function handedChanges(work: HandedRunWork): NonNullable<ResultFacts["changes"]> {
  return {
    groupId: work.groupId,
    reading: handedReading(work),
    clock: work.clock ?? ((at) => at),
  };
}
