/**
 * A Mate's health (`MateHealth`): one value per Mate, by its project, as HQ relays it in the
 * Mate's summary on the organization's navigation (`mate:<projectId>`, `hq-stream`), with whether
 * HQ hears it from the Mate now. HQ's relay is its one writer; the open Mate's socket says nothing
 * of it. A Mate that relays no health holds nothing in this family.
 *
 * @module data/families/mateHealth
 */
import type { MateHealth } from "@t3tools/contracts";
import { hqMateSummarySaid, readHqMateSummary } from "@t3tools/shared/hqStream";

import { mateSummaryIdOf, mateSummaryKeyOf } from "./hqMate.ts";
import type { FamilySpec } from "./spec.ts";

interface MateHealthValue {
  readonly health: MateHealth;
  /** HQ relays it from the Mate's run now running, not what it stored of a Mate it does not hear. */
  readonly live: boolean;
}

declare module "../model.ts" {
  interface FamilyValues {
    readonly mateHealth: MateHealthValue;
  }
}

export const mateHealthFamily: FamilySpec<"mateHealth"> = {
  family: "mateHealth",
  authority: "mate",
  scope: { source: "hq", suffix: "mate-health", leaving: "removed", demand: "navigation" },
  hq: {
    scope: "navigation",
    idOf: mateSummaryIdOf,
    keyOf: mateSummaryKeyOf,
    absent: (raw) => !hqMateSummarySaid(raw),
    decode: (raw) => {
      const summary = readHqMateSummary(raw);
      const health = summary?.sections.health;
      if (summary === null || health == null) return null;
      return { health, live: summary.healthState === "live" };
    },
  },
};
