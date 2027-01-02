/**
 * An asked effect's outcome: what a settled delivery, save, merge-in, check, landing, claim read or sweep does to the crew, and an effect that failed for good.
 *
 * @module crew/engine/decide.effects
 */
import * as Schema from "effect/Schema";
import { ConversationId, crewIdOfOwner, type EffectId } from "@t3tools/contracts";
import {
  BUILT_STATES,
  CHECKED_STATES,
  EDITED_AFTER_CHECK,
  MOVED_AFTER_CHECK,
} from "../crewMachines.ts";
import { crewDeliveryFailed, returnWords } from "../crewCards.ts";
import { laneBranch } from "../crewLanes.ts";
import { takenLandedWords, taskCard } from "./cards.ts";
import {
  CHANGED_OUTSIDE_WORDS,
  type CrewEffectPayload,
  type CrewEffectValues,
  type CrewInput,
} from "./command.ts";
import type { TaskPatch } from "./events.ts";
import {
  isStarting,
  copyKeptRowId,
  copyUnreadRowId,
  copyUnreadWords,
  type CopyUnreadCause,
  isAtWork,
  openTaskOf,
  runOn,
  takingLanded,
  type AttentionRecord,
  type MemberRecord,
  type OperationFacts,
  type PendingEffect,
  type StartingRun,
  type TaskRecord,
  hostFrozen,
  questionKey,
  wokenFor,
  startWaits,
} from "./state.ts";
import {
  INDEX_LOCK,
  type Builder,
  userOf,
  dispatchPrincipal,
  step,
  park,
  statsSet,
  laneEnvironmentOf,
} from "./decide.step.ts";
import { keepAlong, sendTurn, steerRefused, tellLanded, wakeWaiters } from "./decide.turns.ts";
import {
  seam,
  mergeIn,
  committedAt,
  checkPassed,
  closeWithNothing,
  handToMate,
} from "./decide.land.ts";
import { claimRead, claimReadFailed } from "./decide.claims.ts";
import { type Ending, midwayEnding, turnEnded } from "./decide.observed.ts";
import {
  frozenWords,
  timingOf,
  recovering,
  recover,
  reading,
  copiesBack,
  setupsFailed,
} from "./decide.host.ts";
import {
  draftEffectFailed,
  taskWordFailed,
  isRunReport,
  linkTurn,
  reportLateLanding,
  reportQueued,
  treeHandedBack,
  mateCopyFollowed,
  treeStarted,
  copySettledWhileStarting,
} from "./decide.run.ts";
import { queueAfresh, tellGoal } from "./decide.presses.ts";
import { copyAcquired, copyUnknownWords, noteKeptCopy } from "./decide.home.ts";
import { acquireCopy, copyBaseWords, setupFailedWords } from "./decide.copies.ts";

const isConversationId = Schema.is(ConversationId);

/** Linux's names for the signals a check dies of; a number past them is said as a number. */
const SIGNAL_NAMES = [
  "SIGHUP",
  "SIGINT",
  "SIGQUIT",
  "SIGILL",
  "SIGTRAP",
  "SIGABRT",
  "SIGBUS",
  "SIGFPE",
  "SIGKILL",
  "SIGUSR1",
  "SIGSEGV",
  "SIGUSR2",
  "SIGPIPE",
  "SIGALRM",
  "SIGTERM",
];

const endedBySignal = (signal: number, oom: boolean): string => {
  const name = SIGNAL_NAMES[signal - 1];
  return `Ended by signal ${signal}${name === undefined ? "" : ` (${name})`}${oom ? ": the container ran out of memory" : ""}.`;
};

const TIMED_OUT = "Stopped at its timeout.";

/** How a check whose Node heap ran out ended, with the limit that held where the check set it. */
const endedOutOfHeap = (
  heap: { readonly limitMb: number; readonly serviceGb: number } | null,
): string =>
  heap === null
    ? "Ran out of memory: Node's heap reached the limit set for it."
    : `Ran out of memory: Node's heap reached its limit of ${heap.limitMb} MB, set from the service's RAM maximum of ${heap.serviceGb} GB.`;

/** What a piece sent back over its merge waits on: the conflicts open in its copy. */
const conflictMet = (paths: ReadonlyArray<string>): TaskPatch => ({
  wait: { on: "conflict", reason: "conflicts with what landed", paths },
  takeLanded: null,
});

/**
 * A stopped check's output: what it printed (bounded where the check cut it), then how it ended,
 * as its last line, the line the piece's rows and its builder's memory read.
 */
const endedWith = (tail: string, ending: string): string => {
  const printed = tail.trimEnd();
  return printed === "" ? ending : `${printed}\n${ending}`;
};

const valueOf = <K extends keyof CrewEffectValues>(_kind: K, value: unknown): CrewEffectValues[K] =>
  value as CrewEffectValues[K];

export const settled = (
  b: Builder,
  effectId: EffectId,
  outcome: Extract<CrewInput, { _tag: "EffectSettled" }>["outcome"],
): void => {
  const pending = b.state.effects[effectId];
  if (pending === undefined) return;
  b.emit({ _tag: "EffectOutcomeRecorded", effectId, kind: pending.kind, outcome });
  if (outcome.kind !== "ok") {
    return failedForGood(b, effectId, pending, outcome.kind === "failed" ? outcome.reason : "");
  }
  const value = outcome.value;
  const member = pending.handle === null ? undefined : b.state.members[pending.handle];
  const task = pending.taskId === null ? undefined : b.state.tasks[pending.taskId];
  switch (pending.kind) {
    case "crew.deliver": {
      const delivery = b.state.deliveries[effectId];
      const runId = valueOf("crew.deliver", value)?.runId;
      const payload = pending.payload;
      const steer =
        payload.kind === "crew.deliver" && payload.command._tag === "Send"
          ? payload.command.steer
          : undefined;
      // A run's report: the run it queued there carries its hand-over (`handOver`).
      if (payload.kind === "crew.deliver" && isRunReport(pending)) {
        return reportQueued(b, payload.conversationId, runId);
      }
      if (delivery === undefined) return;
      if (
        delivery.purpose === "stop" ||
        delivery.purpose === "rotate" ||
        delivery.purpose === "assign" ||
        delivery.purpose === "archive" ||
        delivery.purpose === "seam"
      ) {
        b.emit({ _tag: "DeliveryClosed", effectId });
      } else if (delivery.runId !== null && runId !== undefined && delivery.runId !== runId) {
        // Its conversation moved it since: it runs as another run, which its record links.
        return;
      } else if (steer !== undefined && steer === runId) {
        // It joined the turn, whose end says what its words do (`runEnded`).
        const runs = member?.active?.runId === runId;
        b.emit(
          runs ? { _tag: "DeliveryLinked", effectId, runId } : { _tag: "DeliveryClosed", effectId },
        );
      } else if (
        runId !== undefined &&
        delivery.runId === null &&
        Object.entries(b.state.deliveries).some(
          ([other, entry]) => other !== effectId && entry.runId === runId,
        )
      ) {
        // It joined a run another delivery queued: that one carries the run.
        b.emit({ _tag: "DeliveryClosed", effectId });
      } else if (runId !== undefined) {
        linkTurn(b, effectId, runId);
      }
      return;
    }
    case "crew.tree.start":
      return goalOnceBegun(b, treeStarted(b, pending, valueOf("crew.tree.start", value)));
    case "crew.copy.acquire":
      if (member === undefined) return;
      return goalOnceBegun(b, copyAcquired(b, member, valueOf("crew.copy.acquire", value)));
    case "crew.copy.release":
      if (member === undefined) return;
      return goalOnceBegun(
        b,
        copyReleased(b, effectId, pending, member, valueOf("crew.copy.release", value)),
      );
    case "crew.tree.handBack":
      return treeHandedBack(b, pending, valueOf("crew.tree.handBack", value));
    case "crew.draft.copy":
      return mateCopyFollowed(b, pending, valueOf("crew.draft.copy", value));
    case "crew.lane.create": {
      const created = valueOf("crew.lane.create", value);
      if (member?.lane == null) return;
      b.emit({
        _tag: "CrewmateUpdated",
        handle: member.handle,
        set: {
          lane:
            created._tag === "ready"
              ? { ...member.lane, state: "ready", detail: null, stoodAt: b.now }
              : {
                  ...member.lane,
                  state: "failed",
                  detail:
                    created.setup === undefined
                      ? created.detail
                      : setupFailedWords(created.setup, copyBaseWords(b.state, member)),
                },
        },
      });
      return;
    }
    case "crew.lane.reset": {
      if (member === undefined || task === undefined || !isStarting(task) || task.starting === null)
        return;
      const reset = valueOf("crew.lane.reset", value);
      switch (reset._tag) {
        case "ready":
          b.emit({
            _tag: "CrewmateUpdated",
            handle: member.handle,
            set: statsSet(reset.stats, member),
          });
          // A hold came while its copy was being reset: it starts once that lifts (`pump`). What a
          // person just wrote to the crewmate goes whatever holds it, as any message of theirs.
          if (
            !(task.starting.ownCall && task.source === "message") &&
            startWaits(b.state, member, task)
          ) {
            b.emit({ _tag: "TaskUpdated", taskId: task.id, set: { starting: null } });
            return;
          }
          sendTurn(
            b,
            b.state.members[member.handle]!,
            taskCard(task, reset.resetTo),
            task.starting.principal,
            "task",
            task.id,
            task.starting.attachments ?? [],
          );
          return;
        case "frozen":
          b.emit({ _tag: "TaskUpdated", taskId: task.id, set: { starting: null } });
          return;
        case "lane-missing":
          b.emit({ _tag: "TaskUpdated", taskId: task.id, set: { starting: null } });
          if (member.lane !== null) {
            b.emit({
              _tag: "CrewmateUpdated",
              handle: member.handle,
              set: { lane: { ...member.lane, state: "missing" } },
            });
          }
          return;
        case "moved":
        case "rewritten":
          b.emit({ _tag: "TaskUpdated", taskId: task.id, set: { starting: null } });
          park(
            b,
            b.task(task.id),
            reset._tag === "moved" ? CHANGED_OUTSIDE_WORDS.copy : CHANGED_OUTSIDE_WORDS.rewritten,
          );
          return;
      }
      return;
    }
    case "crew.lane.keep": {
      if (task === undefined) return;
      const kept = valueOf("crew.lane.keep", value);
      const afresh = pending.payload.afresh;
      if (kept._tag === "kept" && afresh !== undefined) queueAfresh(b, task, afresh);
      else if (kept._tag === "kept") step(b, task, { type: "discard" }, { cantStart: null });
      else
        b.emit({
          _tag: "ErrorNoted",
          text: `Piece ${task.number} ${afresh === undefined ? "was not discarded" : "did not start afresh"}: ${kept.detail}`,
          about: `task:${task.id}`,
        });
      return;
    }
    case "crew.lane.remove": {
      const removed = valueOf("crew.lane.remove", value);
      if (removed._tag === "unlanded-commits") return copyKept(b, pending, removed);
      if (removed._tag === "lease-kept") {
        if (removed.copyStands === true) return copyKept(b, pending, removed);
        const lease = pending.host === null ? "its lease" : `its lease ${pending.host}`;
        b.emit({
          _tag: "ErrorNoted",
          text: `@${pending.handle}'s copy is removed; ${lease} stays: ${leaseKeptWords(removed.unsaved)}`,
          about: "crew",
        });
      }
      const row = copyKeptRowId(pending.handle ?? "");
      if (b.state.attention.some(({ id }) => id === row)) {
        b.emit({ _tag: "AttentionCleared", id: row });
      }
      if (removed._tag === "lease-ended") {
        // Never given a copy, it had none to lose: zcp answers "ended" for a lease nobody took.
        if (pending.host === null) return;
        const displayName = pending.payload.displayName ?? pending.handle;
        b.emit({
          _tag: "ErrorNoted",
          text: `@${pending.handle}'s copy on ${pending.host} had already ended (its lease was lost); ${displayName} is removed.`,
          about: "crew",
        });
      }
      return;
    }
    case "crew.checkpoint": {
      if (member === undefined || task === undefined) return;
      const saved = valueOf("crew.checkpoint", value);
      const purpose = (pending.payload as { purpose?: string }).purpose;
      const ending = ((pending.payload as { ending?: Ending }).ending ?? {
        kind: "completed",
      }) as Ending;
      if ("stats" in saved && saved.stats !== undefined) {
        b.emit({
          _tag: "CrewmateUpdated",
          handle: member.handle,
          set: statsSet(saved.stats, member),
        });
      } else if (saved._tag === "lane-missing" && member.lane !== null) {
        b.emit({
          _tag: "CrewmateUpdated",
          handle: member.handle,
          set: { lane: { ...member.lane, state: "missing" } },
        });
      }
      if (saved._tag === "edited-after-check" && CHECKED_STATES.has(task.state)) {
        if (task.checkpointing)
          b.emit({ _tag: "TaskUpdated", taskId: task.id, set: { checkpointing: false } });
        park(b, b.task(task.id), EDITED_AFTER_CHECK);
        return;
      }
      if (saved._tag === "park" && purpose !== "land-now") {
        if (task.checkpointing)
          b.emit({ _tag: "TaskUpdated", taskId: task.id, set: { checkpointing: false } });
        park(b, b.task(task.id), saved.detail);
        return;
      }
      // The merge it asks for is still the one its conflicts left open: nothing new to merge.
      if (saved._tag === "rework" && task.state === "merging" && task.leaving !== true) {
        if (task.checkpointing)
          b.emit({ _tag: "TaskUpdated", taskId: task.id, set: { checkpointing: false } });
        step(b, b.task(task.id), { type: "conflict-left" }, conflictMet(saved.paths));
        return;
      }
      if ("tip" in saved && saved.tip !== undefined) {
        const now = committedAt(b, task, saved.tip);
        // Changed after its report, by a turn that was no work on it: its check ran on another
        // version, so it merges and checks again (`turnEnded` asks the merge).
        if (
          now.version?.number !== task.version?.number &&
          (now.state === "checking" || BUILT_STATES.has(now.state))
        ) {
          step(b, now, { type: "read-afresh" }, { wait: null });
        }
      }
      if (purpose === "land-now") {
        if (saved._tag !== "committed" && saved._tag !== "unchanged") {
          b.emit({ _tag: "TaskUpdated", taskId: task.id, set: { pressedLand: null } });
          b.emit({
            _tag: "ErrorNoted",
            text: `Piece ${task.number}'s copy could not be committed (${saved._tag})`,
            about: `task:${task.id}`,
          });
          return;
        }
        const merging = step(b, task, { type: "land-now" }, { wait: null, midway: null });
        if (merging !== undefined) mergeIn(b, merging);
        return;
      }
      turnEnded(b, task, ending);
      return;
    }
    case "crew.mergeIn": {
      if (member === undefined || task === undefined || task.state !== "merging") return;
      const merged = valueOf("crew.mergeIn", value);
      switch (merged._tag) {
        case "merged":
        case "current": {
          b.emit({
            _tag: "CrewmateUpdated",
            handle: member.handle,
            set: statsSet(merged.stats, member),
          });
          committedAt(b, task, merged.tip ?? null, merged.onto);
          if (takingLanded(task)) {
            return tookLanded(b, task, member, takenLandedWords(merged, member.setup));
          }
          if (member.check === null || member.host === null) {
            const clean = step(b, task, { type: "merge-clean" }, { wait: null });
            if (clean !== undefined) checkPassed(b, clean);
            return;
          }
          step(
            b,
            task,
            { type: "merge-clean" },
            {
              wait: null,
              check: { state: "running", output: "" },
            },
          );
          b.effect(
            {
              kind: "crew.check",
              handle: member.handle,
              taskId: task.id,
              attempt: task.counters.attempt,
              command: member.check,
              setup:
                merged._tag === "merged" && merged.lockfileChanged === true ? member.setup : null,
              host: member.host,
              tip: b.task(task.id).version?.tip ?? null,
              ...laneEnvironmentOf(b.state, member),
            },
            member.handle,
            { handle: member.handle, taskId: task.id, attempt: task.counters.attempt },
          );
          return;
        }
        case "conflict":
          step(b, task, { type: "merge-conflict" }, conflictMet(merged.paths));
          return;
        case "unrelated":
          step(b, task, { type: "merge-empty-base" });
          return;
        case "frozen":
          b.emit({
            _tag: "ErrorNoted",
            text: `${member.host} is redeploying; piece ${task.number} merges when it is back.`,
            about: `task:${task.id}`,
          });
          return;
        case "lane-missing":
          if (member.lane !== null) {
            b.emit({
              _tag: "CrewmateUpdated",
              handle: member.handle,
              set: { lane: { ...member.lane, state: "missing" } },
            });
          }
          park(b, task, "its copy of the code is missing");
          return;
        case "uncommitted":
          park(b, task, "its copy has work the engine did not commit");
          return;
        case "unknown-tip":
          park(b, task, CHANGED_OUTSIDE_WORDS.copy);
          return;
      }
      return;
    }
    case "crew.check": {
      if (task === undefined) return;
      // A message sent it back to work meanwhile: the verdict is on a tree that will not land.
      if (task.state !== "checking") {
        if (task.state === "merging") mergeIn(b, task);
        return;
      }
      const checked = valueOf("crew.check", value);
      switch (checked._tag) {
        case "passed":
          checkPassed(b, task, {
            check: { state: "passed", output: checked.tail },
          });
          return;
        case "failed":
          step(
            b,
            task,
            { type: "check-failed" },
            {
              check: { state: "failed", output: checked.tail },
              wait: { on: "check-failed", reason: "the check failed", paths: [] },
            },
          );
          return;
        case "timed-out":
          step(
            b,
            task,
            { type: "park", reason: "the check timed out" },
            { check: { state: "failed", output: endedWith(checked.tail, TIMED_OUT) } },
          );
          return;
        case "killed":
          // Its exit does not say who sent the signal, unless the kernel killed for memory meanwhile:
          // the piece stops, its check holding what it printed and the signal, for whoever decides
          // how it goes on.
          step(
            b,
            task,
            {
              type: "park",
              reason:
                checked.oom === true
                  ? "the container ran out of memory during its check"
                  : "a signal killed its check",
            },
            {
              check: {
                state: "failed",
                output: endedWith(
                  checked.tail,
                  endedBySignal(checked.signal, checked.oom === true),
                ),
              },
            },
          );
          return;
        case "out-of-heap":
          step(
            b,
            task,
            {
              type: "park",
              reason:
                checked.heap === null
                  ? "its check ran out of memory"
                  : `its check needs more memory than the service's ${checked.heap.serviceGb} GB`,
            },
            {
              check: {
                state: "failed",
                output: endedWith(checked.tail, endedOutOfHeap(checked.heap)),
              },
            },
          );
          return;
        case "setup-failed":
          // The check's command never ran: Continue runs it again from its setup.
          parkToGoOn(b, effectId, pending, task, "its setup failed", {
            kind: "check",
            stage: "setting-up",
            confirmedStage: "setting-up",
          });
          return;
        case "lane-missing":
          park(b, task, "its copy of the code is missing");
          return;
        case "moved":
          park(b, task, CHANGED_OUTSIDE_WORDS.copy);
          return;
      }
      return;
    }
    case "crew.land":
      return landSettled(b, effectId, member, task, valueOf("crew.land", value));
    case "crew.claim.read":
      return claimRead(b, pending, valueOf("crew.claim.read", value));
    case "crew.app.run":
    case "crew.app.stop": {
      // Its app only: what it says of a start that failed is the app's, never its piece's.
      const app = valueOf("crew.app.run", value);
      if (member !== undefined) {
        b.emit({
          _tag: "CrewmateUpdated",
          handle: member.handle,
          set: { app: app.state, appFailure: app.failure ?? null },
        });
      }
      return;
    }
    case "crew.app.probe": {
      // What runs on the crew port from the copy, whoever started it: the app's state is true.
      const app = valueOf("crew.app.probe", value);
      if (member !== undefined && member.app !== app.state) {
        b.emit({ _tag: "CrewmateUpdated", handle: member.handle, set: { app: app.state } });
      }
      return;
    }
    case "crew.deploy.poll": {
      const host = pending.host!;
      const record = b.state.hosts[host];
      // A read that was in flight when the recovery began must not hold the host it let go.
      if (record?.frozenSince == null || recovering(b, host)) return;
      const phase = valueOf("crew.deploy.poll", value).phase;
      // One more read asked meanwhile saw what this one could not: it decides.
      if (phase === "ended") return reading(b, host) ? undefined : recover(b, host);
      const unknownSince = phase === "unreadable" ? (record.unknownSince ?? b.now) : null;
      if (unknownSince !== (record.unknownSince ?? null)) {
        b.emit({ _tag: "HostUpdated", host, set: { unknownSince } });
      }
      const words = frozenWords(host, phase);
      if (b.state.lastError?.text !== words) {
        b.emit({ _tag: "ErrorNoted", text: words, about: `host:${host}` });
      }
      const offered = b.state.attention.some((row) => row.id === `deploy-unreadable:${host}`);
      if (unknownSince === null) {
        b.cancel("thaw-offer", host, "its redeploy reads again");
        if (offered) b.emit({ _tag: "AttentionCleared", id: `deploy-unreadable:${host}` });
      } else if (!offered) {
        // Unreadable for long enough, the person is offered to say it ended.
        b.arm("thaw-offer", host, unknownSince + timingOf(b.state).thawOfferMs, {
          kind: "engine",
        });
      }
      return;
    }
    case "crew.recover": {
      const recovered = valueOf("crew.recover", value);
      setupsFailed(b, recovered.setupsFailed ?? [], recovered.lost);
      return copiesBack(b, pending.host!, recovered.lost, recovered.losses ?? []);
    }
    case "crew.taskProgress":
    case "crew.host.freeze":
      return;
    case "crew.sweep": {
      const swept = valueOf("crew.sweep", value);
      if (member === undefined) return;
      b.emit({
        _tag: "CrewmateUpdated",
        handle: member.handle,
        set: statsSet(swept.stats, member),
      });
      return sweptCopy(b, b.state.members[member.handle]!, swept.copy);
    }
    default:
      return;
  }
};

/**
 * What a restart left in a copy: saved work is said in its crewmate's chat, edits on a copy its
 * check passed stop its task, and a copy gone is brought back.
 */
const sweptCopy = (
  b: Builder,
  member: MemberRecord,
  copy: CrewEffectValues["crew.sweep"]["copy"],
): void => {
  if (copy?._tag === "unread") return copyUnread(b, member, copy.cause);
  // No answer about this copy is no read of it.
  if (copy === undefined) return;
  const unread = copyUnreadRowId(member.handle);
  if (b.state.attention.some((row) => row.id === unread)) {
    b.emit({ _tag: "AttentionCleared", id: unread });
  }
  switch (copy._tag) {
    case "committed":
      if (copy.paths.length > 0) {
        seam(b, member, {
          seam: "swept",
          branch: laneBranch({ crew: crewIdOfOwner(b.state.ownerId), handle: member.handle }),
          commit: copy.commit,
          paths: copy.paths,
        });
      }
      return;
    case "held": {
      const open = openTaskOf(b.state, member.handle);
      if (open !== undefined && CHECKED_STATES.has(open.state)) {
        park(b, open, EDITED_AFTER_CHECK);
      }
      return;
    }
    case "missing":
      if (member.lane !== null) {
        b.emit({
          _tag: "CrewmateUpdated",
          handle: member.handle,
          set: { lane: { ...member.lane, state: "missing" } },
        });
      }
      // A frozen host's own recovery, once its deploy ends, brings the copy back.
      if (member.host !== null && !hostFrozen(b.state, member.host)) recover(b, member.host);
      return;
    default:
      return;
  }
};

/**
 * The crew can't read a copy: one row says so and why, however many reads ask, until a read
 * answers or the copy is gone (`evolve`).
 */
const copyUnread = (b: Builder, member: MemberRecord, cause: CopyUnreadCause): void => {
  const id = copyUnreadRowId(member.handle);
  const text = copyUnreadWords(member.host, cause);
  if (b.state.attention.some((row) => row.id === id && row.text === text)) return;
  b.emit({
    _tag: "AttentionRaised",
    row: { id, handle: member.handle, taskId: null, at: b.now, text },
  });
};

/**
 * A crewmate's copy stays though they left the crew: one row names it and what only it holds, and
 * its *Drop* lets it go. The crew's note says it too, for a page that lists no kept copies. A handle seated again has that copy for its own, so nothing is left over.
 */
const copyKept = (
  b: Builder,
  pending: PendingEffect,
  answer: Extract<
    CrewEffectValues["crew.lane.remove"],
    { _tag: "lease-kept" | "unlanded-commits" }
  >,
): void => {
  const { handle, payload } = pending;
  if (payload.kind !== "crew.lane.remove" || handle === null) return;
  if (b.state.members[handle] !== undefined) return;
  const [files, commits] =
    answer._tag === "unlanded-commits"
      ? [answer.files, answer.commits]
      : [answer.unsaved?.names, answer.unsaved?.commits];
  const displayName = payload.displayName ?? handle;
  const on = pending.host === null ? "" : ` on ${pending.host}`;
  b.emit({
    _tag: "ErrorNoted",
    text:
      answer._tag === "unlanded-commits"
        ? answer.commits === null
          ? copyUnknownWords(displayName)
          : `@${handle}'s copy kept: it has work not landed`
        : `@${handle}'s copy${on} stays: ${leaseKeptWords(answer.unsaved)}`,
    about: "crew",
  });
  noteKeptCopy(b, handle, {
    displayName,
    host: pending.host ?? payload.host ?? null,
    ...(payload.lease === undefined ? {} : { leaseId: payload.lease.id }),
    ...(payload.pool === undefined ? {} : { pool: payload.pool }),
    files: files ?? null,
    commits: commits === undefined ? 0 : commits,
  });
};

/** A first run that began tells its lead the goal now. */
const goalOnceBegun = (b: Builder, begun: StartingRun | undefined): void => {
  if (begun?.goal != null && b.state.members[begun.goal.handle] !== undefined) {
    tellGoal(b, begun.goal, begun.as);
  }
};

/**
 * A pool writer's copy given back, or not: gone, the writer holds none, and a run that started
 * meanwhile asks for one again; refused, the copy stays held, `kept` and said on the crew, or
 * straight back at work where a run started meanwhile. Returns a run that began on it.
 */
const copyReleased = (
  b: Builder,
  effectId: EffectId,
  pending: PendingEffect,
  member: MemberRecord,
  answer: CrewEffectValues["crew.copy.release"],
): StartingRun | undefined => {
  const asked = pending.payload;
  const lane = member.lane;
  if (
    asked.kind !== "crew.copy.release" ||
    lane?.state !== "releasing" ||
    member.host !== asked.host ||
    member.leaseId !== (asked.lease?.id ?? null)
  )
    return;
  const run = b.state.run;
  const owed = run?.reportOwed;
  const copy = owed?.copies.find((item) => item.ref === effectId);
  if (owed && copy) {
    const words = returnWords(copy.name, copy.handle, answer);
    const copies = owed.copies.map((item) => (item === copy ? { ...copy, answer: words } : item));
    b.emit({ _tag: "RunUpdated", set: { reportOwed: { ...owed, copies } } });
  }
  const atWork = isAtWork(b.state);
  if (answer._tag === "removed" || answer._tag === "lease-ended") {
    b.emit({ _tag: "CopyGivenBack", handle: member.handle });
    if (atWork) acquireCopy(b, b.state.members[member.handle]!);
    return undefined;
  }
  const why =
    answer._tag === "lease-kept" ? leaseKeptWords(answer.unsaved) : "it holds work not landed yet.";
  const text = `@${member.handle} keeps its copy of the code: ${why}`;
  if (!copy) b.emit({ _tag: "ErrorNoted", text, about: `copy:${member.handle}` });
  if (atWork) {
    b.emit({
      _tag: "CrewmateUpdated",
      handle: member.handle,
      set: { lane: { ...lane, state: "ready", detail: null } },
    });
    return copySettledWhileStarting(b, b.state.members[member.handle]!);
  }
  const retained =
    run && (copy || lane.retained?.run === run.id) && member.leaseId
      ? { run: run.id, ref: effectId, host: member.host, leaseId: member.leaseId }
      : null;
  b.emit({
    _tag: "CrewmateUpdated",
    handle: member.handle,
    set: { lane: { ...lane, retained, state: "kept", detail: null } },
  });
  return undefined;
};

/**
 * Why a copy's lease stays, in plain words: the work only it holds, its files by name, or that it
 * could not be given back now. zcp's own words stay with the effect.
 */
const leaseKeptWords = (
  unsaved: Extract<CrewEffectValues["crew.lane.remove"], { _tag: "lease-kept" }>["unsaved"],
): string => {
  if (unsaved === undefined) return "it couldn't be given back just now.";
  const named = unsaved.names?.slice(0, 3) ?? [];
  const more = unsaved.files - named.length;
  const work = [
    ...named,
    ...(more === 0
      ? []
      : [named.length > 0 ? `${more} more` : `${more} file${more === 1 ? "" : "s"}`]),
    ...(unsaved.commits === 0 || unsaved.commits === null
      ? []
      : [`${unsaved.commits} commit${unsaved.commits === 1 ? "" : "s"}`]),
  ];
  return work.length === 0
    ? "it holds work saved nowhere else."
    : `it holds work saved nowhere else (${work.join(", ")}).`;
};

/**
 * What an effect that failed for good, with no step of a task's way waiting on it, did not do, as
 * its row on Needs you says it under the crewmate's name.
 */
const FAILED_WORDS: Readonly<Partial<Record<string, string>>> = {
  "crew.lane.create": "Its own copy of the code couldn't be made.",
  "crew.lane.reset": "Its own copy of the code couldn't be made ready for its piece.",
  "crew.lane.keep": "Its piece's work couldn't be put aside.",
  "crew.checkpoint": "Its work couldn't be saved.",
  "crew.mergeIn": "The newest code couldn't be merged into its copy.",
  "crew.check": "Its check couldn't run.",
  "crew.land": "Its piece couldn't be added to the code.",
  "crew.app.run": "Its app couldn't be started.",
  "crew.app.stop": "Its app couldn't be stopped.",
  "crew.app.probe": "Whether its app runs couldn't be read.",
  "crew.deploy.poll": "Whether a deploy still runs on its service couldn't be read.",
  "crew.recover": "The copies on its service couldn't be brought back after a deploy.",
  "crew.host.freeze": "Its service couldn't be held still for a deploy.",
};

/**
 * An effect that failed for good: the work it held let go, and a row on Needs you. A task that
 * waited on it on its way stops, and its stopped row continues it from that step.
 *
 * Its rows say what did not happen in plain words. Why it failed (a shell's or git's own words)
 * stays with the effect, in its row's outcome and the last error of each retry, for diagnosis: a
 * person reads none of it.
 */
const failedForGood = (
  b: Builder,
  effectId: EffectId,
  pending: PendingEffect,
  reason: string,
): void => {
  if (pending.kind === "crew.claim.read") return claimReadFailed(b, pending);
  if (pending.payload.kind === "crew.taskProgress") return taskWordFailed(b, pending.payload);
  const member = pending.handle === null ? undefined : b.state.members[pending.handle];
  const asked = pending.payload;
  const delivery = b.state.deliveries[effectId];
  // A steer its turn no longer took is no failure: the crew decides now what its words do.
  if (
    asked.kind === "crew.deliver" &&
    asked.command._tag === "Send" &&
    asked.command.steer !== undefined &&
    member !== undefined &&
    delivery?.text != null
  ) {
    b.emit({ _tag: "DeliveryClosed", effectId });
    return steerRefused(b, member, { ...delivery, text: delivery.text });
  }
  if (questionUndelivered(b, effectId, pending)) return;
  if (pending.kind === "crew.copy.acquire" && member !== undefined) {
    // No words of its own: its row says its copy isn't set up, and Rebuild copy asks again.
    return goalOnceBegun(b, copyAcquired(b, member, { _tag: "failed", detail: "" }));
  }
  if (pending.kind === "crew.copy.release" && member !== undefined) {
    return goalOnceBegun(
      b,
      copyReleased(b, effectId, pending, member, { _tag: "lease-kept", reason: "failed" }),
    );
  }
  if (pending.kind === "crew.lane.remove") {
    return copyKept(b, pending, { _tag: "lease-kept", reason: "failed" });
  }
  if (pending.kind === "crew.sweep") {
    return member === undefined ? undefined : copyUnread(b, member, "failed");
  }
  if (draftEffectFailed(b, pending)) return;
  if (pending.kind === "crew.app.run" && member !== undefined) {
    // The app says it too, where the press that asked for it reads why (Try it).
    b.emit({
      _tag: "CrewmateUpdated",
      handle: member.handle,
      set: { appFailure: "every try to start it failed" },
    });
  }
  const task = pending.taskId === null ? undefined : b.state.tasks[pending.taskId];
  if (pending.kind === "crew.deliver") b.emit({ _tag: "DeliveryClosed", effectId });
  if (delivery !== undefined && member !== undefined)
    keepAlong(b, member.handle, delivery, runOn(b.state) === undefined);
  if (task?.starting != null) {
    b.emit({ _tag: "TaskUpdated", taskId: task.id, set: { starting: null } });
  }
  if (task?.checkpointing === true) {
    b.emit({ _tag: "TaskUpdated", taskId: task.id, set: { checkpointing: false } });
  }
  // Nothing else moves a task on from the step of its way this effect was: it stops, and goes on
  // from that step once the person continues it.
  const onItsWay = task === undefined ? undefined : stepOfItsWay(pending.kind, task, reason);
  if (task !== undefined && onItsWay !== undefined) {
    const { words, ...facts } = onItsWay;
    parkToGoOn(b, effectId, pending, b.task(task.id), words, facts);
    return;
  }
  b.emit({
    _tag: "AttentionRaised",
    row: {
      id: effectId,
      handle: pending.handle,
      taskId: pending.taskId,
      at: b.now,
      ...(pending.kind === "crew.deliver"
        ? deliveryFailed(pending)
        : { text: FAILED_WORDS[pending.kind] ?? "What the crew was doing for it didn't finish." }),
    },
  });
};

/**
 * A question whose Mate's conversation never took it (one archived or gone) waits for no Mate: a
 * piece's goes the lead's and then the person's way, the lead's own is the person's.
 */
const questionUndelivered = (b: Builder, effectId: EffectId, pending: PendingEffect): boolean => {
  const asked = pending.payload;
  if (asked.kind !== "crew.deliver" || asked.handle !== null || asked.command._tag !== "Send")
    return false;
  const card = asked.command.card;
  if (card?.kind !== "question") return false;
  if (card.taskId !== null) {
    const task = b.state.tasks[card.taskId];
    if (task?.state !== "blocked" || task.report?.needs !== "mate") return false;
    const { needs: _mate, ...report } = task.report;
    b.emit({ _tag: "DeliveryClosed", effectId });
    b.emit({ _tag: "TaskUpdated", taskId: task.id, set: { report } });
    // The lead had it already and sent it to the Mate: the person is the one left to ask.
    const key = questionKey(task);
    if (wokenFor(b.state, key))
      b.emit({
        _tag: "LeadUpdated",
        set: { escalated: { ...b.state.lead.escalated, [key]: true } },
      });
    return true;
  }
  const lead = card.links.find((link) => link.kind === "crewmate")?.handle;
  if (lead === undefined || b.state.members[lead]?.kind !== "lead") return false;
  b.emit({ _tag: "DeliveryClosed", effectId });
  b.emit({
    _tag: "LeadUpdated",
    set: { questions: { ...b.state.lead.questions, [lead]: { text: card.why, at: b.now } } },
  });
  return true;
};

type StepFacts = Pick<OperationFacts, "kind" | "stage" | "confirmedStage">;

/**
 * A builder's ask for the code landed meanwhile, answered with it in its copy and no check: its
 * piece is back at work, and its builder goes on as a carry-on does (`carryOn`), told what its copy
 * took in. It goes at once while its run runs, or for a piece of no run as that piece's own, and
 * once a paused run resumes; a piece whose run ended meanwhile stands stopped mid-way, as its turn
 * would, for the next run to take up.
 */
const tookLanded = (b: Builder, task: TaskRecord, member: MemberRecord, why: string): void => {
  const back = step(b, task, { type: "landed-taken" }, { takeLanded: null });
  if (back === undefined) return;
  const on = runOn(b.state) !== undefined;
  if (!on && back.runId !== null) {
    const ended = midwayEnding(b.state, { kind: "stopped" });
    b.emit({
      _tag: "TaskUpdated",
      taskId: back.id,
      set: { midway: { since: b.now, why: ended.detail, ending: ended.ending } },
    });
    return;
  }
  const owed = b.state.members[member.handle]?.carryOn ?? null;
  b.emit({
    _tag: "CrewmateUpdated",
    handle: member.handle,
    set: { carryOn: { why, as: owed?.as ?? (on ? null : dispatchPrincipal(b.state, back)) } },
  });
};

const landingFailureWords = (reason: string): string => {
  const warning = /(?:^|: )warning: ignoring broken ref refs\/heads\/([\p{L}\p{N}._+/-]{1,255})$/mu;
  const branch = warning.exec(reason)?.[1];
  if (
    !branch ||
    branch.startsWith("-") ||
    branch.endsWith(".") ||
    branch.includes("..") ||
    branch.split("/").some((part) => !part || part.startsWith(".") || part.endsWith(".lock"))
  ) {
    return "its landing failed";
  }
  return `it couldn't land because the Git branch ${branch} is damaged. Ask the Mate to repair it, then press Continue`;
};

/**
 * The step of a task's way (save, merge-in, check, landing) an effect is, while the task stands
 * waiting on it: its operation's facts and the words its stop says. `undefined`: no task waits on it.
 */
const stepOfItsWay = (
  kind: PendingEffect["kind"],
  task: TaskRecord,
  reason: string,
): (StepFacts & { readonly words: string }) | undefined => {
  switch (kind) {
    case "crew.checkpoint":
      // A turn's end saves its work before its task goes on; Land now's save stops nothing.
      return task.checkpointing && (task.state === "working" || task.state === "merging")
        ? {
            kind: "checkpoint",
            stage: "committing",
            confirmedStage: "working",
            words: "its work could not be preserved",
          }
        : undefined;
    case "crew.mergeIn":
      return task.state === "merging"
        ? {
            kind: "landing",
            stage: "merging",
            confirmedStage: "committing",
            words: "its merge failed",
          }
        : undefined;
    case "crew.check":
      return task.state === "checking"
        ? {
            kind: "check",
            stage: "checking",
            confirmedStage: "merging",
            words: "its check could not run",
          }
        : undefined;
    case "crew.land":
      return task.state === "landing"
        ? {
            kind: "landing",
            stage: "landing",
            confirmedStage: "checking",
            words: landingFailureWords(reason),
          }
        : undefined;
    default:
      return undefined;
  }
};

/**
 * Stops a task whose step `pending` was could not go on, in `words`; *Continue* on its stopped row
 * takes it back to the state it stood in and asks that step again, as it was asked.
 */
const parkToGoOn = (
  b: Builder,
  effectId: EffectId,
  pending: PendingEffect,
  task: TaskRecord,
  words: string,
  facts: StepFacts,
): void => {
  if (step(b, task, { type: "park", reason: words }) === undefined) return;
  b.emit({
    _tag: "AttentionRaised",
    row: {
      id: effectId,
      handle: task.owner,
      taskId: task.id,
      text: words,
      at: b.now,
      operation: {
        ...facts,
        status: "failed",
        resumeState: task.state,
        startedBy: userOf(dispatchPrincipal(b.state, task)),
        attempt: task.counters.attempt,
        // Its stopped task's row is where the person continues it.
        row: false,
        redo: pending.payload as CrewEffectPayload,
      },
    },
  });
};

/**
 * A delivery's row, in words instead of its failure's (`crewDeliveryFailed`), which stay with the
 * effect. *Try again* sends again only what the crew sent to no crewmate and can go again: a run's
 * report, a hold's release. A hold is never sent again, as the crew may have started since, and a
 * crewmate's chat is where its person writes to it.
 */
const deliveryFailed = (pending: PendingEffect): Pick<AttentionRecord, "text" | "redeliver"> => {
  const delivery = pending.payload as Extract<CrewEffectPayload, { kind: "crew.deliver" }>;
  const named = isConversationId(delivery.conversationId);
  const again =
    named &&
    delivery.handle === null &&
    (isRunReport(pending) || (delivery.command._tag === "Hold" && !delivery.command.held));
  return {
    text: crewDeliveryFailed({ handle: delivery.handle, named, command: delivery.command }),
    ...(again ? { redeliver: delivery } : {}),
  };
};

const landSettled = (
  b: Builder,
  _effectId: EffectId,
  member: MemberRecord | undefined,
  task: TaskRecord | undefined,
  outcome: CrewEffectValues["crew.land"],
): void => {
  if (member === undefined || task === undefined || task.state !== "landing") return;
  const held = (words: string) => b.emit({ _tag: "LandingHeld", taskId: task.id, words });
  switch (outcome._tag) {
    case "landed":
    case "already-landed": {
      b.emit({
        _tag: "CrewmateUpdated",
        handle: member.handle,
        set: statsSet(outcome.stats, member),
      });
      const done = step(
        b,
        task,
        { type: outcome._tag === "landed" ? "fast-forward" : "trailer-found" },
        {
          landedCommit: outcome.commit,
          landedHost: member.host,
          landedAt: b.now,
          wait: null,
          pressedLand: null,
        },
      );
      if (done !== undefined) {
        seam(b, member, {
          seam: "landed",
          taskId: done.id,
          number: done.number,
          commit: outcome.commit,
        });
        handToMate(b, done, member);
        reportLateLanding(b, done);
        // Pieces under way on the same dev service take this code in at their report.
        if (member.pool === null) {
          tellLanded(b, [done], (other) => other.pool === null && other.host === member.host);
        }
        wakeWaiters(b, done, member);
      }
      return;
    }
    case "nothing":
      return closeWithNothing(b, task, member);
    case "head-moved":
    case "not-fast-forward": {
      held(
        outcome._tag === "head-moved"
          ? "your tree moved since its check; it merges again"
          : "your tree moved during the landing; it merges again",
      );
      const moved = step(b, task, { type: outcome._tag });
      if (moved?.state === "merging") mergeIn(b, moved);
      return;
    }
    case "dirty-tree":
    case "untracked-in-way":
      held(
        `your tree has ${outcome._tag === "dirty-tree" ? "uncommitted edits" : "untracked files"} in its way: ${outcome.paths.join(", ")}`,
      );
      step(
        b,
        task,
        { type: outcome._tag },
        {
          wait: { on: "your-tree", reason: null, paths: outcome.paths },
          pressedLand: null,
        },
      );
      return;
    case "index-lock":
      held(INDEX_LOCK);
      step(b, task, { type: "index-lock" });
      b.emit({
        _tag: "ErrorNoted",
        text: `Piece ${task.number} waits to land: ${INDEX_LOCK}`,
        about: `task:${task.id}`,
      });
      return;
    case "missing-object": {
      held("an object the landing needs was missing; it lands again");
      const retried = task.landRetriedAttempt === task.counters.attempt;
      step(
        b,
        task,
        { type: "missing-object", retried },
        {
          landRetriedAttempt: task.counters.attempt,
        },
      );
      return;
    }
    case "disk-full":
      step(b, task, { type: "disk-full" });
      return;
    case "park":
      park(b, task, outcome.detail);
      return;
    case "uncommitted":
      park(b, task, EDITED_AFTER_CHECK);
      return;
    case "unchecked":
      park(b, task, MOVED_AFTER_CHECK);
      return;
    case "frozen":
    case "lane-missing":
    case "unknown-tip":
      park(b, task, `its copy could not land (${outcome._tag})`);
      return;
  }
};
