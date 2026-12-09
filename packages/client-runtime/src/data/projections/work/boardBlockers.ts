/**
 * The Board's project blockers (docs/architecture/project-board.md §3.8): what stops the project's
 * work as a whole, one band under the team line, the worst first. Each blocker is a named state with
 * the facts it carries; its words and press come from that name alone (`boardBlockerView`).
 */
import type { HqChangeNext } from "@t3tools/shared/hqChanges";
import type { HqSourceHealth } from "@t3tools/shared/hqIntake";

import { changeReconnect } from "../../../zerops/standingTable.ts";
import { WORK_ASK_PRESSES } from "../../../zerops/work/workStep.ts";

/** One project blocker, by its named state. */
export type BoardBlocker =
  /** The organization is out of credit: Zerops stops its Mates. */
  | { readonly s: "credit" }
  /** The application's Discord source no longer reaches its people (HQ's source health, G8). */
  | {
      readonly s: "sourceDown";
      readonly channel: string;
      readonly cause: HqSourceHealth["cause"];
      readonly since: string;
    }
  /** GitHub is disconnected from a repository: its changes cannot merge. `asks`: HQ asks the reader. */
  | { readonly s: "github"; readonly repo: string; readonly asks: boolean }
  /** The reader's own Mate holds work and is signed out. */
  | { readonly s: "mateSignin"; readonly projectId: string; readonly mate: string };

/** What of an open change the blockers read: HQ's next move on it and whether it asks the reader. */
export interface BlockerChange {
  readonly repository: string;
  readonly next?: HqChangeNext | null | undefined;
  readonly asks?: boolean | undefined;
}

/** One of the reader's Mates of the application, whether it holds work and is signed out. */
export interface BlockerMate {
  readonly projectId: string;
  readonly name: string;
  readonly holdsWork: boolean;
  readonly signedOut: boolean;
}

export interface BlockerFacts {
  /** The organization's billing says out (`organizationBilling` tone `out`). */
  readonly creditOut: boolean;
  /** The application's Discord channel and its health; `null` where it takes no tasks from one. */
  readonly discord: {
    readonly channel: string;
    readonly health: HqSourceHealth | null | undefined;
  } | null;
  /** The application's open changes. */
  readonly changes: ReadonlyArray<BlockerChange>;
  /** The reader's own Mates of the application. */
  readonly mates: ReadonlyArray<BlockerMate>;
}

/**
 * The project's blockers, the worst first: out of credit stops every Mate; a source down stops tasks
 * coming in; GitHub disconnected stops merging, once per repository, the reader's to press where HQ
 * asks them in any of its changes; the reader's Mate signed out stops the work it holds.
 */
export function boardBlockersOf(facts: BlockerFacts): ReadonlyArray<BoardBlocker> {
  const blockers: BoardBlocker[] = [];
  if (facts.creditOut) blockers.push({ s: "credit" });
  const health = facts.discord?.health;
  if (facts.discord !== null && health?.state === "down")
    blockers.push({
      s: "sourceDown",
      channel: facts.discord.channel,
      cause: health.cause,
      since: health.since,
    });
  const repos = new Map<string, boolean>();
  for (const change of facts.changes) {
    const reconnect = changeReconnect(change);
    if (reconnect === undefined) continue;
    repos.set(
      change.repository,
      repos.get(change.repository) === true || reconnect === "reconnect",
    );
  }
  for (const [repo, asks] of repos) blockers.push({ s: "github", repo, asks });
  for (const mate of facts.mates)
    if (mate.holdsWork && mate.signedOut)
      blockers.push({ s: "mateSignin", projectId: mate.projectId, mate: mate.name });
  return blockers;
}

/** What a blocker's press does, which the page acts on. */
export type BlockerAct = "billing" | "sources" | "github" | "signin";

/** A blocker as the reader reads it: what stops, why, and the press that frees it, theirs only. */
export interface BoardBlockerView {
  /** Its key among the band's lines. */
  readonly key: string;
  /** What its press acts on: the repository to reconnect, the Mate to sign in. */
  readonly target: { readonly repo?: string; readonly projectId?: string };
  readonly head: string;
  readonly detail: string | null;
  readonly press: { readonly act: BlockerAct; readonly label: string } | null;
}

/** What the reader may do about the organization: its billing, its task sources (HQ's verdicts). */
export interface BlockerOffers {
  readonly billing: boolean;
  readonly sources: boolean;
}

const sinceDay = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });

/** What went wrong with a Discord source, said as of the day it went down, and its one repair. */
const SOURCE_DOWN: Readonly<
  Record<
    NonNullable<HqSourceHealth["cause"]> | "none",
    { readonly why: string; readonly press: string | null }
  >
> = {
  "bot-removed": { why: "The bot was removed", press: "Add the bot again…" },
  "token-revoked": { why: "Its bot token was revoked", press: "Connect Discord again…" },
  "channel-gone": { why: "The channel is gone", press: "Pick another channel…" },
  "access-lost": { why: "Mate lost access to the channel", press: "Connect Discord again…" },
  unreachable: { why: "Discord did not answer", press: null },
  none: { why: "It stopped delivering", press: null },
};

/** Who frees a blocker the reader may not: the organization's Owners and Admins. */
const ASK_OWNER = "Ask an Owner or Admin";

/** A blocker's words and press for a reader with `offers` (§3.8). */
export function boardBlockerView(blocker: BoardBlocker, offers: BlockerOffers): BoardBlockerView {
  switch (blocker.s) {
    case "credit":
      return {
        key: "credit",
        target: {},
        head: "Out of credit",
        detail: offers.billing
          ? "Mates stop until the organization has credit again"
          : `Mates stop until the organization has credit again · ${ASK_OWNER} to add it`,
        press: offers.billing ? { act: "billing", label: "Add credit" } : null,
      };
    case "sourceDown": {
      const down = SOURCE_DOWN[blocker.cause ?? "none"];
      const since = Date.parse(blocker.since);
      const why = Number.isNaN(since) ? down.why : `${down.why} ${sinceDay.format(since)}`;
      return {
        key: "sourceDown",
        target: {},
        head: `#${blocker.channel} on Discord is down`,
        detail: down.press !== null && !offers.sources ? `${why} · ${ASK_OWNER}` : why,
        press: down.press !== null && offers.sources ? { act: "sources", label: down.press } : null,
      };
    }
    case "github":
      return {
        key: `github:${blocker.repo}`,
        target: { repo: blocker.repo },
        head: "GitHub is disconnected",
        detail: blocker.asks
          ? `Changes in ${blocker.repo} cannot merge`
          : `Changes in ${blocker.repo} cannot merge · ${ASK_OWNER} to reconnect it`,
        press: blocker.asks ? { act: "github", label: WORK_ASK_PRESSES.reconnect.label() } : null,
      };
    case "mateSignin":
      return {
        key: `signin:${blocker.projectId}`,
        target: { projectId: blocker.projectId },
        head: `${blocker.mate} is signed out`,
        detail: "Its work waits until you sign it in",
        press: { act: "signin", label: `Sign ${blocker.mate} in` },
      };
  }
}
