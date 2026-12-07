/**
 * A Mate's attention (`MateAttention`): one value per Mate, by its project, as HQ relays it for
 * every Mate HQ places (its `attention` scope, `hq-stream`). HQ's relay is its one writer, ordered
 * by HQ's revision of that scope; the open Mate's socket says nothing of it. While a Mate has said
 * none, its family holds nothing for it.
 *
 * @module data/families/mateAttention
 */
import type { MateAttention } from "@t3tools/contracts";
import { HQ_ATTENTION_HEALTH_KEY, HqAttentionScopeValue } from "@t3tools/shared/hqStream";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import type { ScopeKey } from "../model.ts";
import { scopeOf, type FamilySpec } from "./spec.ts";

type MateAttentionValue = MateAttention;

declare module "../model.ts" {
  interface FamilyValues {
    readonly mateAttention: MateAttentionValue;
  }
}

export const mateAttentionFamily: FamilySpec<"mateAttention"> = {
  family: "mateAttention",
  authority: "mate",
  // Kept through a release: HQ says a Mate's attention again only when it changes, so forgetting
  // it left the menu's row without words.
  scope: {
    source: "hq",
    suffix: "mate-attention",
    leaving: "removed",
    demand: "detail",
    released: "kept",
  },
  // HQ's relay rides the attention scope `hqMate` demands for each Mate it places.
  hq: {
    scope: "attention",
    idOf: (key) => (key === HQ_ATTENTION_HEALTH_KEY ? null : key),
    keyOf: (id) => id,
    decode: (raw) => Option.getOrNull(decodeRelayed(raw))?.attention ?? null,
  },
};

const decodeRelayed = Schema.decodeUnknownOption(HqAttentionScopeValue);

/** The attention HQ relays of one Mate, under the organization's HQ link. */
export const hqMateAttentionScope = (orgId: string, projectId: string): ScopeKey =>
  scopeOf(mateAttentionFamily, orgId, projectId);
