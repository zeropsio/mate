/**
 * The viewer's link to the organization's HQ, the one value every surface reads of it: `live`
 * while HQ's stream and its navigation are; `restarting` since HQ ended the stream as planned
 * (`4410`) and the next did not open; `unreachable` since it was lost any other way, or before it
 * ever answered (`since` null). HQ's refusal is its answer, not an outage: the navigation's
 * `refusal` says it, and the link reads live. HQ being away is a fact about this link, never
 * evidence about a Mate: what HQ said stands until a live HQ says otherwise.
 *
 * Only the menu's header says it, and only past {@link HQ_AWAY_BUDGET_MS}: shorter, nothing on
 * screen changes. A write goes by HQ's stream alone ({@link hqLineOf}), never
 * by the navigation: while the stream is lost it is answered at once ({@link hqAwayAnswer}). A link that has not answered here yet is not
 * away: HQ's HTTP API answers without the stream, so a write pressed before it first answers is
 * sent, and an outage then shows as that send's own fault.
 *
 * @module data/projections/hqLink
 */
import { hqAppsScope } from "../families/hqNavigation.ts";
import { linkKeys } from "../model.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import { liveOrHeld, streamTrouble, type StreamState } from "../streamMachine.ts";

export type HqLink =
  | { readonly kind: "live" }
  | { readonly kind: "restarting"; readonly since: number }
  /** `since` null: lost before it ever answered here. */
  | { readonly kind: "unreachable"; readonly since: number | null };

const LIVE: HqLink = { kind: "live" };

/**
 * Whether HQ's first answer is failing: the link is not live and it or the navigation keeps failing
 * past a first try's grace (`streamTrouble`). The menu's `unreachable` and the navigation's are this
 * one word, so a surface waiting on HQ's first answer stops waiting when the menu says HQ is away.
 */
export function hqFirstAnswerFailing(read: ProjectionReads, orgId: string): boolean {
  const streams = [read.stream(linkKeys.hq(orgId)), read.stream(hqAppsScope(orgId))];
  return (
    hqLinkOf(read, orgId).kind !== "live" &&
    streams.some((stream) => streamTrouble(stream) !== null)
  );
}

/**
 * How long HQ may be away before the menu says so: a restart (an HQ deploy, 34–50 s) gets a
 * deploy's span with room; a link lost any other way is said past a blink, since what stands
 * meanwhile may be old.
 */
export const HQ_AWAY_BUDGET_MS = { restarting: 120_000, unreachable: 5_000 } as const;

export function hqLinkOf(read: ProjectionReads, orgId: string): HqLink {
  const link = read.stream(linkKeys.hq(orgId));
  const navigation = read.stream(hqAppsScope(orgId));
  const streams: ReadonlyArray<StreamState> = [link, navigation];
  if (
    streams.some((stream) => stream.phase === "refused") ||
    (link.phase === "live" && liveOrHeld(navigation))
  )
    return LIVE;
  return awaySince(link, streams);
}

/**
 * HQ's stream alone, which a write goes by: a failed read of the navigation is an answer of an HQ
 * that is there, and holds no write.
 */
export function hqLineOf(read: ProjectionReads, orgId: string): HqLink {
  const link = read.stream(linkKeys.hq(orgId));
  return link.phase === "live" || link.phase === "refused" ? LIVE : awaySince(link, [link]);
}

/** Away since the earliest loss among `streams`. */
function awaySince(link: StreamState, streams: ReadonlyArray<StreamState>): HqLink {
  const lost = streams.flatMap((stream) => (stream.lostAt === undefined ? [] : [stream.lostAt]));
  const since = lost.length === 0 ? null : Math.min(...lost);
  return link.restarting === true && since !== null
    ? { kind: "restarting", since }
    : { kind: "unreachable", since };
}

/** When the menu says HQ is away (wall ms); `null` while it is live or was never read here. */
export function hqAwaySaidAt(link: HqLink): number | null {
  if (link.kind === "live" || link.since === null) return null;
  return link.since + HQ_AWAY_BUDGET_MS[link.kind];
}

/** What an HQ write answers at once while HQ is away; `null` while it is live or not read yet. */
export function hqAwayAnswer(link: HqLink): string | null {
  if (link.kind === "live" || hqAwaySaidAt(link) === null) return null;
  switch (link.kind) {
    case "restarting":
      return "Mate's servers are restarting. Try again shortly.";
    case "unreachable":
      return "Mate's servers aren't reachable. Try again shortly.";
  }
}

/** Why no HQ write can be sent now, as such a write would be answered; `null` while one can. */
export const hqWritesAway: Projection<string, string | null> = {
  name: "hqWritesAway",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => hqAwayAnswer(hqLineOf(read, orgId)),
  equals: Object.is,
};
