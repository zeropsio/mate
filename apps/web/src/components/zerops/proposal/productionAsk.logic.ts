/**
 * The release offer reads HQ's release plan, the flow's releases and HQ's decision record.
 * The release review also reads the planned service descriptions here.
 */
import { productionStanding } from "@t3tools/client-runtime/zerops/work/placeLine";
import { releaseEndedWords, type ReleaseEndedEvent } from "@t3tools/client-runtime/zerops";
import { serviceTypeWords } from "@t3tools/client-runtime/zerops";

import { type AskState, namesWords, notNowWords } from "../../ask/ask.logic";
import type { ProposalDecision } from "~/zerops/proposalRecord";

/**
 * What a service HQ's plan creates is, as a person reads it, from the settings the plan holds:
 * "Database · PostgreSQL 18, highly available". `null` where the plan names no type.
 */
export function plannedServiceWords(settings: Readonly<Record<string, unknown>>): string | null {
  const type = typeof settings.type === "string" ? settings.type.trim() : "";
  if (type === "") return null;
  const shape = plannedShapeWords(type, settings);
  const words = serviceTypeWords(type);
  return shape === undefined ? words : `${words}, ${shape}`;
}

/**
 * How a planned service runs, where its settings say: highly available (a `:ha` type or the legacy
 * `mode: HA`), one copy (a `:single` type, `NON_HA`, or one container at most), or the copies a
 * runtime starts on. Nothing where its settings leave it to Zerops.
 */
function plannedShapeWords(
  type: string,
  settings: Readonly<Record<string, unknown>>,
): string | undefined {
  if (settings.mode === "HA" || /:ha(?:@|$)/u.test(type)) return "highly available";
  if (settings.mode === "NON_HA" || /:single(?:@|$)/u.test(type)) return "one copy";
  const least = typeof settings.minContainers === "number" ? settings.minContainers : undefined;
  const most = typeof settings.maxContainers === "number" ? settings.maxContainers : undefined;
  if (most === 1) return "one copy";
  if (least === undefined || least < 2) return undefined;
  return most === least ? `${least} copies` : `at least ${least} copies`;
}

/** "Release v0.1.6 to production". */
export function releaseOfferTitle(suggestion: string): string {
  return `Release ${suggestion} to production`;
}

/** On the card, under its Production chip, the place is already said: "Release v0.1.6". */
export function releaseOfferCardTitle(suggestion: string): string {
  return `Release ${suggestion}`;
}

/**
 * The card's one quiet line over its changes: how many go out and since which release, and what
 * the release creates first. "2 changes since v0.1.5 · creates cache first". `null` where the
 * card knows none of it yet.
 */
export function releaseOfferSummary(input: {
  readonly changes: number;
  readonly live: string | undefined;
  readonly creates: ReadonlyArray<string>;
}): string | null {
  const count =
    input.changes === 0
      ? undefined
      : `${input.changes} ${input.changes === 1 ? "change" : "changes"}`;
  const parts = [
    count === undefined
      ? input.live === undefined
        ? undefined
        : productionStanding({ chip: { state: "ok", version: input.live } }).text
      : input.live === undefined
        ? count
        : `${count} since ${input.live}`,
    input.creates.length === 0 ? undefined : `creates ${namesWords(input.creates)} first`,
  ].filter((part) => part !== undefined);
  return parts.length === 0 ? null : parts.join(" · ");
}

/** The live release offer as the card reads it from the application's flow. */
export interface ReleaseOfferLive {
  /** The recipe's `main` HQ's offer was read at; `undefined` while it is not read. */
  readonly head: string | undefined;
  /** The release name HQ suggests now; empty while HQ has not offered. */
  readonly suggestion: string;
  /** Whether Release is offered now, and why not where it is not. */
  readonly gate: { readonly allowed: boolean; readonly reason?: string } | undefined;
  /** HQ's offer of the release to the viewer; `undefined` while HQ has not said. */
  readonly permission: { readonly allowed: boolean; readonly reason?: string } | undefined;
  /** The release on its way to production now. */
  readonly inFlight: string | undefined;
  /** How many changes wait for production, where HQ counted them. */
  readonly waiting: number | undefined;
}

export interface ReleaseOfferView {
  readonly state: AskState;
  /** The release the card names: the live offer's where it moved on, else the ask's. */
  readonly suggestion: string;
  /** Collapsed to its title and one line: another ask, or nothing, took its place. */
  readonly collapsed: boolean;
  /** `main` moved since the Mate asked and no newer ask covers it: what the card now covers. */
  readonly moved: string | undefined;
  /** Why *Review release* cannot be pressed yet; absent when it can. */
  readonly blocked: string | undefined;
  /** Whether a failed card offers *Review release* again. */
  readonly again: boolean;
}

/** "v0.1.6 is live on shop.example.com", without the scheme; "v0.1.6 is live" where unread. */
function liveWords(tag: string, address: string | undefined): string {
  const host = address?.replace(/^https?:\/\//u, "").replace(/\/$/u, "");
  const { text } = productionStanding({ chip: { state: "ok", version: tag } });
  return host === undefined || host === "" ? text : `${text} · ${host}`;
}

/**
 * The release card from its sources. A release made after the Mate asked speaks first: live
 * (done), on its way (working), or not live with the cause the flow knows (failed, *Review
 * release* again). Else Not now as HQ records it; replaced where a newer ask stands in the
 * conversation or nothing waits any more; someone else's where HQ does not offer the viewer the
 * release; else waiting — re-read against the live offer where `main` moved on.
 */
export function releaseOfferView(input: {
  readonly params: { readonly head: string; readonly suggestion: string };
  /** When the Mate asked: the card's own moment in the conversation. */
  readonly askedAt: string;
  readonly live: ReleaseOfferLive | undefined;
  /** How the application's releases ended, as the flow says (`releaseEndedEvents`). */
  readonly ended: ReadonlyArray<ReleaseEndedEvent>;
  /** The releases made, newest first: their names and when HQ made them. */
  readonly releases: ReadonlyArray<{ readonly tag: string; readonly taggedAt: string }>;
  /** A newer release ask stands in the conversation. */
  readonly newerAsk: boolean;
  readonly decision: ProposalDecision | undefined;
  readonly decisionKnown: boolean;
  /** Where production answers, once known. */
  readonly address: string | undefined;
  readonly by: string | null;
  readonly at: string | null;
}): ReleaseOfferView {
  const { params, live, decision } = input;
  const asked = Date.parse(input.askedAt);
  const movedOn = live?.head !== undefined && live.head !== params.head;
  const suggestion = movedOn && live.suggestion.trim() !== "" ? live.suggestion : params.suggestion;
  const view = (state: AskState, more: Partial<ReleaseOfferView> = {}): ReleaseOfferView => ({
    state,
    suggestion,
    collapsed: false,
    moved: undefined,
    blocked: undefined,
    again: false,
    ...more,
  });
  const mayReview = live?.permission?.allowed !== false;

  // What was released after the ask says how it came out: the first release that did not fail,
  // else the newest that did.
  const after = input.releases
    .filter((release) => Date.parse(release.taggedAt) > asked)
    .toReversed();
  const endOf = (tag: string) => input.ended.find((event) => event.tag === tag);
  const went = after.find((release) => endOf(release.tag)?.outcome !== "failed");
  if (went !== undefined) {
    const outcome = endOf(went.tag);
    if (outcome?.outcome === "live")
      return view(
        {
          kind: "done",
          words:
            outcome.historical === true || outcome.rollbackOf !== undefined
              ? releaseEndedWords(outcome)
              : liveWords(went.tag, input.address),
          told: null,
        },
        { suggestion: went.tag },
      );
    // The newest release with no end yet is on its way; an earlier one production moved past.
    return went.tag === input.releases[0]?.tag
      ? view(
          {
            kind: "working",
            words: productionStanding({ inFlight: went.tag }).text,
            pressed: null,
          },
          { suggestion: went.tag },
        )
      : view(
          { kind: "done", words: `Released as ${went.tag}`, told: null },
          { suggestion: went.tag },
        );
  }
  if (
    live?.inFlight !== undefined &&
    !input.releases.some((release) => release.tag === live.inFlight)
  )
    return view(
      {
        kind: "working",
        words: productionStanding({ inFlight: live.inFlight }).text,
        pressed: null,
      },
      { suggestion: live.inFlight },
    );
  const failed = after.at(-1);
  if (failed !== undefined) {
    const outcome = endOf(failed.tag);
    return view(
      {
        kind: "failed",
        words:
          outcome === undefined
            ? productionStanding({ tag: failed.tag, chip: { state: "failed" } }).text
            : releaseEndedWords(outcome),
      },
      { again: mayReview && live?.gate?.allowed === true, suggestion: failed.tag },
    );
  }
  if (decision?.state === "declined")
    return view({ kind: "notNow", words: notNowWords(input.by, input.at) }, { collapsed: true });
  if (input.newerAsk)
    return view(
      { kind: "replaced", words: "Main moved on: see the newer ask" },
      { collapsed: true, suggestion: params.suggestion },
    );
  if (live?.gate !== undefined && live.waiting === 0 && !live.gate.allowed)
    return view(
      { kind: "replaced", words: "Nothing waits for production any more" },
      { collapsed: true, suggestion: params.suggestion },
    );
  if (live?.permission?.allowed === false)
    return view({
      kind: "othersToAnswer",
      words: live.permission.reason ?? "Only someone who can release to production can do this.",
    });
  const blocked = !input.decisionKnown
    ? "Reading what was decided…"
    : live === undefined || live.gate === undefined
      ? "Reading what waits for production…"
      : live.gate.allowed
        ? undefined
        : (live.gate.reason ?? "Release is not offered now.");
  return view(
    { kind: "waiting" },
    {
      blocked,
      // The card's own line counts what waits: this one only says the ask is older than it.
      moved: movedOn ? "Main moved on since: this covers what waits now." : undefined,
    },
  );
}
