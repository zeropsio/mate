/**
 * A dev host's redeploys and the Mate's restarts: a frozen host, its copies' recovery and thaw, a writer's app, and the logins the Mate reports.
 *
 * @module crew/engine/decide.host
 */
import { BUILT_STATES, CHECKED_STATES } from "../crewMachines.ts";
import { taskAssignment, type CrewEffectValues } from "./command.ts";
import { appForReviewCard } from "./cards.ts";
import {
  appMoving,
  copyBusy,
  hostFrozen,
  isFree,
  isWorking,
  membersInOrder,
  openTaskOf,
  opensApp,
  personStopped,
  reviewedWorkOf,
  runningRun,
  takingLanded,
  tasksInOrder,
  DEFAULT_CREW_TIMING,
  frozenHosts,
  isOldSweepRow,
  unreadCopies,
  type CrewState,
  type CrewTiming,
  type MemberRecord,
  type TaskRecord,
} from "./state.ts";
import {
  type Builder,
  crewFor,
  laneEnvironmentOf,
  dispatchPrincipal,
  step,
  park,
} from "./decide.step.ts";
import { askAgainForCopies, copyBaseWords, setupFailedWords } from "./decide.copies.ts";
import { STOPPED_MIDWAY, continueTask, deliver } from "./decide.turns.ts";
import { mergeIn } from "./decide.land.ts";
import { leaveOldRefused, renewLeadWakes, resumeRefused } from "./decide.run.ts";
import { advanceMember } from "./decide.advance.ts";

/**
 * A deploy call onto a dev host. Its start freezes the host's copies. Its return makes the crew read
 * the service's processes, whose end alone recovers the copies.
 */
export const deploy = (b: Builder, host: string, phase: "started" | "returned"): void => {
  const record = b.state.hosts[host];
  const writers = membersInOrder(b.state).filter((member) => member.host === host);
  if (writers.length === 0) return;
  if (phase === "started") {
    if (record?.frozenSince != null) {
      // The offer to say that an earlier deploy ended says nothing of this one.
      const offerGoes = withdrawOffer(b, host, "a new deploy started");
      // A read or a recovery under way may not have seen this call: the host is read again after it.
      if (offerGoes || reading(b, host) || recovering(b, host)) readDeploy(b, host);
      return;
    }
    b.emit({ _tag: "HostUpdated", host, set: { frozenSince: b.now } });
    for (const member of writers) {
      if (member.active === null) continue;
      // Its turn goes on once the copies are back, for whoever it ran for.
      if (member.active.taskId !== null) {
        b.emit({
          _tag: "CrewmateUpdated",
          handle: member.handle,
          set: {
            carryOn: { why: redeployWords(host), as: crewFor(member.active.principal) },
          },
        });
      }
      deliver(
        b,
        member,
        { _tag: "Stop", runId: member.active.runId },
        {
          purpose: "stop",
          taskId: null,
          principal: { kind: "engine" },
          text: null,
        },
      );
    }
    // The copies freeze in git too: no turn's save, merge or landing writes under the deploy.
    b.effect({ kind: "crew.host.freeze", host }, host, { host });
    // A missing copy's recovery under way must not let go of what this call just froze.
    if (recovering(b, host)) readDeploy(b, host);
    return;
  }
  if (record?.frozenSince != null) readDeploy(b, host);
};

/** Takes back the offer to say that an unreadable deploy ended, and the wait for it. */
const withdrawOffer = (b: Builder, host: string, reason: string): boolean => {
  if (b.state.hosts[host]?.unknownSince == null) return false;
  b.cancel("thaw-offer", host, reason);
  b.emit({ _tag: "HostUpdated", host, set: { unknownSince: null } });
  if (b.state.attention.some((row) => row.id === `deploy-unreadable:${host}`)) {
    b.emit({ _tag: "AttentionCleared", id: `deploy-unreadable:${host}` });
  }
  return true;
};

/** Why a turn a redeploy stopped goes on once its copy is back. */
const redeployWords = (host: string): string =>
  `A redeploy of ${host} stopped your last turn; it goes on now that your copy is back.`;

/** The words a frozen host stands in while its redeploy runs or cannot be read. */
export const frozenWords = (host: string, phase: "running" | "unreadable"): string =>
  phase === "running"
    ? `${host} is still redeploying; its crew copies stay frozen until the deploy ends.`
    : `Mate could not read whether ${host}'s deploy still runs; its crew copies stay frozen, and Mate reads it again when Zerops reports a process.`;

export const timingOf = (state: CrewState): CrewTiming => state.timing ?? DEFAULT_CREW_TIMING;

/**
 * A frozen host's redeploy is read: when its call returns, at boot, and at each process Zerops pushes. A read
 * under way may hold an answer from before the push, so one more queues behind it in the host's
 * lane; a third would read what the second does.
 */
export const readDeploy = (b: Builder, host: string): void => {
  if (readsOf(b, host) < 2) b.effect({ kind: "crew.deploy.poll", host }, host, { host });
};

const readsOf = (b: Builder, host: string): number =>
  Object.values(b.state.effects).filter(
    (effect) => effect.kind === "crew.deploy.poll" && effect.host === host,
  ).length;

/** A read of the host's redeploy is still to answer: only the last one asked lets the host go. */
export const reading = (b: Builder, host: string): boolean => readsOf(b, host) > 0;

/** The host's copies are being brought back. A read asked meanwhile decides after it. */
export const recovering = (b: Builder, host: string): boolean =>
  Object.values(b.state.effects).some(
    (effect) => effect.kind === "crew.recover" && effect.host === host,
  );

export const recover = (b: Builder, host: string): void => {
  if (recovering(b, host)) return;
  b.cancel("thaw-offer", host, "the redeploy ended");
  const writers = membersInOrder(b.state).filter((member) => member.host === host);
  const handles = new Set(writers.map((member) => member.handle));
  b.effect(
    {
      kind: "crew.recover",
      host,
      handles: writers.map((member) => member.handle),
      specs: writers.map((member) => ({
        handle: member.handle,
        setup: member.setup,
        ...laneEnvironmentOf(b.state, member),
      })),
      landings: tasksInOrder(b.state)
        .filter((task) => task.landedCommit !== null && handles.has(task.owner))
        .map((task) => ({
          assignment: taskAssignment(task),
          title: task.title,
          base: task.base ?? null,
        })),
    },
    host,
    { host },
  );
};

/** What a recovery of the host's copies found gone. */
const noteLosses = (b: Builder, host: string, losses: ReadonlyArray<string>): void => {
  if (losses.length === 0) return;
  b.emit({
    _tag: "ErrorNoted",
    text: `${host} came back from its deploy without crew work: ${losses.join(", ")}`,
    about: `host:${host}`,
  });
};

/**
 * The host's copies are back: it thaws, unless its deploy is read again meanwhile. The recovery
 * thawed the copies on the host itself, so they freeze there again until that read answers.
 */
export const copiesBack = (
  b: Builder,
  host: string,
  lost: ReadonlyArray<string>,
  losses: ReadonlyArray<string>,
): void => {
  if (!reading(b, host)) return thaw(b, host, lost, losses);
  noteLosses(b, host, losses);
  if (hostFrozen(b.state, host)) b.effect({ kind: "crew.host.freeze", host }, host, { host });
};

/**
 * Copies a recovery brought back without their setup: each stands failed, as one that failed when
 * it was made, and its unfinished piece stops until *Try again* sets the copy up.
 */
export const setupsFailed = (
  b: Builder,
  failed: NonNullable<CrewEffectValues["crew.recover"]["setupsFailed"]>,
  lost: ReadonlyArray<string>,
): void => {
  for (const setup of failed) {
    const member = b.state.members[setup.handle];
    if (member?.lane == null || lost.includes(setup.handle)) continue;
    const detail = setupFailedWords(setup, copyBaseWords(b.state, member));
    b.emit({
      _tag: "CrewmateUpdated",
      handle: member.handle,
      set: { lane: { ...member.lane, state: "failed", detail }, carryOn: null },
    });
    const open = openTaskOf(b.state, member.handle);
    if (open !== undefined && !BUILT_STATES.has(open.state)) park(b, open, detail);
  }
};

/** The copy read from git, and what it holds unsaved committed, unless its piece's check passed. */
const sweepCopy = (b: Builder, member: MemberRecord, host: string): void => {
  const open = openTaskOf(b.state, member.handle);
  b.effect(
    {
      kind: "crew.sweep",
      handle: member.handle,
      host,
      checked: open !== undefined && CHECKED_STATES.has(open.state),
    },
    member.handle,
    { handle: member.handle },
  );
};

/** A copy the crew couldn't read is read once more; `false` where nothing may touch it now. */
export const readCopyAgain = (b: Builder, handle: string): boolean => {
  const member = unreadCopies(b.state).find((unread) => unread.handle === handle);
  if (member === undefined) return false;
  sweepCopy(b, member, member.host);
  return true;
};

const thaw = (
  b: Builder,
  host: string,
  lost: ReadonlyArray<string>,
  losses: ReadonlyArray<string> = [],
): void => {
  b.emit({ _tag: "HostUpdated", host, set: { frozenSince: null, unknownSince: null } });
  if (b.state.attention.some((row) => row.id === `deploy-unreadable:${host}`)) {
    b.emit({ _tag: "AttentionCleared", id: `deploy-unreadable:${host}` });
  }
  noteLosses(b, host, losses);
  for (const handle of lost) {
    const member = b.state.members[handle];
    if (member?.lane == null) continue;
    b.emit({
      _tag: "CrewmateUpdated",
      handle,
      set: { lane: { ...member.lane, state: "missing" } },
    });
  }
  for (const found of membersInOrder(b.state)) {
    if (found.host !== host) continue;
    // A copy the recovery brought back from its branch stands ready again.
    if (found.lane?.state === "missing" && !lost.includes(found.handle)) {
      b.emit({
        _tag: "CrewmateUpdated",
        handle: found.handle,
        set: { lane: { ...found.lane, state: "ready" } },
      });
    }
    const member = b.state.members[found.handle]!;
    // What the redeploy or a restart left in the copy is saved first, as at boot.
    if (
      member.kind === "writer" &&
      member.lane?.state === "ready" &&
      !lost.includes(member.handle) &&
      // One at work saves its copy itself as its turn ends; its half-done edits are nobody's to commit.
      member.active === null
    ) {
      sweepCopy(b, member, host);
    }
    // A redeploy drops the supervisor's crew apps (spec-mate §2.8a.2): the engine adds them again.
    if (
      member.app === "running" &&
      member.runCommand !== null &&
      member.lane?.state === "ready" &&
      !lost.includes(member.handle)
    ) {
      runApp(b, member, member.runCommand);
    }
    const open = openTaskOf(b.state, member.handle);
    if (open?.state === "merging" && !open.checkpointing) mergeIn(b, open);
  }
};

/** A writer's own app run on its crew port, by the dev service's supervisor. */
export const runApp = (b: Builder, member: MemberRecord, command: string): void => {
  b.effect(
    {
      kind: "crew.app.run",
      handle: member.handle,
      host: member.host!,
      command,
      ...laneEnvironmentOf(b.state, member),
    },
    member.handle,
    { handle: member.handle },
  );
};

/**
 * Whether a reader's review may start, as far as the app it opens goes. A review opens its
 * builder's app, which no one but the crew can get going, so the crew does once per attempt under
 * review before the review starts: the builder's run command runs, or without one the builder
 * gets a turn to start it. The review starts once the app answers or that one try has ended.
 */
export const appReadyForReview = (b: Builder, review: TaskRecord): boolean => {
  const reviewed = reviewedWorkOf(b.state, review);
  if (reviewed === undefined || !opensApp(reviewed.owner)) return true;
  const { task, owner } = reviewed;
  // What its last turn's end, or the crew's start of it, reads of the app is still on its way.
  if (appMoving(b.state, owner.handle) || !isFree(b.state, owner.handle)) return false;
  if (owner.app === "running" || task.appAskedAttempt === task.counters.attempt) return true;
  if (hostFrozen(b.state, owner.host)) return false;
  b.emit({
    _tag: "TaskUpdated",
    taskId: task.id,
    set: { appAskedAttempt: task.counters.attempt },
  });
  if (owner.runCommand !== null) runApp(b, owner, owner.runCommand);
  else {
    const as = dispatchPrincipal(b.state, task);
    continueTask(b, b.task(task.id), as, appForReviewCard(task, review.owner), "message");
  }
  return false;
};

export const loginsChanged = (b: Builder, logins: ReadonlyArray<string>): void => {
  const changed = new Set(logins);
  if (membersInOrder(b.state).some((member) => changed.has(member.login))) resumeRefused(b);
  for (const task of tasksInOrder(b.state)) {
    const member = b.state.members[task.owner];
    if (
      task.state === "queued" &&
      task.cantStart !== null &&
      member !== undefined &&
      changed.has(member.login)
    ) {
      b.emit({ _tag: "TaskUpdated", taskId: task.id, set: { cantStart: null } });
    }
  }
};

/** What a restart stopped after a task's turn had ended, by the stage it stood in (V1's words). */
const AFTER_TURN_STAGES: Readonly<Partial<Record<TaskRecord["state"], string>>> = {
  merging: "Its turn had ended; the Mate restarted during its check.",
  checking: "Its turn had ended; the Mate restarted during its check.",
  landing: "Its turn had ended; the Mate restarted during its landing.",
};

export const recovered = (b: Builder): void => {
  renewLeadWakes(b);
  leaveOldRefused(b);
  // Each sweep that failed once had a row of its own: the sweep asked below says it in one.
  for (const row of b.state.attention) {
    if (isOldSweepRow(b.state, row.id)) b.emit({ _tag: "AttentionCleared", id: row.id });
  }
  // A redeploy the restart cut off may still run: its host stays frozen until a read says it ended.
  for (const host of frozenHosts(b.state)) {
    readDeploy(b, host);
  }
  // A copy given back while the Mate was down told no crew: each writer without the one it asked for asks again.
  askAgainForCopies(b);
  // A copy kept for its work is given back again once swept, should nothing need it now.
  for (const member of membersInOrder(b.state)) {
    if (member.lane?.state === "kept") {
      b.emit({
        _tag: "CrewmateUpdated",
        handle: member.handle,
        set: { lane: { ...member.lane, state: "ready" } },
      });
    }
  }
  for (const member of membersInOrder(b.state)) {
    if (
      member.kind === "writer" &&
      member.lane?.state === "ready" &&
      !copyBusy(b.state, member.handle) &&
      // A frozen host's copies are swept once its redeploy ends.
      !hostFrozen(b.state, member.host)
    ) {
      sweepCopy(b, member, member.host!);
    }
  }
  // What a restart cut after a turn's end (its save, its check, its landing) ends the attempt in
  // V1's words; the work itself goes on as its effect is taken up again.
  for (const task of tasksInOrder(b.state)) {
    const stage = AFTER_TURN_STAGES[task.state];
    // A merge its builder asked for to build on ends no attempt: the builder goes on after it.
    if (stage === undefined || takingLanded(task)) continue;
    const rows = task.attemptRows ?? [];
    const at = rows.findIndex((row) => row.attempt === task.counters.attempt);
    if (at === -1 || rows[at]!.endedAt !== null) continue;
    b.emit({
      _tag: "TaskUpdated",
      taskId: task.id,
      set: {
        attemptRows: rows.map((row, index) =>
          index === at
            ? // When the task last moved: what the restart cut stood then.
              { ...row, ending: "interrupted", endingDetail: stage, endedAt: task.updatedAt }
            : row,
        ),
      },
    });
  }
  // A piece built before versions were kept has none a verdict could name: it merges and checks
  // again, and whoever judged it, or pressed its Land, looks at that version.
  for (const task of tasksInOrder(b.state)) {
    if (task.version !== undefined) continue;
    if (task.state !== "checking" && !BUILT_STATES.has(task.state)) continue;
    const merging = step(
      b,
      task,
      { type: "read-afresh" },
      { review: null, pressedLand: null, wait: null },
    );
    if (merging !== undefined) mergeIn(b, merging);
  }
  // A running run carries on what a restart found stopped mid-way (V1's boot): its task goes on.
  if (runningRun(b.state) === undefined) return;
  for (const member of membersInOrder(b.state)) {
    const open = openTaskOf(b.state, member.handle);
    if (
      open?.state !== "working" ||
      open.midway === null ||
      personStopped(open) ||
      isWorking(b.state, member.handle) ||
      member.carryOn !== null
    ) {
      continue;
    }
    b.emit({
      _tag: "CrewmateUpdated",
      handle: member.handle,
      set: { carryOn: { why: STOPPED_MIDWAY, as: null } },
    });
    advanceMember(b, member.handle);
  }
};
