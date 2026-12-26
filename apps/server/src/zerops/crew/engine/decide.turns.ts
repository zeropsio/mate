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
import { ZEROPS_WORKSPACE_ROOT } from "../../ZeropsRepositorySource.ts";
import { BUILT_STATES, CHECKED_STATES } from "../crewMachines.ts";
import { laneDirectory } from "../crewLanes.ts";
import { rotationDecision, type RotationMoment, type RotationReason } from "../rotationDecision.ts";
import { carriedCard, landedCard, landedWords, taskCard, type SentCard } from "./cards.ts";
import { type DeliverCommand, taskAssignment } from "./command.ts";
import {
  appAddressOf,
  baseOf,
  crewHolds,
  opensApp,
  isTurnPurpose,
  membersInOrder,
  usesPort,
  openTaskOf,
  reviewedWorkOf,
  seatOf,
  tasksInOrder,
  turnOf,
  runOn,
  waitsForPiece,
  waitsSilently,
  type DeliveryPurpose,
  type DeliveryRecord,
  type HeardAnswer,
  type MemberRecord,
  type TaskRecord,
  asksAbout,
} from "./state.ts";
import {
  NEVER_RESUMED,
  ROTATED_TOO_OFTEN,
  type Builder,
  userOf,
  dispatchPrincipal,
  stepOrRefuse,
  park,
  taskRefsOf,
} from "./decide.step.ts";

/** Why a turn a run's pause stopped goes on when the run does. */
export const RUN_PAUSED = "The run was paused, which stopped your last turn; it goes on now.";

/** Why a turn its login's usage stop stopped goes on once the login has room again. */
export const PLAN_AT_STOP =
  "Your plan reached the crew's usage stop, which stopped your last turn; it goes on now.";

/** Why a piece at work goes on once nothing holds its crewmate, with what the crew wrote meanwhile. */
const HELD_MEANWHILE =
  "The crew held your turns and wrote to you meanwhile; it goes on now with what it wrote.";

/** Why a crewmate that waited for another piece goes on. */
const LANDED_WAIT = "A piece you may have waited for landed.";

/** Why a task left `working` with no turn running goes on when a run starts. */
export const STOPPED_MIDWAY =
  "Your piece stopped mid-way, with no turn of yours running; the run carries it on now.";
/** Why a turn a restart cut off goes on. */
/** A died turn's carry-on, in V1's words: its agent continues in the copy it left. */
export const RESTART_CUT = "Continue where you stopped. Your edits remain in your copy.";
/** Why an overflow's new session carries its task on, as its card says (V1's stint words). */
export const NEW_SESSION = stintReasonWords(
  "context-overflow",
  { brief: 1, job: 1 },
  { brief: 1, job: 1 },
);

/** A rotation's reason as the crewmate's session boundary records it. */
const SESSION_REASON: Readonly<Record<RotationReason, CrewSessionReason>> = {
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
        `- @${each.handle} asked on piece ${each.number}: ${each.question.trim()}\n  The person answered: ${each.answer.trim()}`,
    ),
  ].join("\n");

/** Turns whose end moves a machine of its own: a piece's first card (`pump`), a claim's turn. */
const OWN_MACHINE: ReadonlySet<DeliveryPurpose> = new Set(["task", "claim-start", "claim-release"]);

/**
 * A turn into the crewmate's conversation: a card, or the person's own words. A turn that opens a
 * run (no steer) first opens a new session when its brief, job or login changed, so every turn
 * runs on the current prompt: the lead's turns, which belong to no task of its own, included.
 *
 * The crew's own words for a crewmate it holds (`crewHolds`) start no turn and join none: they are
 * kept, and go with its next turn (`true`: kept). A person's words go whatever holds it.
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
): boolean => {
  const now = b.state.members[member.handle] ?? member;
  if (principal.kind === "crew" && !OWN_MACHINE.has(purpose) && crewHolds(b.state, now)) {
    keep(b, now, sent.text, taskId, principal);
    return true;
  }
  if (steer === undefined) {
    rotateIfDue(b, b.state.members[member.handle] ?? member, "turn-start", undefined, principal);
  }
  const fresh = b.state.members[member.handle] ?? member;
  const heard = fresh.kind === "lead" ? b.state.lead.heard : [];
  const landsOn = fresh.kind === "lead" ? b.state.lead.landsOn : null;
  if (heard.length > 0 || landsOn !== null) {
    b.emit({ _tag: "LeadUpdated", set: { heard: [], landsOn: null } });
  }
  // Landings and kept words told to the piece this turn is for; any other piece's are past telling.
  const landed = fresh.landedMeanwhile.filter((piece) => piece.taskId === taskId);
  const kept = (fresh.kept ?? []).filter(
    (words) => words.taskId === null || words.taskId === taskId,
  );
  if (fresh.landedMeanwhile.length > 0 || (fresh.kept ?? []).length > 0) {
    b.emit({
      _tag: "CrewmateUpdated",
      handle: fresh.handle,
      set: { landedMeanwhile: [], kept: [] },
    });
  }
  const text = [
    sent.text,
    ...kept.map((words) => words.text),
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
  return false;
};

/**
 * The crew's words for a crewmate it holds, kept for its next turn. A piece at work is owed that
 * turn, which goes once nothing holds it (`carryOn`): as the run's starter while a run is on, else
 * as the words came.
 */
const keep = (
  b: Builder,
  member: MemberRecord,
  text: string,
  taskId: string | null,
  principal: Principal,
): void => {
  b.emit({
    _tag: "CrewmateUpdated",
    handle: member.handle,
    set: { kept: [...(member.kept ?? []), { taskId, text }] },
  });
  const task = taskId === null ? undefined : b.state.tasks[taskId];
  if (task?.state !== "working" || member.carryOn !== null) return;
  b.emit({
    _tag: "CrewmateUpdated",
    handle: member.handle,
    set: {
      carryOn: { why: HELD_MEANWHILE, as: runOn(b.state) === undefined ? principal : null },
    },
  });
};

/**
 * Words steered into a crewmate's turn that the turn no longer took (it ended, or its agent takes
 * no steer): they go as a turn of their own, decided now as any turn is (`sendTurn`), so a hold
 * that came meanwhile keeps them for its next turn.
 */
export const steerRefused = (
  b: Builder,
  member: MemberRecord,
  delivery: DeliveryRecord & { readonly text: string },
  attachments: ReadonlyArray<ChatAttachment>,
): void => {
  sendTurn(
    b,
    member,
    { text: delivery.text, card: delivery.card },
    delivery.principal,
    isTurnPurpose(delivery.purpose) ? delivery.purpose : "message",
    delivery.taskId,
    attachments,
  );
};

/**
 * Pieces that landed where other writers' pieces under way take their code from (`reaches`): each
 * such piece hears of them, into the turn it runs now, else with its next turn. Its copy takes them
 * in when it reports done (`mergeIn`), or sooner when its builder asks (`crew_take_landed`); told
 * early, it builds on them rather than on what it started from. A piece not yet started starts
 * from them. A crewmate whose turns end with no report waits for another piece: a landing starts
 * its next turn (`carryOn`), of the pieces it named where it named any (`waitsForPiece`).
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
      const as = dispatchPrincipal(b.state, open);
      sendTurn(b, member, landedCard(open, told), as, "message", open.id, [], member.active.runId);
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
        ...(waitsSilently(open) && !waitsForPiece(b.state, open) && member.carryOn === null
          ? { carryOn: { why: LANDED_WAIT, as: null } }
          : {}),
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
  const reviewed = reviewedWorkOf(b.state, task);
  b.emit({
    _tag: "TaskUpdated",
    taskId: task.id,
    set: {
      starting: { principal, ownCall, ...(attachments.length === 0 ? {} : { attachments }) },
      base,
      ...(reviewed === undefined ? {} : asksAbout(reviewed.task)),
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
  const reviews =
    reviewed === undefined
      ? undefined
      : {
          number: reviewed.task.number,
          title: reviewed.task.title,
          owner: reviewed.owner.handle,
          copy:
            reviewed.owner.kind !== "writer" || reviewed.owner.host === null
              ? null
              : `${ZEROPS_WORKSPACE_ROOT}/${reviewed.owner.host}/${laneDirectory(seatOf(b.state, reviewed.owner.handle))}`,
          version: reviewed.task.version?.number ?? 1,
          judged: started.verdict?.version ?? null,
          opens: opensApp(reviewed.owner),
          answers: reviewed.owner.app === "running",
          app: appAddressOf(reviewed.owner),
          answered: reviewed.task.answered,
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
 * `true`: a hold kept its words for the crewmate's next turn (`sendTurn`).
 */
export const continueTask = (
  b: Builder,
  task: TaskRecord,
  principal: Principal,
  sent: { readonly text: string; readonly card: SentCard["card"] | null },
  purpose: DeliveryPurpose,
  attachments: ReadonlyArray<ChatAttachment> = [],
): boolean => {
  const member = b.member(task.owner);
  const rotated = rotateIfDue(b, member, "turn-start", task, principal);
  if (rotated === false) return false;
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
          // New words are a new turn to answer for: its silence gets a nudge of its own.
          ...(purpose === "answer" || purpose === "message" ? { nudgedAttempt: null } : {}),
          ...(reworked
            ? { wait: null, review: task.review?.verdict === "accept" ? null : task.review }
            : {}),
        },
      );
  // A rework past its cap stopped the task instead: nothing goes to its crewmate.
  if (!built && moved.state !== "working") return false;
  // A new session starts from its task's card, which says why the session is new.
  const carried =
    rotated.fresh !== null && sent.card === null
      ? carriedCard(moved, rotated.fresh, sent.text)
      : sent;
  return sendTurn(b, b.member(task.owner), carried, principal, purpose, moved.id, attachments);
};
