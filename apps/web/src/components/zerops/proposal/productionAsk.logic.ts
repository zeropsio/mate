/**
 * The release offer reads HQ's offer, the flow's releases, HQ's steps of the release in production
 * and HQ's decision record: one card from the ask to live.
 */
import {
  releaseEndedWords,
  releaseLiveAt,
  type ReleaseEndedEvent,
  type ReleaseStandingWord,
} from "@t3tools/client-runtime/zerops";
import { PROCESS_STEP_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import type {
  ProcessPerson,
  ReleaseProcess,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import {
  RELEASE_STEPS_AHEAD,
  type RolloutStep,
} from "@t3tools/client-runtime/zerops/work/releaseSteps";

import { notNowWords } from "../../ask/ask.logic";
import { countWords } from "@t3tools/shared/listWords";
import type { ProposalDecision } from "~/zerops/proposalRecord";

/** "Release v0.1.6 to production". */
export function releaseOfferTitle(suggestion: string): string {
  return `Release ${suggestion} to production`;
}

/** The card's head, as its sheet's title: "Release v0.1.6". */
export function releaseOfferCardTitle(suggestion: string): string {
  return `Release ${suggestion}`;
}

/** The card's own words: who asked, and the press that counts what it carries. */
export const RELEASE_OFFER_WORDS = {
  asked: (mate: string) => `${mate} asked`,
  /** How many changes it carries, as the press that opens them: "3 changes". */
  carries: (changes: number) => countWords(changes, "change"),
  carriesTip: "Opens the release: what it carries and its steps.",
  /** After the release production still runs, where one failed: "v0.1.3 still runs". */
  stillRuns: "still runs",
  reviewTip: "Opens the release; nothing goes out yet.",
} as const;

/**
 * What the card reads of HQ's word on the next release: whether it is open, and whether it is this
 * person's. One that Production's deploy key alone holds stays theirs, and says what it waits for.
 */
export function releaseAskSays(
  release: {
    readonly offered: boolean;
    readonly mayRelease: boolean;
    readonly says: string | null;
    readonly keyless?: true | undefined;
  },
  open: boolean,
): Pick<ReleaseOfferLive, "permission"> & { readonly gate: NonNullable<ReleaseOfferLive["gate"]> } {
  return release.keyless === true
    ? {
        gate: { allowed: false, ...(release.says === null ? {} : { reason: release.says }) },
        permission: { allowed: release.mayRelease },
      }
    : { gate: { allowed: open }, permission: { allowed: release.offered } };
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
  /** The release on its way to production now: as the application's flow reads it. */
  readonly inFlight: string | undefined;
  /** How many changes wait for production, where HQ counted them. */
  readonly waiting: number | undefined;
  /** Production is a Git repository: a merger releases it, not someone with access to production. */
  readonly git: boolean;
}

/**
 * Where the card stands, by an ask's state names (`AskStateKind`). Waiting, someone else's, on its way,
 * failed and live are drawn as the release's own step (`releaseOfferProcess`); `done` carries
 * words only where production no longer runs it (it went live earlier, it was a roll back), and
 * Not now and replaced say what became of the ask.
 */
export type ReleaseOfferState =
  | { readonly kind: "reading" }
  | { readonly kind: "waiting" }
  | { readonly kind: "othersToAnswer" }
  | { readonly kind: "working" }
  | {
      readonly kind: "failed";
      /** Why, in a clause, where the flow knows it. */
      readonly cause: string | undefined;
      /** The release production still runs, where an earlier one does. */
      readonly stillRuns: string | undefined;
    }
  | {
      readonly kind: "done";
      readonly words?: string | undefined;
      /** When it went live, only where the flow knows it (`releaseLiveAt`). */
      readonly endedAt?: string | undefined;
    }
  | { readonly kind: "notNow"; readonly words: string }
  | { readonly kind: "replaced"; readonly words: string };

export interface ReleaseOfferView {
  readonly state: ReleaseOfferState;
  /** The release the card names: the live offer's where it moved on, else the ask's. */
  readonly suggestion: string;
  /** Collapsed to its title and one line: another ask, or nothing, took its place. */
  readonly collapsed: boolean;
  /** Why *Review release* cannot be pressed yet; absent when it can. */
  readonly blocked: string | undefined;
  /** Whether a failed card offers *Review release* again. */
  readonly again: boolean;
}

/**
 * The release card from its sources. Not now, as HQ records it, is its last word. Else a release
 * made after the Mate asked speaks first: live (done), on its way (working), or not live with the
 * cause the flow knows (failed, *Review release* again). Else replaced where a newer ask stands in the
 * conversation or nothing waits any more; someone else's where HQ does not offer the viewer the
 * release; reading, with no press and no line, while HQ has not answered what it needs to know
 * any of these; else waiting, naming the live offer's release where `main` moved on.
 */
export function releaseOfferView(input: {
  readonly params: { readonly head: string; readonly suggestion: string };
  /** When the Mate asked: the card's own moment in the conversation. */
  readonly askedAt: string;
  readonly live: ReleaseOfferLive | undefined;
  /** How the application's releases ended, as the flow says (`releaseEndedEvents`). */
  readonly ended: ReadonlyArray<ReleaseEndedEvent>;
  /** The releases made, newest first: their names and when HQ made them. */
  readonly releases: ReadonlyArray<{
    readonly tag: string;
    readonly taggedAt: string;
    /** HQ's word on the release. */
    readonly standing?: ReleaseStandingWord | undefined;
  }>;
  /** HQ answered the read of the releases (`releases` and `ended` say how it came out). */
  readonly releasesRead: boolean;
  /** A newer release ask stands in the conversation. */
  readonly newerAsk: boolean;
  readonly decision: ProposalDecision | undefined;
  readonly decisionKnown: boolean;
  readonly by: string | null;
  readonly at: string | null;
}): ReleaseOfferView {
  const { params, live, decision } = input;
  const asked = Date.parse(input.askedAt);
  const movedOn = live?.head !== undefined && live.head !== params.head;
  const suggestion = movedOn && live.suggestion.trim() !== "" ? live.suggestion : params.suggestion;
  const view = (
    state: ReleaseOfferState,
    more: Partial<ReleaseOfferView> = {},
  ): ReleaseOfferView => ({
    state,
    suggestion,
    collapsed: false,
    blocked: undefined,
    again: false,
    ...more,
  });
  const mayReview = live?.permission?.allowed !== false;
  // Until HQ answers, the card cannot know it ended: it says nothing rather than wait.
  if (!input.decisionKnown) return view({ kind: "reading" });
  // Said without the releases: the card stops reading them once the person put it off.
  if (decision?.state === "declined")
    return view({ kind: "notNow", words: notNowWords(input.by, input.at) }, { collapsed: true });
  if (!input.releasesRead) return view({ kind: "reading" });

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
          // What production runs now is its own step; one it moved past, or a roll back, is words.
          words:
            outcome.historical === true ||
            outcome.rollbackOf !== undefined ||
            outcome.pushed === true
              ? releaseEndedWords(outcome)
              : undefined,
          endedAt: releaseLiveAt(input.ended, went.tag),
        },
        { suggestion: went.tag },
      );
    if (went.standing === "not_known")
      return view(
        { kind: "done", words: `Released as ${went.tag} · deploy status unknown` },
        { suggestion: went.tag },
      );
    // The newest release with no end yet is on its way where HQ's rollout says so, else not known
    // yet; an earlier one production moved past.
    if (went.tag === input.releases[0]?.tag && live?.inFlight !== went.tag)
      return view({ kind: "reading" });
    return went.tag === input.releases[0]?.tag
      ? view({ kind: "working" }, { suggestion: went.tag })
      : view({ kind: "done", words: `Released as ${went.tag}` }, { suggestion: went.tag });
  }
  if (
    live?.inFlight !== undefined &&
    !input.releases.some((release) => release.tag === live.inFlight)
  )
    return view({ kind: "working" }, { suggestion: live.inFlight });
  const failed = after.at(-1);
  if (failed !== undefined) {
    const outcome = endOf(failed.tag);
    return view(
      { kind: "failed", cause: outcome?.cause, stillRuns: outcome?.stillRuns },
      { again: mayReview && live?.gate?.allowed === true, suggestion: failed.tag },
    );
  }
  if (input.newerAsk)
    return view(
      { kind: "replaced", words: "Other changes merged: see the newer ask" },
      { collapsed: true, suggestion: params.suggestion },
    );
  if (live?.gate !== undefined && live.waiting === 0 && !live.gate.allowed)
    return view(
      { kind: "replaced", words: "Nothing waits for production any more" },
      { collapsed: true, suggestion: params.suggestion },
    );
  // Its first step names whom it waits on, as the release's sheet does (`releaseOfferProcess`).
  if (live?.permission?.allowed === false) return view({ kind: "othersToAnswer" });
  if (live === undefined || live.gate === undefined) return view({ kind: "reading" });
  const blocked = live.gate.allowed
    ? undefined
    : (live.gate.reason ?? "Release is not offered now.");
  return view({ kind: "waiting" }, { blocked });
}

/**
 * The release as the card's one step reads it (`processSteps`, the step under way or waiting):
 * whoever may release, HQ's step of it in production, the step it failed at, or live where
 * production answers. None where the card offers the reader its press, or says words instead.
 * Where HQ names no step of it (not planned yet, a Git production), it stands at what its state
 * alone says: started, not live, or live.
 */
export function releaseOfferProcess(input: {
  readonly state: ReleaseOfferState;
  readonly tag: string;
  /** HQ's steps of the release in production, where production's rollout is its own. */
  readonly steps: ReadonlyArray<RolloutStep> | undefined;
  /** When it was released, and by whom where its record names someone the organization knows. */
  readonly released: { readonly by: ProcessPerson | undefined; readonly at: string } | undefined;
  /** Where production is opened, once it answers (`ReleaseProcess.frontDoor`). */
  readonly frontDoor: ReleaseProcess["frontDoor"];
  /** Production is a Git repository: a merger releases it. */
  readonly git: boolean;
  /** Read in someone else's conversation: nothing there is the reader's to press. */
  readonly watching: boolean;
  /** HQ's cause of the failed job its steps draw (`useReleaseFinding`): it heads the failed step. */
  readonly finding?: string | undefined;
}): ReleaseProcess | undefined {
  const { state, steps } = input;
  const base = {
    process: "release",
    tag: input.tag,
    ...(input.finding === undefined ? {} : { finding: input.finding }),
  } as const;
  const pressed = {
    mayRelease: false,
    released: { by: input.released?.by ?? NOBODY, at: input.released?.at ?? "" },
  } as const;
  switch (state.kind) {
    case "waiting":
    case "othersToAnswer":
      if (state.kind === "waiting" && !input.watching) return undefined;
      return {
        ...base,
        at: "ready",
        mayRelease: false,
        releaser: PROCESS_STEP_WORDS.releaser(input.git),
        steps: RELEASE_STEPS_AHEAD,
      };
    case "working":
      return { ...base, ...pressed, at: "running", steps: steps ?? [] };
    case "failed":
      return {
        ...base,
        ...pressed,
        at: "failed",
        steps: steps?.some((step) => step.state === "failed") === true ? steps : NOT_LIVE,
        cause: state.cause,
      };
    case "done":
      return state.words !== undefined
        ? undefined
        : {
            ...base,
            ...pressed,
            at: "live",
            steps: [{ name: "live", state: "done", at: state.endedAt ?? null }],
            frontDoor: input.frontDoor,
          };
    default:
      return undefined;
  }
}

/**
 * Whoever pressed it, where its record names nobody the organization knows: no name to draw, and
 * never the reader, whose own id may be empty while their session is read.
 */
const NOBODY: ProcessPerson = { id: "nobody", name: "" };
const NOT_LIVE: ReadonlyArray<RolloutStep> = [{ name: "live", state: "failed", at: null }];
