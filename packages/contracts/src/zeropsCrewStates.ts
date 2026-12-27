/**
 * Crew mode — the closed vocabularies every crew slice shares.
 *
 * Server (`apps/server/src/zerops/crew/**`), the pure client projection
 * (`packages/client-runtime/src/zerops/crew/**`) and the wire contract
 * (`zeropsCrew.ts`) all read these, so a state added here reaches the store,
 * the machines and the board at once. Unlike the zcp envelope mirror in
 * `zerops.ts`, both ends of these values ship from this repo, so they are
 * closed `Schema.Literals` unions.
 */
import * as Schema from "effect/Schema";

/** `off`: not a Zerops Mate or the switch is off · `none`: no crew applied · `applied`. */
export const CrewStatus = Schema.Literals(["off", "none", "applied"]);
export type CrewStatus = typeof CrewStatus.Type;

/** `writer` changes files and has a lane; `reader` and `lead` are read-only and have none. */
export const CrewMemberKind = Schema.Literals(["writer", "reader", "lead"]);
export type CrewMemberKind = typeof CrewMemberKind.Type;

/**
 * A task's state (ARCHITECTURE §4 *Assignment*, plus PRD §6.3 `proposed`). A task ends `landed`
 * only with code of its own in the Mate's code; one that closes with nothing to add ends
 * `reviewed` when it reviewed another task, else `answered` (a message, a reader's question).
 */
export const CrewTaskState = Schema.Literals([
  "proposed",
  "queued",
  "working",
  "rework",
  "blocked",
  "merging",
  "checking",
  "review",
  "ready",
  "landing",
  "waiting-on-you",
  "landed",
  "answered",
  "reviewed",
  "parked",
  "discarded",
]);
export type CrewTaskState = typeof CrewTaskState.Type;

/** A task off everyone's plate: it put code in, closed with nothing to add, or was taken off. */
export const CREW_FINISHED_TASK_STATES: ReadonlySet<CrewTaskState> = new Set([
  "landed",
  "answered",
  "reviewed",
  "discarded",
]);

/** A task that closed with nothing of its own to add to the Mate's code. */
export const CREW_NO_CODE_TASK_STATES: ReadonlySet<CrewTaskState> = new Set([
  "answered",
  "reviewed",
]);

/**
 * What a piece is at and who has to act on it, one word for every surface (`CrewTask.standing`):
 *
 * - `proposed`: waits for the person's yes to the plan; `next`: agreed, not begun;
 * - `building`: its crewmate's turn runs; `started`: begun, and nobody works on it now;
 * - `asks`, `asks-lead`, `asks-mate`: it stands on a question the person, the lead or the Mate answers;
 * - `with-lead`: it stopped, and the lead moves it; `broke`: it stopped, and the person moves it;
 * - `checking`: built, its check, its reviewers or its landing runs; `lead-reviews`: the lead reads it;
 * - `review`: built, it waits for the person's Accept;
 * - `in`, `answered`, `reviewed`, `dropped`: over.
 */
export const CREW_PIECE_STANDS = [
  "proposed",
  "next",
  "building",
  "started",
  "asks",
  "asks-lead",
  "asks-mate",
  "with-lead",
  "broke",
  "checking",
  "lead-reviews",
  "review",
  "in",
  "answered",
  "reviewed",
  "dropped",
] as const;
export type CrewPieceStands = (typeof CREW_PIECE_STANDS)[number];

/** Where a task came from (PRD §6.1). */
export const CrewTaskSource = Schema.Literals(["you", "lead", "message"]);
export type CrewTaskSource = typeof CrewTaskSource.Type;

export const CrewRunState = Schema.Literals([
  "running",
  "paused",
  "finishing",
  "finished",
  "stopped",
]);
export type CrewRunState = typeof CrewRunState.Type;

export const CrewStintState = Schema.Literals(["open", "active", "rotate-pending", "retired"]);
export type CrewStintState = typeof CrewStintState.Type;

/**
 * Why a crewmate's conversation opened a new session between turns, on the engine:
 * - `context`: it outgrew its context, was compacted `rotateAfter` times, or its transcript is gone;
 * - `cleared`: *Clear its conversation* or *Start fresh*;
 * - `job`: a saved brief or job applied fresh or at once;
 * - `login`: it runs on another login;
 * - `budget`: a run's spending cap changed (the session resumed). A reason past sessions opened
 *   with; no session opened now can open with it, since a run has no spending cap any more;
 * - `task`: its next task starts clean (unrelated work, someone else's, a second rework);
 * - `chief`: the organisation's Chief mark moved, so the session resumes under the new Chief.
 *
 * Open on both ends: a reason from a newer build decodes as `unknown`.
 */
export const CREW_SESSION_REASONS = [
  "context",
  "cleared",
  "job",
  "login",
  "budget",
  "task",
  "chief",
] as const;

/** The Show-on-dev claim per dev host (ARCHITECTURE §4). */
export const CrewClaimState = Schema.Literals([
  "none",
  "requested",
  "starting",
  "held",
  "releasing",
  "release-failed",
]);
export type CrewClaimState = typeof CrewClaimState.Type;

/**
 * How a brief or job save reaches the crewmates (PRD §5.6). Probe 22 failed on
 * CLI 2.1.283 — a resumed session keeps the append it started with — so
 * `nextTurn` rotates to a fresh stint at the crewmate's next turn, `now`
 * interrupts and rotates at once, `fresh` rotates at once between turns.
 */
export const CrewApplyChoice = Schema.Literals(["nextTurn", "now", "fresh"]);
export type CrewApplyChoice = typeof CrewApplyChoice.Type;

/** A crewmate's own app on its crew port (PRD §5.7). */
export const CrewAppState = Schema.Literals(["running", "stopped", "none"]);
export type CrewAppState = typeof CrewAppState.Type;

/** Run option *Landing* (PRD §4.8): the person lands · the lead lands after its review · land when the check passes. */
export const CrewLandingMode = Schema.Literals(["person", "lead", "check"]);
export type CrewLandingMode = typeof CrewLandingMode.Type;

/** *Needs you* rows (PRD §4.3 item 4, §5.5). */
export const CrewAttentionKind = Schema.Literals([
  "question",
  "landing-wait",
  "ready-to-land",
  "plan",
  "show-on-dev",
  "parked",
  "cant-start",
  "conflict",
  "check-failed",
  "stalled",
  "review-wait",
  "sent-back",
  "dependency-gone",
  /**
   * A queued piece waits for a landing on another builder's pool copy that no branch of the run on
   * holds, which reaches its own copy only through a run in the Draft that holds it.
   */
  "dependency-elsewhere",
  "copy-missing",
  "conversation-copy",
  "interrupted",
  /** A redeploy a restart cut off that could not be read for long: its host may be thawed by hand. */
  "deploy-unreadable",
  /** A run in a Draft that did not start, or did not finish: the Draft or a builder's copy refused. */
  "draft-refused",
  /**
   * A builder's tree that could not follow its run's Draft, or whose landings the Draft did not
   * take: *Try again* hands them there once more.
   */
  "draft-follow-refused",
  /**
   * The Mate's own copy of a run's Draft, its address, that did not take the Draft's newest head,
   * or whose dev server did not restart on it: the address shows older code.
   */
  "draft-copy-behind",
  /**
   * Something the crew sent a conversation that never reached it: *Try again* sends it once more
   * where it can go again (`retry`), *Not now* lets it go.
   */
  "delivery-failed",
  /**
   * A running run nothing can move: nobody works, nothing is under way and nothing is awaited, and
   * its lead, woken for it, left it so. The person tells the lead how to go on, or ends the run.
   */
  "stands-still",
  /**
   * A running run with no piece, nobody at work and nothing else waiting on the person, after its
   * lead was woken to plan it and planned nothing: the lead's last words (`text`). The person tells
   * the lead how to go on, or finishes or stops the run.
   */
  "nothing-planned",
  /**
   * A running run with every piece landed and nothing else waiting on the person, after its lead
   * was woken to finish it and did not (its finish refused, the landed work having moved): the
   * lead's last words (`text`). The person tells the lead how to go on, or finishes or stops it.
   */
  "finish-left",
  /**
   * A login that holds its crewmates, one row for the login (`limit` names it, when it lifts and who
   * waits): its plan refused a turn at its own limit, or reached the run's usage stop. Their work
   * waits, sent to no agent, until the person moves it to another agent or lets the login past the
   * stop, or it goes on by itself once the plan renews.
   */
  "usage-limit",
]);
export type CrewAttentionKind = typeof CrewAttentionKind.Type;

/**
 * A crewmate's fixed handle: mentions, and with its crew's id its seat's branch
 * `crew/<crew>-<handle>` and directory `.crew/<crew>-<handle>` (PRD Δ11).
 */
export const CREW_HANDLE_PATTERN = /^[a-z0-9-]{1,20}$/;
export const CrewHandle = Schema.String.check(Schema.isPattern(CREW_HANDLE_PATTERN));
export type CrewHandle = typeof CrewHandle.Type;

/**
 * A crew's fixed id, one of several crews of a Mate: its engine owner `crew/<id>`, its home
 * `.mate/crew/<id>/` and its crewmates' conversations `crew-<id>-<handle>-<n>`, which it names up to
 * its first dash, so it has none; at most 12 characters, so a seat's supervisor entry
 * (`crew-<crew>-<handle>`) fits zcp's 40. A crew renamed keeps it.
 */
export const CREW_ID_PATTERN = /^[a-z0-9]{1,12}$/;
export const CrewId = Schema.String.check(Schema.isPattern(CREW_ID_PATTERN));
export type CrewId = typeof CrewId.Type;

/** A Mate's first crew's id, and the crew a request naming no crew means. */
export const FIRST_CREW_ID: CrewId = "main";

/**
 * What a crew with its run on, starting or up next is at, from the turns that really run and never
 * from its plan: `works`, a crewmate has a turn running or the crew's own step runs; `waits`,
 * nobody works and the crew knows what for; `still`, nobody works and nothing can move it, which
 * its lead is woken for.
 */
export const CREW_PULSE_KINDS = ["works", "waits", "still"] as const;
/** The crew's own step while no crewmate has a turn: its copies made, a piece's check, a landing. */
export const CREW_PULSE_STEPS = ["starting", "checking", "landing"] as const;
/**
 * What a crew that waits waits for: its Mate's update, something only its Mate gives, its agents'
 * plan, the person who paused it, the Mate's crew at work, or the person (its attention rows say).
 */
export const CREW_PULSE_WAITS = ["update", "mate", "limit", "paused", "crew", "you"] as const;
