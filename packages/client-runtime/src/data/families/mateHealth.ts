/**
 * A Mate's health (`MateHealth`): one value per Mate, by its project, as HQ relays it for every
 * Mate HQ places (its `attention` scope, `hq-stream`, as its own value or inside the Mate's
 * record), with whether HQ hears it from the Mate now. HQ's relay is its one writer, ordered by
 * HQ's revision of that scope; the open Mate's socket says nothing of it. A Mate from before the
 * health value relays none; its family holds nothing for it.
 *
 * @module data/families/mateHealth
 */
import type { MateHealth } from "@t3tools/contracts";
import { HQ_ATTENTION_HEALTH_KEY, HqAttentionHealthValue } from "@t3tools/shared/hqStream";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import type { ScopeKey } from "../model.ts";
import { scopeOf, type FamilySpec } from "./spec.ts";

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
  scope: { source: "hq", suffix: "mate-health", leaving: "removed", demand: "detail" },
  // HQ's relay rides the attention scope `hqMate` demands for each Mate it places.
  hq: {
    scope: "attention",
    // Its own value where HQ takes it apart, else inside the Mate's record (an HQ from before).
    idOf: (key, { ownerId }) => (key === HQ_ATTENTION_HEALTH_KEY ? ownerId : key),
    keyOf: (id) => id,
    decode: (raw) => {
      const relayed = Option.getOrNull(decodeRelayed(raw));
      if (relayed?.health == null) return null;
      return { health: relayed.health, live: relayed.healthState === "live" };
    },
  },
};

// Both shapes carry the two fields; the record's others are passed by.
const decodeRelayed = Schema.decodeUnknownOption(HqAttentionHealthValue);

/** The health HQ relays of one Mate, under the organization's HQ link. */
export const hqMateHealthScope = (orgId: string, projectId: string): ScopeKey =>
  scopeOf(mateHealthFamily, orgId, projectId);
