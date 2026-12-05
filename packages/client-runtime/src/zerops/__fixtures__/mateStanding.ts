import type { ZeropsLeaseStart } from "@t3tools/contracts";

import { productionStanding } from "../work/placeLine.ts";
import type { MateFlowChange } from "../projectFlow.ts";
import { navigationStandingLiteral, standingLiterals as hq } from "../standingLiterals.ts";

export {
  overviewStandingLiterals,
  runVersionLiterals,
  sitesCopyLiterals,
  sitesDraftLiterals,
  sitesStandingLiterals,
} from "../standingLiterals.ts";

export const sitesReleaseInFlight = productionStanding({ inFlight: "v0.1.61" });

export const composerStartQuestion = {
  pendingAsk: "start",
  mate: "Wren",
  choice: "Layout",
} as const;

export const composerLeaseStarts = {
  "S-start-main": { without: [] },
  "S-start-base": { base: { number: 42, version: 3 }, without: [] },
  "S-start-without": { without: [42] },
} as const satisfies Record<string, ZeropsLeaseStart>;

export const composerStartBase = { title: "Layout", acceptedAt: "2026-11-29T08:15:00.000Z" };

/** One Mate of a Mate-line case: its last words and its changes, oldest first. */
export interface MateLineMate {
  readonly id: string;
  readonly name: string;
  readonly says: string;
  readonly changes: ReadonlyArray<MateFlowChange>;
}

/** One project of a Mate-line case, holding one Mate or more. */
export interface MateLineCase {
  readonly id: string;
  readonly project: string;
  readonly mates: ReadonlyArray<MateLineMate>;
}

function lineMate(
  id: string,
  name: string,
  says: string,
  changes: ReadonlyArray<
    readonly [number, string, Parameters<typeof navigationStandingLiteral>[2]]
  >,
): MateLineMate {
  return {
    id,
    name,
    says,
    changes: changes.map(([number, title, answer]) => ({
      ...navigationStandingLiteral(number, title, answer),
      mateProjectId: id,
      hasHead: answer.standing?.change != null,
    })),
  };
}

/**
 * The line under a Mate's name in each standing: one ready Draft, five changes waiting, a failure,
 * a conflict, nothing waiting, a change on its way, and a project of two Mates whose folded row
 * speaks for its first.
 */
export const mateLineLiterals: ReadonlyArray<MateLineCase> = [
  {
    id: "tea",
    project: "Tea",
    mates: [
      lineMate("tea-wren", "Wren", "The README now says how to ask the start question.", [
        [1, "Append start question check to the README", hq.ready],
      ]),
    ],
  },
  {
    id: "postcards",
    project: "Postcards",
    mates: [
      lineMate("postcards-finch", "Finch", "Both filters are in and the grid follows them.", [
        [1, "Tidy the catalogue", hq.mergeableAuthor],
        [2, "Add item filters", hq.ready],
        [3, "Group postcards by city", hq.readyFirstVersion],
        [4, "Sort cities by distance", hq.mergeableMergerAsked],
        [5, "Show a map beside the grid", hq.mergeableSoleMerger],
      ]),
    ],
  },
  {
    id: "bakery",
    project: "Bakery",
    mates: [
      lineMate("bakery-lark", "Lark", "The order form is done.", [
        [1, "Take orders for whole cakes", hq.failed],
        [2, "Print the daily menu", hq.ready],
      ]),
    ],
  },
  {
    id: "harbor",
    project: "Harbor",
    mates: [
      lineMate("harbor-dove", "Dove", "The checkout total rounds to cents now.", [
        [1, "Fix the checkout total", hq.conflictAuthor],
      ]),
    ],
  },
  {
    id: "lantern",
    project: "Lantern",
    mates: [
      lineMate(
        "lantern-robin",
        "Robin",
        "Archived books stay out of the search until you say otherwise.",
        [],
      ),
    ],
  },
  {
    id: "orchard",
    project: "Orchard",
    mates: [
      lineMate("orchard-juno", "Juno", "The ferns get water on Fridays now.", [
        [1, "Water the ferns on Fridays", hq.acceptingBuilding],
      ]),
    ],
  },
  {
    id: "glade",
    project: "Glade",
    mates: [
      lineMate("glade-ivy", "Ivy", "The plant pages load their pictures lazily.", [
        [1, "Load plant pictures lazily", hq.ready],
      ]),
      lineMate("glade-moss", "Moss", "I have read the watering schedule.", []),
    ],
  },
];
