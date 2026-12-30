/**
 * What of the Mate's overview, the `summary` up value, goes up a link: decided from what this
 * server run sent and the version of it HQ holds (`acked`, mate-hq `spec/protocol.md`,
 * "Deliveries and link values"). HQ holding the run's last version holds every section as sent:
 * only the sections changed since go, in a frame with a raised version, or no frame at all. HQ
 * holding another version, or none, holds nothing of this run: the whole goes again.
 *
 * @module summaryOutbox
 */
import type { MateOverview, MateOverviewSections } from "@t3tools/shared/mateLink";

/** An overview's sections, each sent whole when it changed. */
const SECTIONS = [
  "identity",
  "main",
  "threads",
  "logins",
  "crew",
  "conversations",
  "mainConversation",
] as const;

/** What this run sent of the summary: its last version and each section's JSON. */
export interface SummaryOutbox {
  version: number;
  readonly sections: Map<string, string>;
}

export const emptySummaryOutbox = (): SummaryOutbox => ({ version: 0, sections: new Map() });

export type SummaryFrame =
  | {
      readonly type: "overview";
      readonly full: true;
      readonly overview: MateOverview;
      readonly version: number;
    }
  | {
      readonly type: "overview";
      readonly full: false;
      readonly sections: MateOverviewSections;
      readonly version: number;
    };

/**
 * The sections of `overview` whose JSON differs from what `sent` holds, which then holds them as
 * sent: none when nothing changed.
 */
function changedSections(
  overview: MateOverview,
  sent: Map<string, string>,
): MateOverviewSections | undefined {
  const changed: { -readonly [K in keyof MateOverview]?: MateOverview[K] } = {};
  let any = false;
  const take = <K extends keyof MateOverview>(key: K) => {
    const encoded = JSON.stringify(overview[key]);
    if (sent.get(key) === encoded) return;
    sent.set(key, encoded);
    changed[key] = overview[key];
    any = true;
  };
  for (const key of SECTIONS) take(key);
  if ("mainConversation" in changed || "conversations" in changed) {
    if (overview.mainConversation !== undefined)
      changed.mainConversation = overview.mainConversation;
    if (overview.conversations !== undefined) changed.conversations = overview.conversations;
  }
  return any ? changed : undefined;
}

/**
 * The frame `overview` goes up in, given the version of this run's summary HQ holds (`held`),
 * recorded in `outbox` as sent; none when HQ already holds all of it.
 */
export function summaryFrameOf(
  overview: MateOverview,
  outbox: SummaryOutbox,
  held: number | undefined,
): SummaryFrame | undefined {
  if (held !== outbox.version) outbox.sections.clear();
  if (outbox.sections.size === 0) {
    changedSections(overview, outbox.sections);
    outbox.version += 1;
    return { type: "overview", full: true, overview, version: outbox.version };
  }
  const sections = changedSections(overview, outbox.sections);
  if (sections === undefined) return undefined;
  outbox.version += 1;
  return { type: "overview", full: false, sections, version: outbox.version };
}
