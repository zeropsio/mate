/**
 * The crew decider's working step (`Builder`, `Rejected`), whose name the engine acts in, a task's machine step and park, and the reads every family of the crew's rules shares.
 *
 * @module crew/engine/decide.step
 */
import {
  CREW_FINISHED_TASK_STATES,
  type ConversationId,
  type CrewRefusalAbout,
  type CrewRefusalReason,
  type EffectId,
  effectId as deriveEffectId,
  type Principal,
  recordedPersonId,
  wakeId as deriveWakeId,
  type ChatAttachment,
} from "@t3tools/contracts";
import { askerOf } from "../../../engine/MateEngine.ts";
import { TASK_START, taskTransition, type TaskEvent } from "../crewMachines.ts";
import {
  CREW_EFFECT_KINDS,
  type CrewEffectDraft,
  type TaskProgressPayload,
  type CrewEffectPayload,
  type CrewEnvelope,
  type LaneEnvironment,
  type LaneStatsValue,
  taskAssignment,
  type TaskRefs,
  type ToolReply,
} from "./command.ts";
import { stampCrewEvents, type CrewEventDraft, type TaskPatch } from "./events.ts";
import { livePhase, runMove, runPhase, type RunChange } from "./runPhase.ts";
import { evolveCrew } from "./evolve.ts";
import {
  copyBusy,
  runElapsedMs,
  runningRun,
  runOn,
  type CrewState,
  type MemberRecord,
  type PendingEffect,
  type PendingExtras,
  type RunRecord,
  type TaskRecord,
} from "./state.ts";

/** What a press is told about a landing while the copy shows on dev. */
export const ON_DEV = "its copy shows on dev; take it back to your tree first";

export const ROTATED_TOO_OFTEN = "its conversation outgrew its context too often";
export const NEVER_RESUMED = "its agent could not resume its conversation, twice";

/** The board's words for the machine's own reasons to park; the crew's are words already. */
const PARK_WORDS: Readonly<Record<string, string>> = {
  "failed-rounds": "three times in a row it left conflicts unsolved or its check failed",
  remerges: "the code it goes into kept changing while it landed",
  rotations: ROTATED_TOO_OFTEN,
  infrastructure: "its turn broke off twice",
  "empty-merge-base": "your tree's history was rewritten",
  "disk-full": "the service's disk is full",
  "missing-object": "an object its landing needs is missing, twice",
};

export const INDEX_LOCK = "another git process holds your tree's index; try again";

/** What a press to a crewmate busy in its copy is told. */
export const busyWords = (handle: string): string =>
  `@${handle} is busy with its copy of the code; try again in a moment`;

export class Rejected {
  readonly reason: CrewRefusalReason;
  readonly detail: string | null;
  readonly about: CrewRefusalAbout | undefined;
  constructor(reason: CrewRefusalReason, detail: string | null = null, about?: CrewRefusalAbout) {
    this.reason = reason;
    this.detail = detail;
    this.about = about;
  }
}

export const wrongState = (detail: string, what?: CrewRefusalAbout["what"]): Rejected =>
  new Rejected("wrong-state", detail, what === undefined ? undefined : { what });

type OrdinaryEvent =
  | Exclude<
      CrewEventDraft,
      { _tag: "RunUpdated" | "RunStartUpdated" | "UpNextUpdated" | "RunStarted" }
    >
  | {
      _tag: "RunUpdated";
      set: Partial<Omit<RunRecord, "id" | "state" | "handBack">> & {
        state?: never;
        handBack?: never;
      };
    };

/** The working step: each emitted event is folded at once, so later rules read the new state. */
export class Builder {
  state: CrewState;
  private readonly drafts: Array<CrewEventDraft> = [];
  get events(): ReadonlyArray<CrewEventDraft> {
    return this.drafts;
  }
  readonly effects: Array<CrewEffectDraft> = [];
  reply: ToolReply | undefined;
  report?: Pick<NonNullable<RunRecord["reportOwed"]>, "to" | "sent" | "principal">;
  readonly taskIds: Array<string> = [];

  readonly envelope: CrewEnvelope;
  readonly now: number;

  constructor(state: CrewState, envelope: CrewEnvelope, now: number) {
    this.state = state;
    this.envelope = envelope;
    this.now = now;
  }

  emit(draft: OrdinaryEvent): void {
    this.record(draft);
  }

  move(change: RunChange) {
    const from = runPhase(this.state);
    const to = runMove(from, change);
    const { run } = this.state;
    if (to === "refused") {
      if (change.type === "dropNext") throw wrongState("the crew has no such task up next");
      if (change.type === "retryStart") throw wrongState("the crew's start waits on no copy");
      throw wrongState(`the run is ${runOn(this.state)?.state ?? "none"}`);
    }
    if (to === "late") return to;
    if (from === "up-next") this.record({ _tag: "UpNextUpdated", upNext: null });
    switch (change.type) {
      case "dropNext":
        break;
      case "start":
      case "turnFree":
      case "copiesReady":
        if ("upNext" in change) this.record({ _tag: "UpNextUpdated", upNext: change.upNext });
        else if ("starting" in change) {
          if (to === "running")
            this.record({
              _tag: "RunStarted",
              run: { ...change.starting.run, startedAt: this.now },
            });
          else this.record({ _tag: "RunStartUpdated", starting: change.starting });
        }
        break;
      case "startBlocked":
        this.record({ _tag: "RunStartUpdated", starting: change.held ? change.starting : null });
        break;
      case "retryStart": {
        const { held: _held, ...starting } = this.state.starting!;
        this.record({ _tag: "RunStartUpdated", starting });
        break;
      }
      case "pause":
        this.record({
          _tag: "RunUpdated",
          set: {
            state: "paused",
            reason: change.reason,
            reasonDetail: change.detail,
            keptMs: runElapsedMs(run!, this.now),
            since: null,
            pausedAt: this.now,
          },
        });
        break;
      case "resume":
        this.record({
          _tag: "RunUpdated",
          set: {
            state: "running",
            reason: null,
            reasonDetail: null,
            pausedAt: null,
            options: change.options,
          },
        });
        break;
      case "handBackFailed":
        if (from === "starting") this.record({ _tag: "RunStartUpdated", starting: null });
        else if (to !== "stay") this.record({ _tag: "RunUpdated", set: { handBack: null } });
        break;
      case "handBackOk":
        if (change.result === "follow") {
          if (from === "starting")
            this.record({ _tag: "RunStartUpdated", starting: change.starting });
          break;
        }
        this.record({
          _tag: "RunUpdated",
          set: {
            handBack: change.result === "partial" ? change.handBack : null,
            ...(change.branch === undefined ? {} : { branch: change.branch }),
          },
        });
        break;
      case "finish":
        if (to === "wrapping-up" && change.push)
          this.record({ _tag: "RunUpdated", set: { handBack: change.handBack } });
        break;
      case "stop":
        if (from === "starting") this.record({ _tag: "RunStartUpdated", starting: null });
        break;
    }
    if (to === "none" && livePhase(from) && run !== null) {
      this.record({
        _tag: "RunUpdated",
        set: {
          state: change.type === "stop" ? "stopped" : "finished",
          keptMs: runElapsedMs(run, this.now),
          since: null,
          ...(change.type === "stop" && run.handBack != null ? { handBack: null } : {}),
        },
      });
    }
    return to;
  }

  private record(draft: CrewEventDraft): void {
    const [event] = stampCrewEvents(
      this.state.headSeq,
      { conversationId: this.state.ownerId, commandId: this.envelope.commandId },
      [draft],
      this.now,
    );
    this.drafts.push(draft);
    this.state = evolveCrew(this.state, event!);
  }

  effect(
    payload: CrewEffectPayload,
    target: string,
    pending: Partial<Omit<PendingEffect, "kind" | "payload">> = {},
    extra: PendingExtras = {},
  ): EffectId {
    const id = deriveEffectId(this.state.ownerId, payload.kind, this.state.effectSeq + 1);
    this.effects.push({
      effectId: id,
      kind: payload.kind,
      lane: `${CREW_EFFECT_KINDS[payload.kind]}/${target}`,
      class: "replay-safe",
      runId: null,
      payload,
    });
    this.emit({
      _tag: "EffectAsked",
      effectId: id,
      pending: {
        kind: payload.kind,
        handle: pending.handle ?? null,
        host: pending.host ?? null,
        taskId: pending.taskId ?? null,
        attempt: pending.attempt ?? null,
        // Object.assign, not a spread: its type is the intersection the state keeps, where a
        // spread of the payload union would widen a field an extra shares (`landed`).
        payload: Object.assign({}, payload, extra),
      },
    });
    return id;
  }

  arm(
    kind: string,
    key: string,
    dueAt: number,
    principal: Principal,
    word?: TaskProgressPayload,
  ): void {
    const wakeId = deriveWakeId(this.state.ownerId, kind, key);
    if (word === undefined && this.state.wakes[wakeId]?.dueAt === dueAt) return;
    this.emit({
      _tag: "WakeArmed",
      wakeId,
      kind,
      dueAt,
      ...(word === undefined ? {} : { word }),
      cron: null,
      principal,
      joins: null,
      text: null,
    });
  }

  cancel(kind: string, key: string, reason: string): void {
    const wakeId = deriveWakeId(this.state.ownerId, kind, key);
    if (this.state.wakes[wakeId] !== undefined) {
      this.emit({ _tag: "WakeCancelled", wakeId, reason });
    }
  }

  task(taskId: string): TaskRecord {
    const task = this.state.tasks[taskId];
    if (task === undefined) throw new Rejected("unknown-task", taskId);
    return task;
  }

  member(handle: string): MemberRecord {
    const member = this.state.members[handle];
    if (member === undefined) throw new Rejected("unknown-crewmate", `@${handle}`);
    return member;
  }
}

export const userOf = (principal: Principal): string =>
  principal.kind === "person"
    ? principal.subject
    : principal.kind === "crew" || principal.kind === "standup"
      ? principal.startedBy
      : "";

/** The engine acting for a person outside their session: named by their user id, never a subject. */
export const crewAs = (run: Pick<RunRecord, "startedBy" | "askedBy">): Principal => ({
  kind: "crew",
  startedBy: recordedPersonId(run.startedBy),
  askedBy: run.askedBy ?? null,
});

export const crewFor = (as: Principal): Principal =>
  crewAs({ startedBy: userOf(as), askedBy: askerOf(as) });

export const withAsker = (as: Principal, askedBy: string | null): Principal =>
  (as.kind === "crew" || as.kind === "person") && askerOf(as) !== askedBy ? { ...as, askedBy } : as;

/** The asker of what the lead does now: no person's while its run has none. */
export const leadAsker = (b: Builder): string | null => {
  const run = runOn(b.state);
  return run !== undefined && run.askedBy == null ? null : askerOf(b.envelope.principal);
};

/** Words of another asker in a piece leave it to nobody; only its person's own words bring it back. */
export const mixAsker = (b: Builder, task: TaskRecord, asker: string | null): void => {
  if (task.askedBy == null || task.askedBy === asker) return;
  b.emit({ _tag: "TaskUpdated", taskId: task.id, set: { askedBy: null } });
};

/**
 * Whose a crew turn is that no press of this moment started: the running run's starter, or
 * without a run the task's creator. Who asked for it is the piece's own, whatever run it is in.
 */
export const dispatchPrincipal = (state: CrewState, task: TaskRecord): Principal => {
  const run = runningRun(state);
  return crewAs({
    startedBy: run?.startedBy ?? task.createdBy ?? state.run?.startedBy ?? "",
    askedBy: (state.tasks[task.id] ?? task).askedBy ?? null,
  });
};

/** `from`: what it waited on as it stopped; a conflict's paths stay with it, still to resolve. */
const parkWait = (reason: string, from: TaskRecord["wait"]) => ({
  on: "triage" as const,
  reason: PARK_WORDS[reason] ?? reason,
  paths: from?.on === "conflict" ? from.paths : [],
});

/**
 * A piece that stops while its check runs, whatever stops it (its copy gone or moved, a press):
 * nothing runs its check any more and no verdict will come, so its check reads that it did not
 * pass, never `running`. A timeout or a kill sets the output the check printed instead.
 * Its next check starts afresh.
 */
const UNFINISHED_CHECK: TaskPatch = { check: { state: "failed", output: "" } };

/**
 * The lead's wakes count from here (`RunRecord.leadWakes`): a piece was done, or a person spoke to
 * the lead or set its run going.
 */
export const countLeadWakesAfresh = (b: Builder): void => {
  if ((b.state.run?.leadWakes ?? 0) > 0) b.emit({ _tag: "RunUpdated", set: { leadWakes: 0 } });
};

/** One step of a task's machine; `undefined` when it is held or the state does not take it. */
export const step = (
  b: Builder,
  task: TaskRecord,
  event: TaskEvent,
  set: TaskPatch = {},
): TaskRecord | undefined => {
  const moved = taskTransition({ state: task.state, counters: task.counters }, event);
  if (moved.kind !== "moved") return undefined;
  b.emit({
    _tag: "TaskStepped",
    taskId: task.id,
    cause: event.type,
    from: task.state,
    to: moved.to,
    counters: moved.counters,
    set: {
      ...(moved.to === "parked" && task.check?.state === "running" ? UNFINISHED_CHECK : {}),
      ...set,
      ...(moved.parked === undefined ? {} : { wait: parkWait(moved.parked, task.wait) }),
      ...(moved.to === "working" ? { started: true } : {}),
    },
  });
  // A stopped task that moves on, by any press: the failed step it could go on from stands no more.
  if (task.state === "parked" && moved.to !== "parked") {
    for (const row of b.state.attention) {
      if (row.taskId === task.id && row.operation?.redo !== undefined) {
        b.emit({ _tag: "AttentionCleared", id: row.id });
      }
    }
  }
  if (moved.to !== "discarded" && CREW_FINISHED_TASK_STATES.has(moved.to)) countLeadWakesAfresh(b);
  return b.state.tasks[task.id];
};

/** A step a press asked for: refused in the machine's words when the task does not take it. */
export const stepOrRefuse = (
  b: Builder,
  task: TaskRecord,
  event: TaskEvent,
  set: TaskPatch = {},
): TaskRecord => {
  const moved = taskTransition({ state: task.state, counters: task.counters }, event);
  if (moved.kind === "held") throw wrongState(moved.reason);
  if (moved.kind === "illegal") throw wrongState(`Piece ${task.number} is ${task.state}`);
  return step(b, task, event, set)!;
};

export const park = (b: Builder, task: TaskRecord, reason: string): void => {
  step(b, task, { type: "park", reason });
};

export const createTask = (
  b: Builder,
  input: {
    readonly owner: string;
    readonly title: string;
    readonly source: TaskRecord["source"];
    readonly createdBy: string | null;
    readonly brief: string;
    readonly doneWhen: string;
    readonly note: string | null;
    readonly dependsOn: ReadonlyArray<string>;
    readonly state?: TaskRecord["state"];
    readonly handTo?: ConversationId | undefined;
    readonly attachments?: ReadonlyArray<ChatAttachment>;
    readonly pressId?: string | undefined;
  },
): TaskRecord => {
  const onRun = runOn(b.state);
  const number = b.state.nextTaskNumber;
  const task: TaskRecord = {
    id: `task-${number}`,
    number,
    title: input.title,
    owner: input.owner,
    state: input.state ?? "queued",
    source: input.source,
    createdBy: input.createdBy === "" ? null : input.createdBy,
    askedBy: input.source === "lead" ? leadAsker(b) : askerOf(b.envelope.principal),
    createdAt: b.now,
    updatedAt: b.now,
    dependsOn: input.dependsOn,
    fresh: false,
    card: { brief: input.brief, doneWhen: input.doneWhen, note: input.note },
    counters: TASK_START,
    started: false,
    wait: null,
    report: null,
    askedAt: null,
    review: null,
    check: null,
    landedCommit: null,
    landedHost: null,
    landedAt: null,
    cantStart: null,
    midway: null,
    starting: null,
    pressedLand: null,
    nudgedAttempt: null,
    landRetriedAttempt: null,
    checkpointing: false,
    runId: onRun?.id ?? null,
    ...(input.handTo === undefined ? {} : { handTo: input.handTo }),
    ...(input.attachments === undefined || input.attachments.length === 0
      ? {}
      : { attachments: input.attachments }),
    ...(input.pressId === undefined ? {} : { pressId: input.pressId }),
  };
  b.emit({ _tag: "TaskCreated", task });
  b.taskIds.push(task.id);
  return task;
};

/** A task's attempts as the board shows them: none before its first start. */
export const attemptsOf = (task: TaskRecord): number => (task.started ? task.counters.attempt : 0);

export const statsSet = (stats: LaneStatsValue | undefined, member: MemberRecord) =>
  stats === undefined || member.lane === null ? {} : { lane: { ...member.lane, stats } };

/** Whether a writer's app runs on its crew port from its copy, whoever started it. */
export const probeApp = (b: Builder, member: MemberRecord): void => {
  if (member.host === null || member.crewPort === null) return;
  b.effect(
    { kind: "crew.app.probe", handle: member.handle, host: member.host, port: member.crewPort },
    member.handle,
    { handle: member.handle },
  );
};

/** A writer's own app stopped, and whatever listens on its crew port from its copy. */
export const stopApp = (b: Builder, member: MemberRecord): void => {
  if (member.host === null) return;
  b.effect(
    { kind: "crew.app.stop", handle: member.handle, host: member.host, port: member.crewPort },
    member.handle,
    { handle: member.handle },
  );
};

/** What a writer's setup, check and app run with: its crew port and the crew home's `env:`. */
export const laneEnvironmentOf = (state: CrewState, member: MemberRecord): LaneEnvironment => ({
  crewPort: member.crewPort,
  env: state.applied?.definition.members.find((spec) => spec.handle === member.handle)?.env ?? {},
});

export const taskRefsOf = (task: TaskRecord): TaskRefs => ({
  assignment: taskAssignment(task),
  run: task.runId,
  attempt: task.counters.attempt,
});

export const requireApplied = (b: Builder) => {
  if (b.state.applied === null) throw new Rejected("no-crew");
  return b.state.applied;
};

export const requireFreeCopy = (b: Builder, handle: string): void => {
  if (copyBusy(b.state, handle)) throw wrongState(busyWords(handle));
};
