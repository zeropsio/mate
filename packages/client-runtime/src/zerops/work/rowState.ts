/**
 * A Board row's one named state (docs/architecture/project-board.md §3) and the one rule from that
 * state to what every surface draws of it: its words, ink and pulse. The Board row, the task card,
 * Needs you and the phone read these; no component writes a state's words.
 *
 * A change's state in In progress and In review is named from its one work cell
 * (`changeStandingLine`): HQ's standing of its Draft or accepted change, and whom HQ names for its
 * move (`ChangeWorkPeople`).
 *
 * @module zerops/work/rowState
 */
import type { HqChangeOffer, HqChangeStanding } from "@t3tools/shared/hqChanges";

import type { ChangeStandingLine } from "../mateNextStep.ts";
import { FAILED_WORD, WORK_CARD_WORDS, type WorkState } from "../phaseWords.ts";
import type { StandingReader } from "../standingReader.ts";
import type { ProcessPerson, ProcessWho } from "./processSteps.ts";
import type { TaskAnswered, TaskStatus } from "./taskWork.ts";

/** Whom a state waits on: a person HQ names, the reader among them, or a role by its words. */
export type RowWho = ProcessWho;

/** A row's one named state in In progress and In review. Facts only; no words. */
export type RowState =
  | { readonly s: "working" }
  | { readonly s: "failed"; readonly why: "check" | "main" }
  | { readonly s: "clash" }
  | { readonly s: "accept"; readonly of: RowWho; readonly merges: boolean }
  | { readonly s: "checking"; readonly by: ProcessPerson | null }
  | { readonly s: "merge"; readonly of: RowWho }
  | { readonly s: "merging" }
  | { readonly s: "checkFailed" }
  /** A task's Mate asks a person, the task's putter, a question (HQ `waiting`). */
  | { readonly s: "asks"; readonly of: RowWho }
  /** A task waits on a person's move other than an answer: a need of it to drop, its crew's answer. */
  | { readonly s: "waits"; readonly of: RowWho }
  /** A task in the Backlog that anyone may take: its phase says it. */
  | { readonly s: "queued"; readonly forMate: string | null }
  /** A task that waits for other tasks to end first: their titles, where HQ or the Board names them. */
  | { readonly s: "held"; readonly on: ReadonlyArray<string> }
  /** A taken task whose Mate has made no Draft of it and is not at work on it. */
  | { readonly s: "taken" }
  /** A taken task its Mate answered without a change: it waits on its taker's Mark done. */
  | { readonly s: "replied"; readonly yours: boolean }
  /** A task that ended done, and when. */
  | { readonly s: "done"; readonly at: string | null }
  /** A task stopped or dropped, and why, as its Mate or the person who stopped it said. */
  | { readonly s: "stopped"; readonly why: string | null }
  /**
   * A task whose run failed (HQ `failed`), and why: it outranks the state of the Draft it made,
   * since its Mate no longer works on it.
   */
  | { readonly s: "runFailed"; readonly why: string | null }
  /** GitHub is disconnected: it cannot merge; its phase's heading says so once, the row nothing. */
  | { readonly s: "blocked" }
  /** A merged change in a part Production does not run (HQ's `not-production`): no release takes it. */
  | { readonly s: "notProduction" }
  /** A standing the Board names no state of: its work cell's own word. */
  | { readonly s: "standing"; readonly word: string; readonly failed: boolean };

/**
 * An open change's state, from its work cell: In progress (HQ `making`) by its Draft's standing,
 * In review (`checked`) by its accepted change's. `acceptedBy` is whom HQ's Work verdict names as its
 * accepter; `may` orders HQ's offers, so Accept and merge leads where the reader also merges.
 */
export function changeRowState(
  line: Pick<ChangeStandingLine, "status" | "people">,
  standing: HqChangeStanding | undefined,
  change: {
    readonly may?: ReadonlyArray<HqChangeOffer> | undefined;
    readonly acceptedBy?: string | undefined;
  },
  reader: Pick<StandingReader, "person">,
): RowState {
  const { draft, change: accepted } = standing ?? { draft: null, change: null };
  const by: ProcessPerson | null =
    change.acceptedBy === undefined
      ? null
      : { id: change.acceptedBy, name: reader.person(change.acceptedBy) ?? "someone" };
  const cell = (): RowState => ({
    s: "standing",
    word: line.status.word,
    failed: line.status.kind === "failed",
  });
  if (accepted !== null) {
    switch (accepted.kind) {
      case "mergeable":
        return { s: "merge", of: line.people.merger };
      case "merging":
      case "sending":
        return { s: "merging" };
      case "merge-waits":
        return accepted.reason === "checks" ? { s: "merging" } : cell();
      case "github-wait":
        return accepted.reason === "checks" ? { s: "checking", by } : cell();
      // The blocker band and the phase's heading say a lost connection once.
      case "blocked":
        return { s: "blocked" };
      case "conflict":
        return { s: "clash" };
      case "rebuilding":
        return { s: "working" };
      case "rebuild-failed":
        return { s: "failed", why: "main" };
      case "not-merged":
        return accepted.reason === "check failed"
          ? { s: "checkFailed" }
          : accepted.reason === "conflict"
            ? { s: "clash" }
            : cell();
      default:
        return cell();
    }
  }
  if (draft !== null) {
    switch (draft.kind) {
      case "working":
        return { s: "working" };
      case "accepting":
        return "note" in draft && draft.note === "then merges"
          ? { s: "merging" }
          : { s: "checking", by };
      case "ready":
        return {
          s: "accept",
          of:
            line.people.holder.kind === "mate"
              ? { kind: "person", person: line.people.owner }
              : line.people.holder,
          merges:
            change.may?.find((offer) => offer === "accept" || offer === "accept-merge") ===
            "accept-merge",
        };
      case "failed":
        return { s: "failed", why: "check" };
      default:
        return cell();
    }
  }
  return cell();
}

/** What a Board task's state is named from: HQ's record of the task and what the Board joins to it. */
export interface TaskRowFacts {
  readonly status: TaskStatus;
  /** Its Work's phase (`taskWorkStep`). */
  readonly work: WorkState;
  /** It made a change: that change's row names its state. */
  readonly drafted: boolean;
  /** Its Mate works on it now. */
  readonly atWork: boolean;
  /** Its Mate answered it without a change (`answeredByItsMate`); `null`: it did not. */
  readonly answered: TaskAnswered | null;
  /** The titles of the tasks it still waits for. */
  readonly waitsFor: ReadonlyArray<string>;
  /** The person it waits on: for an answer, or to drop a need that broke; `null`: nobody. */
  readonly waitsOn: RowWho | null;
  readonly endedAt: string | null;
  /** Why it stopped, as HQ's record says. */
  readonly why: string | null;
  /** The Mate its put or a hand named to take it (HQ's `forMate`), by name; `null`: any Mate. */
  readonly forMate: string | null;
}

/**
 * A task row's state where the task names it: before work starts, at work with no Draft yet, and
 * once it ended. `null` where its change's row (`changeRowState`) or its phase's own word says it.
 */
export function taskRowState(task: TaskRowFacts): RowState | null {
  if (task.waitsOn !== null)
    return { s: task.status === "waiting" ? "asks" : "waits", of: task.waitsOn };
  if (task.status === "failed") return { s: "runFailed", why: task.why };
  switch (task.work) {
    case "notStarted":
      if (task.status === "queued") return { s: "queued", forMate: task.forMate };
      return task.waitsFor.length === 0 ? null : { s: "held", on: task.waitsFor };
    case "making":
      if (task.drafted) return null;
      if (task.atWork || task.status === "working" || task.status === "starting")
        return { s: "working" };
      if (task.answered !== null) return { s: "replied", yours: task.answered.yours };
      return task.status === "taken" ? { s: "taken" } : null;
    case "ended":
      return task.status === "done"
        ? { s: "done", at: task.endedAt }
        : { s: "stopped", why: task.why };
    default:
      return null;
  }
}

/** "Nov 28": the day a task ended, as a History row says it. */
const endedDay = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });

/** “A”, “A and B”, “A, B and C”. */
function listed(said: ReadonlyArray<string>): string {
  if (said.length <= 1) return said.join("");
  return `${said.slice(0, -1).join(", ")} and ${said.at(-1) ?? ""}`;
}

/** How a state reads: its words (none where its phase says it), its ink, and whether it breathes. */
export interface RowStateView {
  readonly word: string | null;
  readonly tone: "neutral" | "info" | "warning" | "danger";
  readonly pulse: boolean;
}

/** "you" for the reader, a person's name, or a role's words. */
function whoWords(who: RowWho, readerId: string | undefined): { said: string; you: boolean } {
  switch (who.kind) {
    case "person": {
      const you = readerId !== undefined && who.person.id === readerId;
      return { said: you ? "you" : who.person.name, you };
    }
    case "role":
      return { said: who.words, you: false };
    case "mate":
      return { said: "its Mate", you: false };
  }
}

const quiet = (word: string | null): RowStateView => ({
  word,
  tone: "neutral",
  pulse: false,
});
const running = (word: string): RowStateView => ({ word, tone: "info", pulse: true });
const failure = (word: string): RowStateView => ({
  word,
  tone: "danger",
  pulse: false,
});

function waitsOn(of: RowWho, readerId: string | undefined, rest = ""): RowStateView {
  const { said, you } = whoWords(of, readerId);
  return {
    word: `Waits on ${said}${rest}`,
    tone: you ? "warning" : "neutral",
    pulse: false,
  };
}

/** A state as every surface draws it, for the reader `readerId`. */
export function rowStateView(state: RowState, readerId: string | undefined): RowStateView {
  switch (state.s) {
    case "working":
      return running("Working");
    case "failed":
      return failure(state.why === "check" ? "Check didn't pass" : "No longer builds on main");
    case "clash":
      return failure("Clashes with main");
    case "accept":
      return waitsOn(state.of, readerId);
    case "checking":
      return running(
        state.by === null
          ? "Accepted · checking"
          : `Accepted by ${whoWords({ kind: "person", person: state.by }, readerId).said} · checking`,
      );
    case "merge":
      return waitsOn(state.of, readerId, " to merge");
    case "asks": {
      const { said, you } = whoWords(state.of, readerId);
      return { word: `Asks ${said}`, tone: you ? "warning" : "neutral", pulse: false };
    }
    case "waits":
      return waitsOn(state.of, readerId);
    case "merging":
      return running("Merging after its check");
    case "checkFailed":
      return failure("Check didn't pass");
    case "queued":
      return quiet(state.forMate === null ? null : `For ${state.forMate}`);
    case "held":
      return quiet(`Waits for ${listed(state.on.map((title) => `“${title}”`))}`);
    case "taken":
      return quiet("No Draft yet");
    case "replied":
      return {
        word: WORK_CARD_WORDS.replied,
        tone: state.yours ? "warning" : "neutral",
        pulse: false,
      };
    case "done":
      return quiet(state.at === null ? "Done" : `Done · ${endedDay.format(Date.parse(state.at))}`);
    case "stopped":
      return quiet(state.why === null ? "Stopped" : `Stopped · ${state.why}`);
    case "runFailed":
      return failure(state.why === null ? FAILED_WORD : `${FAILED_WORD} · ${state.why}`);
    case "blocked":
      return quiet(null);
    case "notProduction":
      return quiet("Not in Production");
    case "standing":
      return state.failed ? failure(state.word) : quiet(state.word);
  }
}

/**
 * The named state of a change a task made, as every surface says it: the task's own where its run
 * failed (its Draft's standing no longer moves), else the change's, else the task's.
 */
export function madeWorkState<V>(
  change: { readonly named: RowState | undefined; readonly view: V | undefined },
  task: { readonly named: RowState | null; readonly view: V | null } | undefined,
): { readonly named: RowState | undefined; readonly view: V | undefined } {
  if (task?.named?.s === "runFailed") return { named: task.named, view: task.view ?? undefined };
  if (change.named !== undefined || change.view !== undefined) return change;
  return { named: task?.named ?? undefined, view: task?.view ?? undefined };
}
