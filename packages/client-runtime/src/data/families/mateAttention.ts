/**
 * A Mate's attention (`MateAttention`): one value per Mate, by its project, as HQ relays it in the
 * Mate's summary on the organization's navigation (`mate:<projectId>`, `hq-stream`). HQ's relay is
 * its one writer; the open Mate's socket says nothing of it. While a Mate has said none, its family
 * holds nothing for it.
 *
 * @module data/families/mateAttention
 */
import type { MateAttention } from "@t3tools/contracts";
import { HqMateSummary } from "@t3tools/shared/hqStream";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { mateSummaryIdOf, mateSummaryKeyOf } from "./hqMate.ts";
import type { FamilySpec } from "./spec.ts";

declare module "../model.ts" {
  interface FamilyValues {
    readonly mateAttention: MateAttention;
  }
}

const decodeSummary = Schema.decodeUnknownOption(HqMateSummary);

export const mateAttentionFamily: FamilySpec<"mateAttention"> = {
  family: "mateAttention",
  authority: "mate",
  scope: { source: "hq", suffix: "mate-attention", leaving: "removed", demand: "navigation" },
  hq: {
    scope: "navigation",
    idOf: mateSummaryIdOf,
    keyOf: mateSummaryKeyOf,
    decode: (raw) => Option.getOrNull(decodeSummary(raw))?.attention ?? null,
  },
};
