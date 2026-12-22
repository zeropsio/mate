/**
 * A Mate as HQ relays it to the menu: its summary (`HqMateSummary`), carried on the
 * organization's navigation in its `mate:<projectId>` for a reader who may observe the Mate, once
 * it has a stored report. A `mate:` value without it (`hqMateSummarySaid`), or none for a Mate,
 * says HQ relays nothing of it to this reader.
 *
 * @module data/families/hqMate
 */
import type { MateAttention } from "@t3tools/contracts";
import type { MateLiveView, MatePresence } from "@t3tools/shared/hqMates";
import {
  HQ_MATE_SUMMARY_PREFIX,
  hqMateSummarySaid,
  readHqMateSummary,
  type HqMateSummary,
  type HqMateSummarySection,
} from "@t3tools/shared/hqStream";

import type { ScopeKey } from "../model.ts";
import { scopeOf, type FamilySpec } from "./spec.ts";

/** A Mate's summary as its readers read it: its presence, the report sections HQ holds, its attention. */
interface HqMateValue {
  readonly presence: MatePresence;
  /**
   * The sections of the Mate's report HQ holds, each absent where the Mate sent none; `main` is
   * `null` where the report holds no main conversation, the Mate's own word (`MateOverview.main`).
   */
  readonly overview: Omit<MateLiveView, "presence">;
  readonly attention: MateAttention | null;
  readonly attentionState: HqMateSummary["attentionState"];
  /**
   * The sections of HQ's last summary this build could not read: each keeps the value read
   * before it, and is absent where none was read — unknown, never the Mate's none.
   */
  readonly unread: ReadonlyArray<HqMateSummarySection>;
}

declare module "../model.ts" {
  interface FamilyValues {
    readonly hqMate: HqMateValue;
  }
}

const OVERVIEW_SECTIONS = [
  "identity",
  "main",
  "threads",
  "conversations",
  "crew",
  "logins",
  "asks",
] as const;

const valueOf = (summary: HqMateSummary): HqMateValue => {
  const { sections, unread } = summary;
  const overview: Record<string, unknown> = {};
  for (const section of OVERVIEW_SECTIONS) {
    const value = sections[section];
    // No main conversation is a fact the menu says ("Nothing asked yet"), never a section unsaid.
    if (value !== undefined && (value !== null || section === "main")) overview[section] = value;
  }
  return {
    presence: summary.presence,
    overview: overview as HqMateValue["overview"],
    attention: sections.attention ?? null,
    attentionState: summary.attentionState,
    unread,
  };
};

/** The id a Mate's summary key names, `mate:<projectId>`; `null` for another key. */
export const mateSummaryIdOf = (key: string): string | null =>
  key.startsWith(`${HQ_MATE_SUMMARY_PREFIX}:`)
    ? key.slice(HQ_MATE_SUMMARY_PREFIX.length + 1)
    : null;
export const mateSummaryKeyOf = (projectId: string): string =>
  `${HQ_MATE_SUMMARY_PREFIX}:${projectId}`;

/** Each section HQ's summary sent unreadable keeps the one read before it, where one was. */
const keepUnread = (held: HqMateValue | undefined, row: HqMateValue): HqMateValue => {
  if (held === undefined || row.unread.length === 0) return row;
  const overview: Record<string, unknown> = { ...row.overview };
  for (const section of OVERVIEW_SECTIONS)
    if (row.unread.includes(section) && held.overview[section] !== undefined)
      overview[section] = held.overview[section];
  return {
    ...row,
    overview: overview as HqMateValue["overview"],
    attention: row.unread.includes("attention") ? held.attention : row.attention,
  };
};

export const hqMateFamily: FamilySpec<"hqMate"> = {
  family: "hqMate",
  authority: "hq",
  scope: { source: "hq", suffix: "hq-mates", leaving: "removed", demand: "navigation" },
  keepUnsaid: keepUnread,
  hq: {
    scope: "navigation",
    idOf: mateSummaryIdOf,
    keyOf: mateSummaryKeyOf,
    absent: (raw) => !hqMateSummarySaid(raw),
    decode: (raw) => {
      const summary = readHqMateSummary(raw);
      return summary === null ? null : valueOf(summary);
    },
    unread: (value) => value?.unread ?? [],
  },
};

/** The Mates' summaries under the organization's HQ link. */
export const hqMatesScope = (orgId: string): ScopeKey => scopeOf(hqMateFamily, orgId);
