/**
 * A Mate as HQ relays it to the menu: its summary (`HqMateSummary`), carried on the
 * organization's navigation as its `mate:<projectId>` key for every Mate the reader may observe
 * that has a stored report. A navigation that carries none for a Mate says HQ relays nothing of
 * it to this reader.
 *
 * @module data/families/hqMate
 */
import type { MateLiveView, MatePresence } from "@t3tools/shared/hqMates";
import { HQ_MATE_SUMMARY_PREFIX, HqMateSummary } from "@t3tools/shared/hqStream";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import type { ScopeKey } from "../model.ts";
import { scopeOf, type FamilySpec } from "./spec.ts";

/** A Mate's summary as its readers read it: its presence, the report sections HQ holds, its attention. */
export interface HqMateValue {
  readonly presence: MatePresence;
  /**
   * The sections of the Mate's report HQ holds, each absent where the Mate sent none; `main` is
   * `null` where the report holds no main conversation, the Mate's own word (`MateOverview.main`).
   */
  readonly overview: Omit<MateLiveView, "presence">;
  readonly attention: HqMateSummary["attention"];
  readonly attentionState: HqMateSummary["attentionState"];
}

declare module "../model.ts" {
  interface FamilyValues {
    readonly hqMate: HqMateValue;
  }
}

const decodeSummary = Schema.decodeUnknownOption(HqMateSummary);

const valueOf = (summary: HqMateSummary): HqMateValue => {
  const { presence, identity, threads, conversations, crew, logins } = summary;
  return {
    presence,
    overview: {
      identity,
      // No main conversation is a fact the menu says ("Nothing asked yet"), never a section unsaid.
      main: summary.main,
      ...(threads === null ? {} : { threads }),
      ...(conversations === null ? {} : { conversations }),
      ...(crew === null ? {} : { crew }),
      ...(logins === null ? {} : { logins }),
    },
    attention: summary.attention,
    attentionState: summary.attentionState,
  };
};

/** The id a Mate's summary key names, `mate:<projectId>`; `null` for another key. */
export const mateSummaryIdOf = (key: string): string | null =>
  key.startsWith(`${HQ_MATE_SUMMARY_PREFIX}:`)
    ? key.slice(HQ_MATE_SUMMARY_PREFIX.length + 1)
    : null;
export const mateSummaryKeyOf = (projectId: string): string =>
  `${HQ_MATE_SUMMARY_PREFIX}:${projectId}`;

export const hqMateFamily: FamilySpec<"hqMate"> = {
  family: "hqMate",
  authority: "hq",
  scope: { source: "hq", suffix: "hq-mates", leaving: "removed", demand: "navigation" },
  hq: {
    scope: "navigation",
    idOf: mateSummaryIdOf,
    keyOf: mateSummaryKeyOf,
    decode: (raw) => Option.getOrNull(Option.map(decodeSummary(raw), valueOf)),
  },
};

/** The Mates' summaries under the organization's HQ link. */
export const hqMatesScope = (orgId: string): ScopeKey => scopeOf(hqMateFamily, orgId);
