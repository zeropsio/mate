/**
 * What goes into a crewmate's one conversation: a delivery, a turn, a new session, a task's first turn and its carry-on, and a turn-end save.
 *
 * @module crew/engine/decide.turns
 */
import type {
  ChatAttachment,
  CrewSessionReason,
  EffectId,
  Principal,
  RunId,
} from "@t3tools/contracts";
import { stintReasonWords } from "../crewCards.ts";
import { BUILT_STATES, CHECKED_STATES } from "../crewMachines.ts";
import { rotationDecision, type RotationMoment, type RotationReason } from "../rotationDecision.ts";
import { carriedCard, landedCard, landedWords, taskCard, type SentCard } from "./cards.ts";
import { type DeliverCommand, taskAssignment } from "./command.ts";
import {
  appAddressOf,
  baseOf,
  opensApp,
  isTurnPurpose,
  membersInOrder,
  usesPort,
  openTaskOf,
  reviewedWorkOf,
  tasksInOrder,
  turnOf,
  type DeliveryPurpose,
  type DeliveryRecord,
  type HeardAnswer,
  type MemberRecord,
  type TaskRecord,
} from "./state.ts";
import {
  NEVER_RESUMED,
  ROTATED_TOO_OFTEN,
  type Builder,
  userOf,
  stepOrRefuse,
  park,
  taskRefsOf,
} from "./decide.step.ts";

/** Why a turn a run's pause stopped goes on when the run does. */
export const RUN_PAUSED = "The run was paused, which stopped your last turn; it goes on now.";

/** Why a task left `working` with no turn running goes on when a run starts. */
export const STOPPED_MIDWAY =
  "Your piece stopped mid-way, with no turn of yours running; the run carries it on now.";
/** Why a turn a restart cut off goes on. */
/** A died turn's carry-on, in V1's words: its agent continues in the copy it left. */
export const RESTART_CUT = "Continue where you stopped. Your edits remain in your copy.";
/** Why a task goes on in a new session after its context overflowed. */
/** Why an overflow's new session carries its task on, as its card says (V1's stint words). */
export const NEW_SESSION = stintReasonWords(
  "context-overflow",
  { brief: 1, job: 1 },
  { brief: 1, job: 1 },
);

/** A rotation's reason as the crewmate's session boundary records it. */
export const SESSION_REASON: Readonly<Record<RotationReason, CrewSessionReason>> = {
  "transcript-missing": "context",
  "resume-failed": "context",
  "context-overflow": "context",
  compactions: "context",
  "second-rework": "task",
  "fresh-task": "task",
  "principal-changed": "task",
  "prompt-changed": "job",
  "login-changed": "login",
  "start-fresh": "cleared",
};

/** A crewmate's turn-end or *Land now* save, with what its copy's guards need to know. */
export const checkpoint = (
  b: Builder,
  member: MemberRecord,
  task: TaskRecord,
  purpose: "turn-end" | "land-now",
  extra: Record<string, unknown> = {},
): void => {
  b.effect(
    {
      kind: "crew.checkpoint",
      handle: member.handle,
      taskId: task.id,
      attempt: task.counters.attempt,
      purpose,
      assignment: taskAssignment(task),
      turn: purpose === "land-now" ? 0 : turnOf(task),
      checked: CHECKED_STATES.has(task.state),
      refTasks: tasksInOrder(b.state)
        .filter((each) => each.started)
        .map(taskRefsOf),
    },
    member.handle,
    { handle: member.handle, taskId: task.id, attempt: task.counters.attempt },
    extra,
  );
};

export const deliver = (
  b: Builder,
  member: MemberRecord,
  command: DeliverCommand,
  record: Pick<DeliveryRecord, "purpose" | "taskId" | "principal" | "text"> &
    Partial<Pick<DeliveryRecord, "card">>,
): EffectId => {
  const effectId = b.effect(
    {
      kind: "crew.deliver",
      conversationId: member.conversationId,
      handle: member.handle,
      command,
      principal: record.principal,
    },
    member.handle,
    { handle: member.handle, taskId: record.taskId },
  );
  b.emit({
    _tag: "DeliveryRecorded",
    effectId,
    delivery: {
      handle: member.handle,
      conversationId: member.conversationId,
      runId: null,
      card: null,
      ...record,
    },
  });
  return effectId;
};

/** The person's answers to the crew's questions, as the lead's next turn tells them. */
const heardWords = (heard: ReadonlyArray<HeardAnswer>): string =>
  [
    "Meanwhile the person answered your crew; their answers decide:",
    ...heard.map(
      (each) =>
        `- @${each.handle} asked on #${each.number}: ${each.question.trim()}\n  The person answered: ${each.answer.trim()}`,
    ),
  ].join("\n");

/**
 * A turn into the crewmate's conversation: a card, or the person's own words. A turn that opens a
 * run (no steer) first opens a new session when its brief, job or login changed, so every turn
 * runs on the current prompt: the lead's turns, which belong to no task of its own, included.
 */
export const sendTurn = (
  b: Builder,
  member: MemberRecord,
  sent: { readonly text: string; readonly card: SentCard["card"] | null },
  principal: Principal,
  purpose: DeliveryPurpose,
  taskId: string | null,
  attachments: ReadonlyArray<ChatAttachment> = [],
  steer?: RunId,
): void => {
  if (steer === undefined) {
    rotateIfDue(b, b.state.members[member.handle] ?? member, "turn-start", undefined, principal);
  }
  const fresh = b.state.members[member.handle] ?? member;
  const heard = fresh.kind === "lead" ? b.state.lead.heard : [];
  const landsOn = fresh.kind === "lead" ? b.state.lead.landsOn : null;
  if (heard.length > 0 || landsOn !== null) {
    b.emit({ _tag: "LeadUpdated", set: { heard: [], landsOn: null } });
  }
  // Landings told to the piece this turn is for; any other piece's are past telling.
  const landed = fresh.landedMeanwhile.filter((piece) => piece.taskId === taskId);
  if (fresh.landedMeanwhile.length > 0) {
    b.emit({ _tag: "CrewmateUpdated", handle: fresh.handle, set: { landedMeanwhile: [] } });
  }
  const text = [
    sent.text,
    ...(landsOn === null ? [] : [landsOn]),
    ...(heard.length > 0 ? [heardWords(heard)] : []),
    ...(landed.length > 0 ? [landedWords(landed)] : []),
  ].join("\n\n");
  if (fresh.session.running === null || fresh.session.principal === null) {
    const applied = b.state.applied;
    b.emit({
      _tag: "CrewmateUpdated",
      handle: member.handle,
      set: {
        session: {
          ...fresh.session,
          running: fresh.session.running ?? {
            brief: applied?.briefVersion ?? 1,
            job: fresh.jobVersion,
          },
          principal: fresh.session.principal ?? userOf(principal),
        },
      },
    });
  }
  deliver(
    b,
    fresh,
    {
      _tag: "Send",
      text,
      card: sent.card,
      principal,
      ...(attachments.length === 0 ? {} : { attachments }),
      ...(steer === undefined ? {} : { steer }),
    },
    { purpose, taskId, principal, text, card: sent.card },
  );
};

/**
 * Pieces that landed where other writers' pieces under way take their code from (`reaches`): each
 * such piece hears of them, into the turn it runs now, else with its next turn. Its copy takes them
 * in when it reports done (`mergeIn`); told early, it builds on them rather than on what it started
 * from. A piece not yet started starts from them.
 */
export const tellLanded = (
  b: Builder,
  landed: ReadonlyArray<TaskRecord>,
  reaches: (member: MemberRecord) => boolean,
): void => {
  for (const member of membersInOrder(b.state)) {
    if (member.kind !== "writer" || !reaches(member)) continue;
    const open = openTaskOf(b.state, member.handle);
    if (open === undefined || !open.started) continue;
    const told = landed
      .filter((piece) => piece.owner !== member.handle)
      .map((piece) => ({ handle: piece.owner, number: piece.number, title: piece.title }));
    if (told.length === 0) continue;
    if (member.active !== null && member.active.taskId === open.id) {
      const { principal, runId } = member.active;
      sendTurn(b, member, landedCard(open, told), principal, "message", open.id, [], runId);
      continue;
    }
    b.emit({
      _tag: "CrewmateUpdated",
      handle: member.handle,
      set: {
        landedMeanwhile: [
          ...member.landedMeanwhile,
          ...told.map((piece) => ({ taskId: open.id, ...piece })),
        ],
      },
    });
  }
};

/** A new session in the crewmate's one conversation, between turns. */
export const rotateSession = (
  b: Builder,
  member: MemberRecord,
  rotation: RotationReason,
  principal: Principal,
): void => {
  b.emit({
    _tag: "SessionRotated",
    handle: member.handle,
    reason: SESSION_REASON[rotation],
    rotation,
    fresh: true,
  });
  deliver(
    b,
    member,
    {
      _tag: "RotateSession",
      reason: SESSION_REASON[rotation],
      fresh: true,
      seed: null,
      packet: { handle: member.handle, taskId: openTaskOf(b.state, member.handle)?.id ?? null },
    },
    { purpose: "rotate", taskId: null, principal, text: null },
  );
};

/**
 * The rotation a turn's start finds due (`rotationDecision`): a new session first, counted toward
 * the attempt when the engine's own trigger asked for it; `false` when the task stopped instead.
 */
/**
 * Rotates the crewmate's session when its moment calls for it: `false` when the task parked
 * instead, else why a fresh session opened (its seam words), or `null` when none did.
 */
const rotateIfDue = (
  b: Builder,
  member: MemberRecord,
  moment: RotationMoment,
  task: TaskRecord | undefined,
  principal: Principal,
  resumeFailed = false,
): false | { readonly fresh: string | null } => {
  const applied = b.state.applied;
  if (applied === null) return { fresh: null };
  const current = { brief: applied.briefVersion, job: member.jobVersion };
  const user = userOf(principal);
  const decision = rotationDecision({
    moment,
    transcriptMissing: false,
    resumeFailed,
    compactions: member.session.compactions,
    rotateAfter: member.rotateAfter,
    // A session serves whoever's work comes to it: no principal rotation (V1's rule).
    stintPrincipal: user,
    principal: user,
    running: member.session.running ?? current,
    current,
    ...(member.apply === null ? {} : { apply: member.apply }),
    stintLogin: member.session.login,
    login: member.login,
    freshTask: moment === "task-start" && task?.fresh === true,
    startFresh: false,
    rotationsThisAttempt: task?.counters.rotations ?? 0,
  });
  if (decision.kind === "park") {
    if (task !== undefined) {
      park(b, task, decision.reason === "resume-failed" ? NEVER_RESUMED : ROTATED_TOO_OFTEN);
    }
    return false;
  }
  if (decision.kind !== "rotate") return { fresh: null };
  if (decision.counted && task !== undefined) {
    b.emit({
      _tag: "TaskUpdated",
      taskId: task.id,
      set: { counters: { ...task.counters, rotations: task.counters.rotations + 1 } },
    });
  }
  rotateSession(b, member, decision.reason, principal);
  return { fresh: stintReasonWords(decision.reason, member.session.running ?? current, current) };
};

/**
 * A builder starting a piece takes a crew port of its service: a free one, else one a crewmate of
 * the crew holds while idle (`usesPort` false), which gives it up. With none, it starts without,
 * and its work is tried on the Mate's dev service (*Show on dev*), as one with no run command is.
 */
const portForPiece = (b: Builder, member: MemberRecord): void => {
  if (member.crewPort !== null || member.pool !== null || member.host === null) return;
  const ports = (b.state.hosts[member.host]?.crewPorts ?? []).map((entry) => entry.port);
  const others = membersInOrder(b.state).filter(
    (other) => other.handle !== member.handle && other.host === member.host && other.pool === null,
  );
  const free = ports.find((port) => !others.some((other) => other.crewPort === port));
  const idle = others.find(
    (other) =>
      other.crewPort !== null && ports.includes(other.crewPort) && !usesPort(b.state, other),
  );
  const port = free ?? idle?.crewPort ?? null;
  if (port === null) return;
  if (free === undefined && idle !== undefined) {
    b.emit({ _tag: "CrewmateUpdated", handle: idle.handle, set: { crewPort: null } });
  }
  b.emit({ _tag: "CrewmateUpdated", handle: member.handle, set: { crewPort: port } });
};

/** A task's first turn: its copy reset (a writer's), then its card, admitted as `principal`. */
export const startTask = (
  b: Builder,
  task: TaskRecord,
  principal: Principal,
  ownCall: boolean,
  attachments: ReadonlyArray<ChatAttachment> = [],
): void => {
  const member = b.member(task.owner);
  if (rotateIfDue(b, member, "task-start", task, principal) === false) return;
  // A writer's piece works from its run's own base, whatever your tree stands on meanwhile.
  const base = member.kind === "writer" ? baseOf(b.state, member) : null;
  if (member.kind === "writer") portForPiece(b, member);
  b.emit({
    _tag: "TaskUpdated",
    taskId: task.id,
    set: {
      starting: { principal, ownCall, ...(attachments.length === 0 ? {} : { attachments }) },
      base,
    },
  });
  if (member.kind === "writer") {
    b.effect(
      {
        kind: "crew.lane.reset",
        handle: member.handle,
        taskId: task.id,
        attempt: task.counters.attempt,
        base,
      },
      member.handle,
      { handle: member.handle, taskId: task.id, attempt: task.counters.attempt },
    );
    return;
  }
  const started = b.task(task.id);
  const reviewed = reviewedWorkOf(b.state, started);
  const reviews =
    reviewed === undefined
      ? undefined
      : {
          number: reviewed.task.number,
          title: reviewed.task.title,
          owner: reviewed.owner.handle,
          opens: opensApp(reviewed.owner),
          answers: reviewed.owner.app === "running",
          app: appAddressOf(reviewed.owner),
        };
  sendTurn(b, member, taskCard(started, null, reviews), principal, "task", task.id, attachments);
};

/**
 * A turn whose session could not resume the agent's own thread never reached the agent: the same
 * turn goes again on a new session, which starts from the crewmate's packet. The rotation counts
 * toward the task's attempt, so an agent that never resumes parks it instead of looping.
 */
export const sendOnNewSession = (
  b: Builder,
  member: MemberRecord,
  delivery: DeliveryRecord & { readonly text: string },
): void => {
  const task = delivery.taskId === null ? undefined : b.state.tasks[delivery.taskId];
  const rotated = rotateIfDue(b, member, "turn-start", task, delivery.principal, true);
  if (rotated === false) return;
  const sent = { text: delivery.text, card: delivery.card };
  sendTurn(
    b,
    b.member(member.handle),
    task !== undefined && rotated.fresh !== null && sent.card === null
      ? carriedCard(task, rotated.fresh, sent.text)
      : sent,
    delivery.principal,
    isTurnPurpose(delivery.purpose) ? delivery.purpose : "continue",
    delivery.taskId,
  );
};

/**
 * A further turn of an open task as `principal`: a message, an answer, *Ask to fix*, a run's own
 * rework, nudge or carry-on. The task steps as a message does (a rework's turn opens its next
 * attempt), then the turn goes, after a new session when one is due. A built piece does not step:
 * the turn reaches its builder and the piece waits for its Accept until the builder reports again.
 */
export const continueTask = (
  b: Builder,
  task: TaskRecord,
  principal: Principal,
  sent: { readonly text: string; readonly card: SentCard["card"] | null },
  purpose: DeliveryPurpose,
  attachments: ReadonlyArray<ChatAttachment> = [],
): void => {
  const member = b.member(task.owner);
  const rotated = rotateIfDue(b, member, "turn-start", task, principal);
  if (rotated === false) return;
  const built = BUILT_STATES.has(task.state);
  const reworked = task.state === "rework";
  const moved = built
    ? b.task(task.id)
    : stepOrRefuse(
        b,
        b.task(task.id),
        { type: "message" },
        {
          midway: null,
          ...(reworked
            ? { wait: null, review: task.review?.verdict === "accept" ? null : task.review }
            : {}),
        },
      );
  // A rework past its cap stopped the task instead: nothing goes to its crewmate.
  if (!built && moved.state !== "working") return;
  // A new session starts from its task's card, which says why the session is new.
  const carried =
    rotated.fresh !== null && sent.card === null
      ? carriedCard(moved, rotated.fresh, sent.text)
      : sent;
  sendTurn(b, b.member(task.owner), carried, principal, purpose, moved.id, attachments);
};
