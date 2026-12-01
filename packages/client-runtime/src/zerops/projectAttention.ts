/**
 * What a project needs a person for, in the order it needs them.
 *
 * A project's page listed its environments, its open changes, what was merged
 * and not live, and its history — four sections of equal weight, none of which
 * answers the question anybody opens the page with. The reader had to hold all
 * four in their head and work out whether anything was waiting on them. That
 * is the page doing none of the work.
 *
 * So the page leads with the answer, and the answer is derived here. Each item
 * names one thing and where it is dealt with; the page turns each into a way
 * there. Nothing waiting is itself an answer worth saying out loud — a
 * dashboard that goes blank when all is well teaches nobody to trust it.
 *
 * ## The order
 *
 * A Mate that has stopped and is waiting for an answer is first: it is the
 * only item where work is *not happening* until somebody acts, and it is the
 * one this product exists to surface. Then a Mate whose run stopped on an
 * error, halted as the first is and broken as the next is. Then a deploy that
 * failed, which is something broken rather than something pending. Then a change that cannot
 * land. Then work merged and not live, which is the mildest — it is waiting
 * on a decision, not on a fix.
 *
 * Pure: no network, no clock, no platform globals (rule R1).
 *
 * @module projectAttention
 */

import { asksPerson, type ThreadStatusKind } from "@t3tools/shared/threadStatus";

import type { FlowPullRequest } from "./projectFlow.ts";
import { flowStandingLine } from "./mateNextStep.ts";

export type ProjectAttentionKind =
  | "mate-waiting"
  | "mate-failed"
  | "deploy-failed"
  | "change-blocked"
  | "not-live";

/** One thing a project needs somebody for. */
export interface ProjectAttentionItem {
  readonly kind: ProjectAttentionKind;
  /** What is waiting, in one line. */
  readonly text: string;
  /** The verb that deals with it, where the page has one. */
  readonly verb: string | undefined;
  /**
   * What the verb acts on: a Mate's project for a Mate, a change for a change,
   * a stop's project for a deploy. `undefined` where the verb is the project's
   * own (a release).
   */
  readonly target:
    | { readonly kind: "mate"; readonly projectId: string }
    | { readonly kind: "change"; readonly repository: string; readonly number: number }
    | { readonly kind: "stop"; readonly projectId: string }
    | undefined;
}

interface ProjectAttentionInput {
  /** Mates that have stopped and are waiting on an answer. */
  readonly waitingMates: ReadonlyArray<{ readonly projectId: string; readonly name: string }>;
  /**
   * Mates whose last run stopped on an error: their face waits as a
   * question's does, but they ask nothing.
   */
  readonly failedMates?: ReadonlyArray<{ readonly projectId: string; readonly name: string }>;
  /** Stops whose last deploy failed. */
  readonly failedStops: ReadonlyArray<{ readonly projectId: string; readonly name: string }>;
  readonly pullRequests: ReadonlyArray<FlowPullRequest>;
  /** How many commits are merged and not in front of people yet. */
  readonly notLive: number;
  readonly changeCount?: number | undefined;
  /** Whether that is only how many at least: HQ stopped counting (`movedCount`). */
  readonly notLiveAtLeast: boolean;
  /** Whether *Release* is offered at all; it is not always the account's to press. */
  readonly canRelease: boolean;
  /** What a Mate is called, for a change that names one. */
  readonly mateNames: ReadonlyMap<string, string>;
}

/** Everything waiting, worst first. Empty means nothing is. */
export function projectAttention(
  input: ProjectAttentionInput,
): ReadonlyArray<ProjectAttentionItem> {
  const items: Array<ProjectAttentionItem> = [];

  for (const mate of input.waitingMates) {
    items.push({
      kind: "mate-waiting",
      text: `${mate.name} is waiting on an answer`,
      verb: "Open",
      target: { kind: "mate", projectId: mate.projectId },
    });
  }

  // Stopped as a question stops the Mate, and broken as a failed deploy is:
  // between the two.
  for (const mate of input.failedMates ?? []) {
    items.push({
      kind: "mate-failed",
      text: `${mate.name} stopped on an error`,
      verb: "Open",
      target: { kind: "mate", projectId: mate.projectId },
    });
  }

  for (const stop of input.failedStops) {
    items.push({
      kind: "deploy-failed",
      text: `The last deploy to ${stop.name} failed`,
      verb: "See the build",
      target: { kind: "stop", projectId: stop.projectId },
    });
  }

  for (const pull of input.pullRequests) {
    const mate = input.mateNames.get(pull.mateProjectId);
    const row = flowStandingLine(pull);
    if (row?.tone !== "asks" || row.words === undefined) continue;
    const verb =
      row.phraseKey === "conflict" && row.presses.includes("ask-mate")
        ? mate === undefined
          ? "Ask the Mate"
          : `Ask ${mate}`
        : row.phraseKey === "blocked-not-your-mate"
          ? row.button
          : undefined;
    if (verb === undefined) continue;
    items.push({
      kind: "change-blocked",
      text: `#${String(pull.number)} ${row.words}`,
      verb,
      target: { kind: "change", repository: pull.repository, number: pull.number },
    });
  }

  if (input.notLive > 0 && input.canRelease) {
    items.push({
      kind: "not-live",
      text: changesNotLive(input.notLive, input.notLiveAtLeast, input.changeCount),
      verb: "Release",
      target: undefined,
    });
  }

  return items;
}

/**
 * How many changes are merged and not live — the one way it is said, on the stop's verdict, the
 * projects page, the project page and the left menu's next step — with `+` where it is only how
 * many at least, as the release's summary says it.
 */
export function changesNotLive(count: number, atLeast: boolean, changeCount?: number): string {
  return `${changesCountWords(count, atLeast, changeCount)} waiting for production`;
}

/** How many changes: `1 change`, `12 changes`, `10000+ changes` where HQ stopped counting. */
export function changesCountWords(count: number, atLeast: boolean, changeCount?: number): string {
  if (changeCount !== undefined) {
    const changes = `${changeCount} ${changeCount === 1 ? "change" : "changes"}`;
    const commits = `${count}${atLeast ? "+" : ""} ${count === 1 && !atLeast ? "commit" : "commits"}`;
    return `${changes} · ${commits}`;
  }
  return count === 1 && !atLeast ? "1 change" : `${String(count)}${atLeast ? "+" : ""} changes`;
}

/**
 * What production runs on services no comparison could start from (`productionRuns`' `untold`):
 * a version named by hand, or a service the account does not list. Said, never read as nothing
 * waiting.
 */
export function cannotTellWhatRuns(services: ReadonlyArray<string>): string {
  return `Can't tell what ${serviceNames(services)} ${services.length === 1 ? "runs" : "run"}`;
}

/** `app`, `app and api`, `app, api and web`. */
export function serviceNames(services: ReadonlyArray<string>): string {
  return services.length < 2
    ? services.join("")
    : `${services.slice(0, -1).join(", ")} and ${services.at(-1) ?? ""}`;
}

/**
 * The line a project wears when nothing is waiting.
 *
 * Said rather than left blank: a panel that disappears when all is well is a
 * panel nobody learns to trust, because its absence and its failure to render
 * look identical.
 */
export const PROJECT_ALL_CLEAR = "Nothing needs you here.";

/** A project's Mate as HQ says whose it is: the person looking's own, or somebody's at all. */
export interface MateWhose {
  /** HQ names the person looking as its person. */
  readonly mine?: boolean | undefined;
  /** HQ names an owner of it; an automated Mate has none. */
  readonly owned?: boolean | undefined;
}

/** Whether a project is the person's: they own a Mate in it. The overview's *Mine* is this. */
export function viewerOwnsMate(mates: ReadonlyArray<MateWhose>): boolean {
  return mates.some((mate) => mate.mine === true);
}

/**
 * Whether something a person is allowed to do in a project — release it — waits on them: being
 * permitted is not being asked. It does where the project is theirs (they own a Mate in it), where
 * the project limits who merges and releases and names them, or where nobody else can: its limit
 * names nobody, or no person owns a Mate in it, and they are the organization's Owner or Admin.
 * Anywhere else it is somebody else's move, and the person only sees that it is ready.
 */
export function releaseWaitsOnViewer(input: {
  /** The project's Mates, each as HQ says whose it is. */
  readonly mates: ReadonlyArray<MateWhose>;
  /** The people its limit on who merges and releases names; absent where it limits nothing. */
  readonly mergers: ReadonlyArray<string> | null | undefined;
  /** The person looking, by their Zerops user id. */
  readonly userId: string | undefined;
  /** They are the organization's Owner or Admin. */
  readonly manages: boolean;
}): boolean {
  const { mates, mergers, userId } = input;
  if (viewerOwnsMate(mates)) return true;
  if (mergers != null && userId !== undefined && mergers.includes(userId)) return true;
  const nobodyElse =
    (mergers != null && mergers.length === 0) || !mates.some((mate) => mate.owned === true);
  return input.manages && nobodyElse;
}

/**
 * Whom a Mate that asks waits on when that is not the person looking: its owner's name where HQ
 * says the Mate waits on somebody else (`waitsOnViewer === false`), it has an owner who is not the
 * person looking, and it asks its person. Undefined anywhere else, the activity unread included.
 */
export function mateWaitsOnOwner(input: {
  readonly waitsOnViewer: boolean | undefined;
  readonly owner: { readonly isViewer: boolean; readonly called: string } | undefined;
  readonly kind: ThreadStatusKind | undefined;
}): string | undefined {
  const { waitsOnViewer, owner, kind } = input;
  return waitsOnViewer === false &&
    owner !== undefined &&
    !owner.isViewer &&
    kind !== undefined &&
    asksPerson(kind)
    ? owner.called
    : undefined;
}
