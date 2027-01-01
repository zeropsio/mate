/**
 * A task's way from a passed check to your tree: the merge-in, the review verdict, a landing and the presses that ask for one.
 *
 * @module crew/engine/decide.land
 */
import { CREW_FINISHED_TASK_STATES, type CrewAccept, type Principal } from "@t3tools/contracts";
import { builderDraftAsk } from "../crewCards.ts";
import { type DeliverCommand, taskAssignment } from "./command.ts";
import type { TaskPatch } from "./events.ts";
import {
  copyBusy,
  copyWriting,
  handsOver,
  hostFrozen,
  isWorking,
  laneShown,
  landWaitsOnMate,
  builtReviewOf,
  linkedVerdictsOf,
  judging,
  reviewsOf,
  reviewsUnderWay,
  waitsSilently,
  REVIEW_UNDER_WAY,
  tasksInOrder,
  type CrewState,
  type MemberRecord,
  type TaskRecord,
  asksAbout,
  landsAs,
  pressedOn,
  reviewOwed,
  reviewRunOver,
  versionAt,
} from "./state.ts";
import {
  ON_DEV,
  INDEX_LOCK,
  busyWords,
  wrongState,
  type Builder,
  step,
  stepOrRefuse,
  dispatchPrincipal,
  mixAsker,
} from "./decide.step.ts";
import { checkpoint, CLOSED_WAIT, continueTask, deliver, wakeWaiters } from "./decide.turns.ts";
import { draftHold } from "./decide.run.ts";
import { continueCard } from "./cards.ts";

/** How long a task stands with nobody acting on it before it waits on the person. */
export const UNATTENDED_MS = 5 * 60_000;

type LandHold = Omit<Extract<CrewAccept, { not: string }>, "act">;

const landHold = (state: CrewState, task: TaskRecord): LandHold | undefined => {
  const member = state.members[task.owner];
  const busy = { not: "copy-busy", line: busyWords(task.owner) } as const;
  if (task.state === "waiting-on-you") return copyBusy(state, task.owner) ? busy : undefined;
  if (task.state === "working" || task.state === "rework") {
    if (isWorking(state, task.owner))
      return {
        not: "builder-works",
        line: `${member?.displayName ?? "Its builder"}'s turn is running`,
      };
    if (laneShown(state, task.owner)) return { not: "on-dev", line: ON_DEV };
    // A check only reads the copy. The landing integrates after it.
    return copyWriting(state, task.owner) ? busy : undefined;
  }
  if (task.state === "review" && builtReviewOf(state, task) === "readers") {
    const by = reviewsUnderWay(state, task).map((review) => `@${review.owner}`);
    return { not: "reviewers", line: `Piece ${task.number} waits for ${by.join(", ")}'s review` };
  }
  if (landWaitsOnMate(state, task))
    return { not: "mate-works", line: "a chat of this Mate is working; land between its turns" };
  if (member?.host != null && hostFrozen(state, member.host))
    return { not: "redeploys", service: member.host, line: `${member.host} is redeploying` };
  if (laneShown(state, task.owner)) return { not: "on-dev", line: ON_DEV };
  if (copyBusy(state, task.owner)) return busy;
  if (isWorking(state, task.owner))
    return {
      not: "builder-works",
      line: `${member?.displayName ?? "Its builder"} is working on it: Accept once its turn ends`,
    };
  return undefined;
};

export const crewAccept = (state: CrewState, task: TaskRecord): CrewAccept | null => {
  const now = task.state === "working" || task.state === "rework";
  if (!now && task.state !== "review" && task.state !== "ready" && task.state !== "waiting-on-you")
    return null;
  const act = now ? "landNow" : "land";
  const locked = state.heldLandings[task.id] === INDEX_LOCK;
  // Only a ready piece goes in on the press made before; one that came back waits for a new one.
  if (task.state === "ready" && !locked && landsAs(task) !== null)
    return { act, not: "accepted", line: "Accepted, goes in by itself" };
  const hold = landHold(state, task);
  if (hold !== undefined) return { act, ...hold };
  return {
    act,
    version: task.version?.number ?? 0,
    ...(locked ? { again: "index-lock" as const } : {}),
  };
};

/**
 * Lands a ready task as `principal`. A press is refused in the hold's words; a landing the run or
 * an earlier press asked for waits for the hold to clear and says why once: in the crew log and
 * as the section's last error.
 */
export const land = (
  b: Builder,
  task: TaskRecord,
  principal: Principal,
  by: "press" | "run" | "press-later",
): void => {
  if (by !== "press" && b.state.heldLandings[task.id] === INDEX_LOCK) return;
  const hold = by === "press" ? undefined : landHold(b.state, task)?.line;
  if (hold !== undefined) {
    if (b.state.heldLandings[task.id] !== hold) {
      b.emit({ _tag: "LandingHeld", taskId: task.id, words: hold });
      b.emit({
        _tag: "ErrorNoted",
        text: `Piece ${task.number} waits to land: ${hold}`,
        about: `task:${task.id}`,
      });
    }
    return;
  }
  const member = b.member(task.owner);
  // Waiting for its Draft is no refusal: a pressed task lands as its presser once it may.
  const draftWait = draftHold(b, member, "land");
  if (draftWait !== undefined) {
    if (by === "press" && landsAs(task) === null) {
      b.emit({
        _tag: "TaskUpdated",
        taskId: task.id,
        set: { pressedLand: pressedOn(task, principal) },
      });
    }
    if (b.state.heldLandings[task.id] !== draftWait) {
      b.emit({ _tag: "LandingHeld", taskId: task.id, words: draftWait });
    }
    return;
  }
  const landing = step(
    b,
    task,
    {
      type: "land",
      facts: { personTurnRunning: false, hostFrozen: false, laneShown: false, lockTaken: true },
    },
    { pressedLand: pressedOn(task, principal) },
  );
  if (landing === undefined) {
    if (by === "press") throw wrongState(`Piece ${task.number} is ${task.state}`);
    return;
  }
  if (b.state.heldLandings[task.id] !== undefined) {
    b.emit({ _tag: "LandingHeld", taskId: task.id, words: null });
  }
  if (member.kind !== "writer") return closeWithNothing(b, landing, member);
  b.effect(
    {
      kind: "crew.land",
      handle: member.handle,
      taskId: task.id,
      attempt: task.counters.attempt,
      title: task.title,
      checkedTip: task.version?.tip ?? null,
      assignment: taskAssignment(task),
      base: task.base ?? null,
    },
    member.handle,
    { handle: member.handle, taskId: task.id, attempt: task.counters.attempt },
  );
};

/**
 * A landing with nothing of the task's own to add: it closes reviewed when it reviewed another
 * task, else answered, never landed, so nothing counts it as in the Mate's code.
 */
export const closeWithNothing = (b: Builder, task: TaskRecord, member: MemberRecord): void => {
  const done = step(
    b,
    task,
    { type: "nothing-to-land", reviewed: task.reviews !== undefined },
    { landedCommit: null, landedHost: null, landedAt: null, wait: null, pressedLand: null },
  );
  if (done === undefined) return;
  seam(b, member, { seam: "closed", taskId: done.id, number: done.number });
  wakeWaiters(b, done, null, CLOSED_WAIT);
};

/**
 * A builder's own piece landed with no run on: the Mate's main conversation is told once, as the
 * person who wrote to the builder, to open a Draft of its own at the landing. The delivery's
 * receipt holds it to one across a restart.
 */
export const handToMate = (b: Builder, task: TaskRecord, member: MemberRecord): void => {
  const to = task.handTo;
  if (to === undefined || !handsOver(b.state, task) || task.landedCommit === null) return;
  const place = task.landedHost ?? member.host;
  if (place === null) return;
  const principal = dispatchPrincipal(b.state, task);
  const { text, card } = builderDraftAsk({
    taskId: task.id,
    number: task.number,
    title: task.title,
    builder: member.displayName,
    place,
    commit: task.landedCommit,
  });
  b.effect(
    {
      kind: "crew.deliver",
      conversationId: to,
      handle: null,
      command: { _tag: "Send", text, card, principal },
      principal,
    },
    to,
  );
};

export const seam = (
  b: Builder,
  member: MemberRecord,
  value: Extract<DeliverCommand, { _tag: "Seam" }>["seam"],
  words?: string,
): void => {
  deliver(
    b,
    member,
    { _tag: "Seam", seam: value, ...(words === undefined ? {} : { words }) },
    { purpose: "seam", taskId: null, principal: { kind: "engine" }, text: null },
  );
};

/** A reader's task a person's message made: a turn answered once, no piece of any plan. */
export const answersMessage = (member: MemberRecord, task: TaskRecord): boolean =>
  member.kind === "reader" && task.source === "message";

/** The engine committed the piece's work, or merged landed code `onto` it: its version now (`versionAt`). */
export const committedAt = (
  b: Builder,
  task: TaskRecord,
  tip: string | null,
  onto: string | null = null,
): TaskRecord => {
  const version = versionAt(task, tip, onto);
  const { version: was } = task;
  if (was?.number !== version.number || was.tip !== version.tip) {
    b.emit({ _tag: "TaskUpdated", taskId: task.id, set: { version } });
  }
  // Sent back and reported again as it was: its reviewers said what they had to on that work.
  if (was != null && was.number !== version.number && tip !== null && was.tip === tip) {
    for (const review of reviewsOf(b.state, task)) {
      if (review.judges !== was.number) continue;
      b.emit({ _tag: "TaskUpdated", taskId: review.id, set: { judges: version.number } });
    }
  }
  return b.task(task.id);
};

/**
 * Merges your tree's head into the copy, once nothing else runs the copy's check and a pool tree
 * holds its shared Draft's newest code (`draftHold`).
 */
export const mergeIn = (b: Builder, merging: TaskRecord): void => {
  const member = b.member(merging.owner);
  // Nothing of it is committed: each report is a version of its own.
  const task = member.kind === "writer" ? merging : committedAt(b, merging, null);
  if (member.kind !== "writer") {
    // A linked review is done once reported: its verdict moves the piece it reviews
    // (`settleReviews`), and nobody lands a review.
    if (task.reviews !== undefined) {
      step(b, task, { type: "review-reported" });
      return;
    }
    const clean = step(b, task, { type: "merge-clean" });
    // A person's message to a reader asked for its answer, which its chat already holds: nothing of
    // it lands, so it closes once the reader is free, as if its person had pressed Land.
    // Nobody reviews an answer: it is ready at once.
    const asked = answersMessage(member, task);
    if (clean === undefined) return;
    if (asked) {
      step(
        b,
        clean,
        { type: "check-passed", reviewed: false },
        { pressedLand: pressedOn(task, dispatchPrincipal(b.state, task)) },
      );
      return;
    }
    checkPassed(b, clean);
    return;
  }
  const pending = Object.values(b.state.effects).some(
    (effect) =>
      effect.handle === member.handle &&
      (effect.kind === "crew.mergeIn" || effect.kind === "crew.check"),
  );
  if (pending || draftHold(b, member, "merge") !== undefined) return;
  b.effect(
    {
      kind: "crew.mergeIn",
      handle: member.handle,
      taskId: task.id,
      attempt: task.counters.attempt,
      base: task.base ?? null,
    },
    member.handle,
    { handle: member.handle, taskId: task.id, attempt: task.counters.attempt },
  );
};

/** A passed check: to review while a reviewer or the lead is to judge it (`builtPieceReview`), else ready. */
export const checkPassed = (b: Builder, task: TaskRecord, set: TaskPatch = {}): void => {
  const judge = builtReviewOf(b.state, task);
  const reviewed = judge === "readers" || judge === "lead";
  const done = step(b, task, { type: "check-passed", reviewed }, set);
  if (done?.state !== "review") return;
  unattended(b, done);
  // A reader that blocked, or ended its turns with no report, while the task it reviews was sent
  // back waits on news nobody else brings: the lead's review waits on the reader's verdict, so the
  // lead is not woken for it.
  for (const review of reviewsOf(b.state, done)) {
    if (review.state !== "blocked" && !waitsSilently(review)) continue;
    // Its next silent end is asked about once more: this is a new round.
    b.emit({
      _tag: "TaskUpdated",
      taskId: review.id,
      set: { nudgedAttempt: null, ...asksAbout(done) },
    });
    continueTask(
      b,
      review,
      dispatchPrincipal(b.state, review),
      continueCard(
        review,
        `Piece ${done.number} is back in review after @${done.owner}'s rework, at version ${done.version?.number ?? 1}: review it again.`,
      ),
      "continue",
    );
  }
};

/**
 * Why a linked review before its report has nothing left to judge: its piece went in or will not,
 * or the run that planned it ended, so it never rides into the next run. `undefined`: it goes on.
 */
export const reviewLeftOver = (state: CrewState, review: TaskRecord): string | undefined => {
  if (review.reviews === undefined || !REVIEW_UNDER_WAY.has(review.state)) return undefined;
  const piece = state.tasks[review.reviews];
  if (piece?.state === "landed") return `Piece ${piece.number} went in before it was reviewed`;
  if (piece === undefined || CREW_FINISHED_TASK_STATES.has(piece.state)) {
    return `the piece it reviews will not go in`;
  }
  return reviewRunOver(state, review) ? "its run ended" : undefined;
};

/**
 * The crew's linked reviews follow their pieces. A piece in review at a version its reader was not
 * asked about opens that review again (`reviewOwed`). A piece in review whose reviewers are done and
 * that no lead reviews takes their verdict (`builtPieceReview`): accepted, it is ready for the
 * person's Accept or the run's landing; rejected, it goes back to its builder with the note. A
 * review left with nothing to judge closes, its reason kept, once its reviewer's turn is over.
 */
export const settleReviews = (b: Builder): void => {
  for (const task of tasksInOrder(b.state)) {
    const left = reviewLeftOver(b.state, task);
    if (left !== undefined && !isWorking(b.state, task.owner)) {
      step(
        b,
        task,
        { type: "discard" },
        { cantStart: null, wait: { on: "triage", reason: left, paths: [] } },
      );
    }
  }
  for (const review of tasksInOrder(b.state)) {
    const piece = review.reviews === undefined ? undefined : b.state.tasks[review.reviews];
    if (piece?.state !== "review" || !reviewOwed(b.state, review, piece)) continue;
    step(b, review, { type: "review-again" }, { report: null, wait: null, midway: null });
    b.emit({ _tag: "TaskUpdated", taskId: piece.id, set: { appAskedAttempt: null } });
  }
  for (const task of Object.values(b.state.tasks)) {
    if (task.state !== "review") continue;
    const judge = builtReviewOf(b.state, task);
    if (judge !== "accept" && judge !== "reject") continue;
    const verdict = linkedVerdictsOf(b.state, task)[0]!;
    reviewTask(b, task, verdict.verdict, verdict.note, verdict.by, verdict.asker);
  }
};

export const unattended = (b: Builder, task: TaskRecord): void => {
  b.arm("unattended", task.id, b.now + UNATTENDED_MS, { kind: "engine" });
};

/** A verdict on a task in review: the lead's, a reader's (`by`), or the person's (`null`). */
export const reviewTask = (
  b: Builder,
  task: TaskRecord,
  verdict: "accept" | "reject",
  note: string,
  by: string | null,
  /** Whose the note is: sent back with it, the piece goes on with their words. */
  asker: string | null,
  /** What is still off and can wait. */
  later: ReadonlyArray<string> = [],
): TaskRecord => {
  if (verdict === "reject") mixAsker(b, task, asker);
  const { version } = task;
  const given = { verdict, note, by };
  const kept = {
    review: { ...given, ...(version === undefined ? {} : { version: version.number }) },
    judged: { ...given, ...judging(task, task.judged, later) },
  };
  b.cancel("unattended", task.id, "reviewed");
  return verdict === "accept"
    ? stepOrRefuse(b, task, { type: "review-accepted" }, kept)
    : stepOrRefuse(
        b,
        task,
        { type: "review-rejected" },
        {
          ...kept,
          wait: { on: "review", reason: note, paths: [] },
        },
      );
};

export const landPress = (
  b: Builder,
  task: TaskRecord,
  as: Principal,
  act: CrewAccept["act"],
): void => {
  const answer = crewAccept(b.state, task);
  if (answer?.act !== act) throw wrongState(`Piece ${task.number} is ${task.state}`);
  if ("not" in answer) {
    if (answer.not === "accepted") return;
    throw wrongState(answer.line);
  }
  if (answer.again === "index-lock") {
    b.emit({ _tag: "LandingHeld", taskId: task.id, words: null });
  }
  if (task.state === "waiting-on-you") {
    const merging = stepOrRefuse(
      b,
      task,
      { type: "tree-clean" },
      { wait: null, pressedLand: pressedOn(task, as) },
    );
    mergeIn(b, merging);
    return;
  }
  if (act === "land") {
    const ready = task.state === "review" ? reviewTask(b, task, "accept", "", null, null) : task;
    return land(b, ready, as, "press");
  }
  const member = b.member(task.owner);
  if (member.kind !== "writer") {
    mergeIn(b, stepOrRefuse(b, task, { type: "land-now" }, { wait: null }));
    const reported = b.task(task.id);
    b.emit({
      _tag: "TaskUpdated",
      taskId: task.id,
      set: { pressedLand: pressedOn(reported, as) },
    });
    return;
  }
  // Work its copy holds past the version the person saw is a new one: it waits for its own Land. One
  // sent back and not worked on since is still the version they saw.
  const { version, counters } = task;
  b.emit({
    _tag: "TaskUpdated",
    taskId: task.id,
    set: {
      pressedLand: pressedOn(task, as),
      ...(version === undefined ? {} : { version: { ...version, attempt: counters.attempt } }),
    },
  });
  checkpoint(b, member, b.task(task.id), "land-now");
};
