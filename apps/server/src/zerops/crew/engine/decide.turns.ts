/**
 * What goes into a crewmate's one conversation: a delivery, a turn, a new session, a task's first turn and its carry-on, and a turn-end save.
 *
 * @module crew/engine/decide.turns
 */
import {
  CREW_FINISHED_TASK_STATES,
  type ChatAttachment,
  type CrewCard,
  type CrewSessionReason,
  type EffectId,
  type Principal,
  type RunEndCrew,
  type RunId,
} from "@t3tools/contracts";
import { askerOf } from "../../../engine/MateEngine.ts";
import { joinedMessages, messageFiles, pictureWords } from "@t3tools/shared/composerPictures";
import { stintReasonWords } from "../crewCards.ts";
import { ZEROPS_WORKSPACE_ROOT } from "../../ZeropsRepositorySource.ts";
import { BUILT_STATES, CHECKED_STATES, taskTransition } from "../crewMachines.ts";
import { laneDirectory } from "../crewLanes.ts";
import { rotationDecision, type RotationMoment, type RotationReason } from "../rotationDecision.ts";
import { carriedCard, landedCard, landedWords, taskCard, type SentCard } from "./cards.ts";
import { type DeliverCommand, taskAssignment } from "./command.ts";
import {
  appAddressOf,
  baseOf,
  crewHolds,
  limitHeld,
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
  waitsForLanding,
  waitsForPiece,
  waitsSilently,
  type DeliveryPurpose,
  type DeliveryRecord,
  type HeardAnswer,
  type KeptWords,
  type MemberRecord,
  type SentTurn,
  type TaskRecord,
  asksAbout,
  type CrewState,
} from "./state.ts";
import {
  NEVER_RESUMED,
  ROTATED_TOO_OFTEN,
  type Builder,
  crewFor,
  userOf,
  withAsker,
  dispatchPrincipal,
  step,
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
/** Why it goes on once the piece it named closed with nothing to land. */
export const CLOSED_WAIT = "The piece you waited for closed with no code to land.";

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
    Partial<Pick<DeliveryRecord, "card" | "attachments" | "along">>,
): EffectId => {
  const principal =
    command._tag === "Stop" && record.principal.kind === "person"
      ? crewFor(record.principal)
      : record.principal;
  const effectId = b.effect(
    {
      kind: "crew.deliver",
      conversationId: member.conversationId,
      handle: member.handle,
      command,
      principal,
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
      principal,
    },
  });
  return effectId;
};

const HEARD = "Meanwhile the person answered your crew; their answers decide:";

/** The person's answers to the crew's questions, as the lead's next turn tells them. */
const heardWords = (heard: ReadonlyArray<HeardAnswer>): string =>
  [
    HEARD,
    ...heard.map(
      (each) =>
        `- @${each.handle} asked on piece ${each.number}: ${each.question.trim()}\n  The person answered: ${each.answer.trim()}`,
    ),
  ].join("\n");

/** Several messages as one: the pictures and files of each stay by its words (`joinedMessages`). */
const inOne = (
  said: ReadonlyArray<Pick<KeptWords, "text" | "attachments">>,
): { readonly text: string; readonly attachments: ReadonlyArray<ChatAttachment> } => {
  const { texts, attachments } = joinedMessages(
    said.map((each) => ({ text: each.text, attachments: each.attachments ?? [] })),
  );
  return { text: texts.filter((text) => text.trim() !== "").join("\n\n"), attachments };
};

/** Somebody's words as a card of the crew's holds them (`CrewCard.said`): without their labels. */
const saidIn = (
  written: ReadonlyArray<Pick<KeptWords, "text" | "attachments" | "wrote">>,
): NonNullable<CrewCard["said"]> => {
  const each = written.map(({ text, attachments = [], wrote }) => {
    if (wrote !== undefined) return wrote;
    const files = messageFiles(text, attachments).length;
    const pictures = attachments.filter(({ type }) => type === "image").length;
    return { text: pictureWords(text, pictures, files), pictures, files };
  });
  return {
    text: each.flatMap(({ text }) => (text.trim() === "" ? [] : [text.trim()])).join("\n\n"),
    pictures: each.reduce((sum, { pictures }) => sum + pictures, 0),
    files: each.reduce((sum, { files }) => sum + files, 0),
  };
};

/** The card with the person's words that go with its turn, in the order its agent reads them. */
const withSaid = (
  card: CrewCard | null,
  older: ReadonlyArray<KeptWords>,
  newer: ReadonlyArray<KeptWords>,
): CrewCard | null => {
  if (card === null || ![...older, ...newer].some(({ said }) => said === "person")) return card;
  const own = card.said === undefined ? [] : [{ text: "", wrote: card.said }];
  const persons = (words: ReadonlyArray<KeptWords>) =>
    words.filter(({ said }) => said === "person");
  return { ...card, said: saidIn([...persons(older), ...own, ...persons(newer)]) };
};

/** Turns that bring somebody's words: a message, an answer, a run's goal. */
const SAID: ReadonlySet<DeliveryPurpose> = new Set(["message", "answer", "lead-message"]);

const bringsWords = (turn: Pick<SentTurn, "card" | "purpose">): boolean =>
  turn.card === null || SAID.has(turn.purpose);

/**
 * Whether a turn's own text is somebody's words, not an order of the crew. An order (a goal, a
 * planning, a wake) ends with its run's Stop or with the one that replaces it. A person's words are
 * kept apart from it (`kept`), in the order they were written, and go before newer ones; they leave
 * only with a turn that takes them (`sendTurn`), and wait again when its agent didn't read it.
 */
export const saysWords = (turn: Pick<SentTurn, "card" | "purpose">): boolean =>
  bringsWords(turn) && turn.card?.kind !== "goal";

/** The turn a delivery sent, as sending it again takes it; `null` where it is not the crew's to repeat. */
export const sentTurnOf = (
  delivery: DeliveryRecord | undefined,
  purpose: DeliveryRecord["purpose"] | "self",
): SentTurn | null => {
  if (delivery?.text == null || purpose === "self" || !isTurnPurpose(purpose)) return null;
  const { text, card, principal, attachments, along } = delivery;
  return {
    text,
    card,
    principal,
    purpose,
    ...(attachments === undefined ? {} : { attachments }),
    ...(along === undefined ? {} : { along }),
  };
};

/** Words of a turn wait again, before what was kept since. */
const keepFirst = (b: Builder, handle: string, words: ReadonlyArray<KeptWords>): void => {
  const member = b.state.members[handle];
  if (member === undefined || words.length === 0) return;
  b.emit({
    _tag: "CrewmateUpdated",
    handle,
    set: { kept: [...words, ...(member.kept ?? [])] },
  });
};

const isOrder = (words: KeptWords): boolean => words.said === "goal" || words.said === "lands";

/**
 * What went along with a turn waits again: it goes with the next one, this turn sent again included.
 * Of a `stopped` run's turn, no order does.
 */
export const keepAlong = (
  b: Builder,
  handle: string,
  turn: Pick<SentTurn, "along">,
  stopped = false,
): void =>
  keepFirst(
    b,
    handle,
    stopped ? (turn.along ?? []).filter((words) => !isOrder(words)) : (turn.along ?? []),
  );

/**
 * What a turn itself said, as it waits: its words and files. Of a card of the crew's, which the crew
 * writes anew when it is due, only its files, and the person's answers a card written before they
 * went apart holds; a goal, which it doesn't, waits as the order it is unless its run was `stopped`.
 */
const ownWords = (
  b: Builder,
  handle: string,
  taskId: string | null,
  turn: SentTurn,
  stopped = false,
): ReadonlyArray<KeptWords> => {
  const goal = turn.card?.kind === "goal";
  const answers = turn.text.indexOf(HEARD);
  const heard = answers === -1 ? "" : turn.text.slice(answers);
  const text = saysWords(turn) || (goal && !stopped) ? turn.text : heard;
  const persons = saysWords(turn) && turn.principal.kind === "person";
  const said = goal ? "goal" : persons ? "person" : undefined;
  const attachments = turn.attachments ?? [];
  if (text === "" && attachments.length === 0) return [];
  const own = taskId !== null && b.state.tasks[taskId]?.owner === handle;
  return [
    {
      taskId: own ? taskId : null,
      text,
      ...(attachments.length === 0 ? {} : { attachments }),
      ...(said === undefined ? {} : { said }),
      ...(turn.card?.said === undefined ? {} : { wrote: turn.card.said }),
    },
  ];
};

/** What a turn said that its agent didn't read and that isn't sent again goes with the next turn. */
export const keepSaid = (
  b: Builder,
  handle: string,
  taskId: string | null,
  turn: SentTurn,
  stopped = false,
): void => {
  keepFirst(b, handle, ownWords(b, handle, taskId, turn, stopped));
  keepAlong(b, handle, turn, stopped);
};

/** What a message steered into a turn brought: what rode with it, then its own words. */
const steeredWords = (
  b: Builder,
  handle: string,
  steer: DeliveryRecord,
): ReadonlyArray<KeptWords> => {
  const turn = sentTurnOf(steer, steer.purpose);
  return turn === null ? [] : [...(turn.along ?? []), ...ownWords(b, handle, steer.taskId, turn)];
};

/**
 * A turn with the messages steered into it, as one that goes again or waits: a message's newest
 * words lead and the older ones go before them; a card of the crew's, or a goal, leads itself.
 */
export const withSteered = (
  b: Builder,
  handle: string,
  turn: DeliveryRecord,
  steered: ReadonlyArray<DeliveryRecord>,
): DeliveryRecord => {
  const sent = sentTurnOf(turn, turn.purpose);
  if (steered.length === 0 || sent === null) return turn;
  const newest = saysWords(sent)
    ? steered.findLast((each) => each.principal.kind === "person")
    : undefined;
  const { attachments: _files, ...rest } = turn;
  const along = [
    ...(turn.along ?? []),
    ...(newest === undefined ? [] : ownWords(b, handle, turn.taskId, sent)),
    ...steered.flatMap((each) =>
      each === newest ? (each.along ?? []) : steeredWords(b, handle, each),
    ),
  ];
  if (newest === undefined) return { ...turn, along };
  return {
    ...rest,
    text: newest.text,
    card: newest.card,
    principal: newest.principal,
    purpose: SAID.has(turn.purpose as DeliveryPurpose) ? turn.purpose : newest.purpose,
    ...(newest.attachments === undefined ? {} : { attachments: newest.attachments }),
    along,
  };
};

/**
 * Messages steered into a turn that its agent didn't take wait for the next one: their `words` and
 * what rode `along` with them, or that alone where a person's words went back to them. The crew's own
 * go back to nobody.
 */
export const keepSteered = (
  b: Builder,
  handle: string,
  steered: ReadonlyArray<DeliveryRecord>,
  takes: RunEndCrew["takes"],
  stopped = false,
): void => {
  const waits = (steer: DeliveryRecord) =>
    takes === "along" && steer.principal.kind === "person"
      ? (steer.along ?? [])
      : steeredWords(b, handle, steer);
  keepAlong(b, handle, { along: steered.flatMap(waits) }, stopped);
};

/** The words of a turn the plan refused wait apart from it: a newer turn takes them first. */
const keepRefusedWords = (b: Builder, handle: string): void => {
  const row = limitHeld(b.state, handle);
  const turn = row?.limit?.turn;
  if (row?.limit === undefined || turn == null) return;
  const words = saysWords(turn);
  if (words) keepSaid(b, handle, row.taskId, turn, row.limit.stopped);
  else if (turn.along !== undefined) keepAlong(b, handle, turn, row.limit.stopped);
  else return;
  const { along: _along, ...order } = turn;
  b.emit({
    _tag: "AttentionRaised",
    row: { ...row, limit: { ...row.limit, turn: words ? null : order } },
  });
};

/** The orders kept for a crewmate end: their run was stopped, or a new goal replaces them. */
export const endOrders = (b: Builder, handle: string): void => {
  const kept = b.state.members[handle]?.kept ?? [];
  if (!kept.some(isOrder)) return;
  b.emit({
    _tag: "CrewmateUpdated",
    handle,
    set: { kept: kept.filter((words) => !isOrder(words)) },
  });
};

/** A new goal replaces the one the plan refused or a pause kept from the lead, not the words said with it. */
export const replaceGoal = (b: Builder, handle: string): void => {
  keepRefusedWords(b, handle);
  endOrders(b, handle);
  const row = limitHeld(b.state, handle);
  if (row?.limit?.turn?.card?.kind !== "goal") return;
  b.emit({ _tag: "AttentionRaised", row: { ...row, limit: { ...row.limit, turn: null } } });
};

/**
 * Whether kept words go with a turn for `taskId`. Another piece's wait for its turn while it is on
 * the plan; once it finished, a person's go with any turn, but for a piece the person dropped.
 */
const goesWith = (
  tasks: Readonly<Record<string, TaskRecord>>,
  words: KeptWords,
  taskId: string | null,
): "now" | "later" | "dropped" => {
  if (words.taskId === null || words.taskId === taskId) return "now";
  const about = tasks[words.taskId];
  if (about !== undefined && !CREW_FINISHED_TASK_STATES.has(about.state)) return "later";
  if (words.said !== "person" || about?.state === "discarded") return "dropped";
  return "now";
};

/** Turns whose end moves a machine of its own: a piece's first card (`pump`), a claim's turn. */
const OWN_MACHINE: ReadonlySet<DeliveryPurpose> = new Set(["task", "claim-start", "claim-release"]);

/**
 * A new turn's sender with the asker of the work it goes on: a builder's is its piece's, whoever
 * pressed and whatever was recorded with the words; the lead's is the run's only while the words
 * are that same person's.
 */
export const turnPrincipal = (
  state: CrewState,
  member: Pick<MemberRecord, "handle" | "kind">,
  by: Principal,
  taskId: string | null,
): Principal => {
  if (member.kind === "lead") {
    const run = runOn(state);
    // An answer it heard travels with this turn: from a piece of somebody else's, it mixes the turn.
    const mixed = Object.values(state.tasks).some(
      ({ number, askedBy }) =>
        (askedBy ?? null) !== askerOf(by) &&
        state.lead.heard.some((heard) => heard.number === number),
    );
    return !mixed && (run === undefined || run.askedBy === askerOf(by)) ? by : withAsker(by, null);
  }
  const task = taskId === null ? openTaskOf(state, member.handle) : state.tasks[taskId];
  return task === undefined ? by : withAsker(by, task.askedBy ?? null);
};

/**
 * A turn into the crewmate's conversation: a card, or the person's own words. A turn that opens a
 * run (no steer) first opens a new session when its brief, job or login changed, so every turn
 * runs on the current prompt: the lead's turns, which belong to no task of its own, included.
 *
 * The crew's own words for a crewmate it holds (`crewHolds`) start no turn and join none: they are
 * kept, and go with its next turn (`true`: kept). A person's words go whatever holds it.
 *
 * `since`: the kept words written after this turn's own, which goes again; they go behind it.
 */
export const sendTurn = (
  b: Builder,
  member: MemberRecord,
  sent: { readonly text: string; readonly card: SentCard["card"] | null },
  by: Principal,
  purpose: DeliveryPurpose,
  taskId: string | null,
  attachments: ReadonlyArray<ChatAttachment> = [],
  steer?: RunId,
  since: ReadonlyArray<KeptWords> = [],
): boolean => {
  const now = b.state.members[member.handle] ?? member;
  // Words into a builder's running turn carry their own asker: that turn settles whose it stays.
  const principal =
    steer !== undefined && member.kind !== "lead" ? by : turnPrincipal(b.state, member, by, taskId);
  if (principal.kind === "crew" && !OWN_MACHINE.has(purpose) && crewHolds(b.state, now)) {
    keep(b, now, sent.text, taskId, principal, attachments);
    return true;
  }
  if (steer === undefined) {
    rotateIfDue(b, b.state.members[member.handle] ?? member, "turn-start", undefined, principal);
  }
  keepRefusedWords(b, member.handle);
  const fresh = b.state.members[member.handle] ?? member;
  const heard = fresh.kind === "lead" ? b.state.lead.heard : [];
  const landsOn = fresh.kind === "lead" ? b.state.lead.landsOn : null;
  if (heard.length > 0 || landsOn !== null) {
    b.emit({ _tag: "LeadUpdated", set: { heard: [], landsOn: null } });
  }
  // Landings and kept words told to the piece this turn is for; any other piece's are past telling.
  const landed = fresh.landedMeanwhile.filter((piece) => piece.taskId === taskId);
  // A card's kept files go once: a turn that brings them itself needs no second copy.
  const brought = new Set(attachments.map(({ id }) => id));
  const kept = (fresh.kept ?? []).filter(
    (words) =>
      goesWith(b.state.tasks, words, taskId) === "now" &&
      (words.text !== "" || (words.attachments ?? []).some(({ id }) => !brought.has(id))),
  );
  const left = (fresh.kept ?? []).filter(
    (words) => goesWith(b.state.tasks, words, taskId) === "later",
  );
  if (fresh.landedMeanwhile.length > 0 || (fresh.kept ?? []).length > 0) {
    b.emit({
      _tag: "CrewmateUpdated",
      handle: fresh.handle,
      set: { landedMeanwhile: [], kept: left },
    });
  }
  const along: ReadonlyArray<KeptWords> = [
    ...kept,
    ...(landsOn === null ? [] : [{ taskId: null, text: landsOn, said: "lands" as const }]),
    ...(heard.length > 0 ? [{ taskId: null, text: heardWords(heard) }] : []),
    ...(landed.length > 0 ? [{ taskId, text: landedWords(landed) }] : []),
  ];
  const own = { text: sent.text, attachments };
  // A person's kept words are older than the ones the turn brings; a card of the crew's, and what
  // the crew adds, keep their places.
  const theirs = purpose === "task" && b.state.tasks[taskId ?? ""]?.source === "message";
  const older =
    bringsWords({ card: sent.card, purpose }) || theirs
      ? along.filter(
          (words) => (words.said === "person" || words.said === "goal") && !since.includes(words),
        )
      : [];
  const newer = along.filter((words) => !older.includes(words));
  const told = inOne([...older, own, ...newer]);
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
      text: told.text,
      card: withSaid(sent.card, older, newer),
      principal,
      ...(told.attachments.length === 0 ? {} : { attachments: told.attachments }),
      ...(along.length === 0 || sent.card !== null || principal.kind !== "person" ? {} : { own }),
      ...(steer === undefined ? {} : { steer }),
    },
    {
      purpose,
      taskId,
      principal,
      text: sent.text,
      card: sent.card,
      ...(attachments.length === 0 ? {} : { attachments }),
      ...(along.length === 0 ? {} : { along }),
    },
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
  attachments: ReadonlyArray<ChatAttachment>,
): void => {
  b.emit({
    _tag: "CrewmateUpdated",
    handle: member.handle,
    set: {
      kept: [
        ...(member.kept ?? []),
        { taskId, text, ...(attachments.length === 0 ? {} : { attachments }) },
      ],
    },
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
): void => {
  keepAlong(b, member.handle, delivery);
  sendTurn(
    b,
    member,
    { text: delivery.text, card: delivery.card },
    delivery.principal,
    isTurnPurpose(delivery.purpose) ? delivery.purpose : "message",
    delivery.taskId,
    delivery.attachments,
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
        ...((waitsSilently(open) || (open.checkpointing && waitsForLanding(open))) &&
        !waitsForPiece(b.state, open) &&
        member.carryOn === null
          ? { carryOn: { why: LANDED_WAIT, as: null } }
          : {}),
      },
    });
  }
};

/**
 * A piece landed on `from`'s service: a builder elsewhere that named it as what it waits for
 * takes no code of it, but its next turn starts all the same, once the turn it runs now has ended.
 * Builders on that service hear of it by `tellLanded`; of two in the pool, the later one does once
 * its tree has the code.
 */
export const wakeWaiters = (
  b: Builder,
  landed: TaskRecord,
  /** Whose landing it is; `null` where it closed with no code, which `tellLanded` says to nobody. */
  from: MemberRecord | null,
  why: string = LANDED_WAIT,
): void => {
  for (const member of membersInOrder(b.state)) {
    const reached =
      from !== null &&
      (from.pool === null
        ? member.pool === null && member.host === from.host
        : member.pool !== null);
    const open = openTaskOf(b.state, member.handle);
    if (reached || open === undefined || !open.dependsOn.includes(landed.id)) continue;
    if (!waitsForLanding(open) || waitsForPiece(b.state, open) || member.carryOn !== null) continue;
    b.emit({
      _tag: "CrewmateUpdated",
      handle: member.handle,
      set: { carryOn: { why, as: null } },
    });
  }
};

/** The end of the piece it waits for, and nothing else, starts the crewmate's next turn. */
export const awaitsLanding = (member: Pick<MemberRecord, "carryOn"> | undefined): boolean =>
  member?.carryOn?.why === LANDED_WAIT || member?.carryOn?.why === CLOSED_WAIT;

/** A piece whose builder has more to say than that it waits, or was stopped, waits for no landing. */
export const endWait = (b: Builder, handle: string): void => {
  if (!awaitsLanding(b.state.members[handle])) return;
  b.emit({ _tag: "CrewmateUpdated", handle, set: { carryOn: null } });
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
): void => {
  const member = b.member(task.owner);
  const attachments = task.attachments ?? [];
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
          judged:
            started.verdict?.version === undefined
              ? null
              : { ...started.verdict, version: started.verdict.version },
          opens: opensApp(reviewed.owner),
          answers: reviewed.owner.app === "running",
          app: appAddressOf(reviewed.owner),
          answered: reviewed.task.answered,
        };
  // Its reviewer sees what the builder showed, as the builder saw it.
  const shown = [...attachments, ...(reviewed?.task.report?.pictures ?? [])];
  sendTurn(b, member, taskCard(started, null, reviews), principal, "task", task.id, shown);
};

/**
 * A turn's words on a session opened for it: they follow the task's card and its files, which that
 * session's packet tells of.
 */
const carriedTurn = (
  task: TaskRecord,
  why: string,
  words: Pick<KeptWords, "text" | "attachments">,
): { readonly sent: SentCard; readonly attachments: ReadonlyArray<ChatAttachment> } => {
  const { text, attachments } = inOne([{ text: "", attachments: task.attachments ?? [] }, words]);
  return { sent: carriedCard(task, why, text, saidIn([words])), attachments };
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
  const about = delivery.taskId === null ? undefined : b.state.tasks[delivery.taskId];
  // The lead's turn on a crewmate's piece is no attempt at that piece.
  const task = about?.owner === member.handle ? about : undefined;
  const rotated = rotateIfDue(b, member, "turn-start", task, delivery.principal, true);
  if (rotated === false) {
    const turn = sentTurnOf(delivery, delivery.purpose);
    return turn === null ? undefined : keepSaid(b, member.handle, delivery.taskId, turn);
  }
  keepAlong(b, member.handle, delivery);
  const { text, card, attachments } = delivery;
  const turn =
    task !== undefined && rotated.fresh !== null && card === null
      ? carriedTurn(task, rotated.fresh, delivery)
      : { sent: { text, card }, attachments };
  sendTurn(
    b,
    b.member(member.handle),
    turn.sent,
    delivery.principal,
    isTurnPurpose(delivery.purpose) ? delivery.purpose : "continue",
    delivery.taskId,
    turn.attachments,
  );
};

/**
 * A turn its crewmate's move to another account stopped goes on there, in the new conversation: a
 * builder's piece by its carry-on, with what a person said in the turn; a lead's wake at once,
 * however lately it was woken; any other as it was sent, with what was steered into it.
 */
export const sendWhereMoved = (
  b: Builder,
  handle: string,
  sent: DeliveryRecord,
  steered: ReadonlyArray<DeliveryRecord>,
): void => {
  const turn = sentTurnOf(withSteered(b, handle, sent, steered), sent.purpose);
  if (turn === null) return;
  const member = b.member(handle);
  if (member.carryOn !== null) return keepSaid(b, handle, sent.taskId, turn);
  keepAlong(b, handle, turn);
  if (turn.purpose === "lead-wake") {
    b.emit({ _tag: "LeadUpdated", set: { lastWakeAt: null } });
    return;
  }
  if (member.rotateWhenFree !== null)
    rotateSession(b, member, member.rotateWhenFree.reason, member.rotateWhenFree.as);
  sendTurn(
    b,
    b.member(handle),
    { text: turn.text, card: turn.card },
    turn.principal,
    turn.purpose,
    sent.taskId,
    turn.attachments,
  );
};

/**
 * Whether the piece takes a further turn now: one at work or built does; one that merges or lands
 * finishes that first, and one not open waits for its own start or *Continue*.
 */
export const takesTurn = (task: TaskRecord): boolean =>
  BUILT_STATES.has(task.state) ||
  taskTransition({ state: task.state, counters: task.counters }, { type: "message" }).kind ===
    "moved";

/**
 * A further turn of an open task as `principal`: a message, an answer, *Ask to fix*, a run's own
 * rework, nudge or carry-on. The task steps as a message does (a rework's turn opens its next
 * attempt), then the turn goes, after a new session when one is due. A built piece does not step:
 * the turn reaches its builder and the piece waits for its Accept until the builder reports again.
 * One that takes no turn now (`takesTurn`) stays as it is; a press that must not wait refuses first.
 * `true`: its words are kept for the crewmate's next turn, here or by a hold (`sendTurn`).
 */
export const continueTask = (
  b: Builder,
  task: TaskRecord,
  principal: Principal,
  sent: { readonly text: string; readonly card: SentCard["card"] | null },
  purpose: DeliveryPurpose,
  attachments: ReadonlyArray<ChatAttachment> = [],
  since: ReadonlyArray<KeptWords> = [],
): boolean => {
  const member = b.member(task.owner);
  if (!takesTurn(task)) {
    keepSaid(b, member.handle, task.id, { ...sent, purpose, principal, attachments });
    return true;
  }
  const rotated = rotateIfDue(b, member, "turn-start", task, principal);
  if (rotated === false) return false;
  const built = BUILT_STATES.has(task.state);
  const reworked = task.state === "rework";
  const moved = built
    ? b.task(task.id)
    : step(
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
  if (moved === undefined || (!built && moved.state !== "working")) return false;
  // A new session starts from its task's card, which says why the session is new.
  const turn =
    rotated.fresh !== null && sent.card === null
      ? carriedTurn(moved, rotated.fresh, { text: sent.text, attachments })
      : { sent, attachments };
  return sendTurn(
    b,
    b.member(task.owner),
    turn.sent,
    principal,
    purpose,
    moved.id,
    turn.attachments,
    undefined,
    since,
  );
};
