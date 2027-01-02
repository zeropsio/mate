/**
 * What the crew reads in the conversations it watches: in a crewmate's, a run admitted, reached
 * and ended, its cost, and what its task does next; in the Mate's own, its turns and its deploys.
 *
 * @module crew/engine/decide.observed
 */
import type { EffectId, ItemBody, KnownEngineEvent, RunEndCrew, RunId } from "@t3tools/contracts";
import { shownCallInput } from "@t3tools/shared/changeHandover";
import { changeOfZcpAnswer } from "@t3tools/shared/hqChanges";
import { firstLineWords } from "@t3tools/shared/messagePreview";
import { brokeOffReason } from "@t3tools/shared/threadStatus";
import { AGENT_STOPPED_ITSELF } from "../../../engine/MateEngine.ts";
import { NO_REPORT, PERSON_STOPPED, attemptEndingOf } from "../crewMachines.ts";
import { type CrewRecordHead, deliveryOfCommand } from "./command.ts";
import {
  isStarting,
  isOpenTask,
  crewHolds,
  limitHeld,
  limitRowId,
  loginHold,
  membersInOrder,
  openTaskOf,
  runOn,
  runningRun,
  type ActiveRun,
  type SentTurn,
  type CrewState,
  type DeliveryRecord,
  type MemberRecord,
  type TaskRecord,
  type TaskRefusedOn,
} from "./state.ts";
import {
  wrongState,
  type Builder,
  userOf,
  dispatchPrincipal,
  crewFor,
  step,
  probeApp,
} from "./decide.step.ts";
import {
  PLAN_AT_STOP,
  RUN_PAUSED,
  RESTART_CUT,
  NEW_SESSION,
  checkpoint,
  endWait,
  keepAlong,
  keepSteered,
  keepSaid,
  sendOnNewSession,
  sendWhereMoved,
  sendTurn,
  rotateSession,
  sentTurnOf,
  withSteered,
} from "./decide.turns.ts";
import { answersMessage, mergeIn, unattended } from "./decide.land.ts";
import {
  continueLimited,
  interruptCrew,
  linkTurn,
  pauseRun,
  planGave,
  runDraftOpened,
  settleLead,
  stoppedOrder,
} from "./decide.run.ts";
import { deploy } from "./decide.host.ts";
import { readClaim } from "./decide.claims.ts";

const memberByConversation = (state: CrewState, conversationId: string) =>
  membersInOrder(state).find((member) => member.conversationId === conversationId);

/** What a run answers: the delivery that queued it, then each message steered into it. */
const deliveriesOfRun = (state: CrewState, runId: RunId) =>
  Object.entries(state.deliveries).filter(([, delivery]) => delivery.runId === runId);

/** What the crew takes in from one event of the Mate's own conversation. */
type MateReading = (b: Builder, mate: CrewState["ownerId"]) => void;
/** What the crew takes in from one event of a crewmate's conversation. */
type CrewmateReading = (b: Builder, member: MemberRecord) => void;

/**
 * Whether the crew reads an event of a conversation, a crewmate's or the Mate's own. Its observer
 * tells the crew only these, with the range they stand in, and the crew's cursor moves past the
 * rest with them; the crew's fold takes them in by the same readings.
 */
export const crewReads = (event: KnownEngineEvent, crewmate: boolean): boolean =>
  (crewmate ? crewmateReading(event) : mateReading(event)) !== undefined;

/**
 * An observed range of a conversation's record, `from` to `upTo`: the events the crew reads in it
 * are folded in order, and its cursor moves to the range's end, past the events it does not read.
 */
export const observed = (
  b: Builder,
  conversationId: string,
  from: number,
  upTo: number,
  events: ReadonlyArray<KnownEngineEvent>,
): void => {
  const cursor = b.state.cursors[conversationId] ?? 0;
  // A record is read in order: a range past the cursor follows one the crew never took in, and
  // taking it would skip that one's events. Its reader reads again from the cursor.
  if (from > cursor + 1) {
    throw wrongState(`The crew read ${conversationId}'s record past what it took in.`);
  }
  // A range read again (its step committed, its reader did not hear) holds nothing new.
  if (upTo <= cursor) return;
  for (const event of events) {
    if (event.seq <= cursor) continue;
    const member = memberByConversation(b.state, conversationId);
    if (member === undefined) mateReading(event)?.(b, conversationId as CrewState["ownerId"]);
    else crewmateReading(event)?.(b, member);
  }
  b.emit({ _tag: "ObservedUpTo", observed: conversationId, upTo });
};

/**
 * A crew only just made takes each record the Mate holds from where it stands: what was said before
 * the crew is none of its business, but for the turn the Mate is in now.
 */
export const followFrom = (b: Builder, records: ReadonlyArray<CrewRecordHead>): void => {
  for (const { conversationId, upTo, mateRun } of records) {
    if (b.state.cursors[conversationId] !== undefined) continue;
    b.emit({ _tag: "ObservedUpTo", observed: conversationId, upTo });
    if (mateRun !== null)
      b.emit({
        _tag: "MateRunChanged",
        mate: conversationId as CrewState["ownerId"],
        runId: mateRun,
      });
  }
};

/**
 * The Mate's own conversation: a landing into its checkout waits while it runs a turn, and a
 * deploy onto a dev service freezes that host's copies until Zerops says that it ended.
 */
const mateReading = (event: KnownEngineEvent): MateReading | undefined => {
  switch (event._tag) {
    case "RunAdmitted":
    case "RunStarted": {
      const runId = event.runId;
      return (b, mate) => {
        if (b.state.mate.runId !== runId) b.emit({ _tag: "MateRunChanged", mate, runId });
      };
    }
    case "RunEnded": {
      const runId = event.runId;
      return (b, mate) => {
        if (b.state.mate.runId === runId) b.emit({ _tag: "MateRunChanged", mate, runId: null });
      };
    }
    default: {
      const migrated = supervisorMigrationOf(event);
      if (migrated !== undefined) {
        return (b) => {
          deploy(b, migrated, "started");
          deploy(b, migrated, "returned");
        };
      }
      const opened = draftOpenedOf(event);
      if (opened !== undefined) return (b) => runDraftOpened(b, opened);
      const call = deployCallOf(event);
      return call === undefined
        ? undefined
        : (b) => {
            for (const host of call.hosts) deploy(b, host, call.phase);
          };
    }
  }
};

/** The run whose own message an item is: `<run>/i/<n>`. */
const runOfItem = (item: string): RunId => item.slice(0, item.lastIndexOf("/i/")) as RunId;

/**
 * What the conversation says of a message steered into a turn: it joined it, its agent took it, it
 * waits as a run of its own (`movedTo`), or it never got there. An item that closes was taken, as far
 * as anything can say; one still open as its turn ends, or that the conversation leaves to its crew,
 * wasn't, and that end says what its words do (`runEnded`).
 */
const steerReading = (
  event: Extract<KnownEngineEvent, { _tag: "ItemOpened" | "ItemUpdated" | "ItemClosed" }>,
): CrewmateReading | undefined => {
  const { runId, body } = event;
  if (runId === null || body.kind !== "person") return undefined;
  const effectId = deliveryOfCommand(body.sendId);
  if (effectId === undefined) return undefined;
  const { movedTo } = body;
  const { state, takenAt, crew } = body.delivery;
  if (crew === true) return undefined;
  const refused = state === "refused";
  // Taken by its agent it still may move to a run of its own (`queue_after_this`): its close says.
  const taken = event._tag === "ItemClosed";
  const joined = event._tag === "ItemOpened" && state === "steered";
  if (movedTo === undefined && !refused && !taken && !joined) return undefined;
  return (b, member) => {
    const steer = b.state.deliveries[effectId];
    const { active } = member;
    if (steer === undefined) return;
    if (movedTo !== undefined)
      return b.emit({ _tag: "DeliveryLinked", effectId, runId: runOfItem(movedTo) });
    if (active === null || (active.runId !== runId && active.runId !== steer.runId)) return;
    // The turn's own message is the turn's: its end closes it. One refused in a turn that runs on
    // waited in its agent's own.
    if (active.delivery === effectId && !(refused && active.reached)) return;
    if (!refused && !taken) return b.emit({ _tag: "DeliveryLinked", effectId, runId });
    b.emit({ _tag: "DeliveryClosed", effectId });
    // Its words are its author's again; what rode with it waits.
    if (refused) return keepAlong(b, member.handle, steer);
    // Nothing says that its agent read it, and the crew's Stop ended the turn: said, never sent again.
    if (takenAt === undefined && active.stopped === true) {
      const words = firstLineWords(steer.text ?? "");
      const message = words === null ? "the message" : `“${words}”`;
      b.emit({
        _tag: "AttentionRaised",
        row: {
          id: effectId,
          handle: member.handle,
          taskId: steer.taskId,
          at: b.now,
          text: `@${member.handle} may have stopped before reading ${message}. The crew won't send it again.`,
        },
      });
    }
  };
};

const crewmateReading = (event: KnownEngineEvent): CrewmateReading | undefined => {
  switch (event._tag) {
    case "RunQueued": {
      // A delivery's command id names its effect (`crew.deliver`'s receipt key).
      const effectId = deliveryOfCommand(event.commandId);
      if (effectId === undefined) return undefined;
      return (b) => linkTurn(b, effectId, event.runId);
    }
    case "RunAdmitted": {
      const { runId, at } = event;
      return (b, member) => {
        const [linked] = deliveriesOfRun(b.state, runId);
        const delivery = linked?.[1];
        const active: ActiveRun = {
          runId,
          principal: delivery?.principal ?? { kind: "engine" },
          delivery: (linked?.[0] ?? null) as EffectId | null,
          taskId: delivery?.taskId ?? null,
          purpose:
            delivery !== undefined &&
            delivery.purpose !== "stop" &&
            delivery.purpose !== "rotate" &&
            delivery.purpose !== "assign" &&
            delivery.purpose !== "archive" &&
            delivery.purpose !== "seam"
              ? delivery.purpose
              : "self",
          ...(delivery !== undefined && stoppedOrder(delivery) ? { stopped: true } : {}),
          admitted: true,
          reached: false,
          since: at,
        };
        b.emit({
          _tag: "CrewmateUpdated",
          handle: member.handle,
          set: { active, lastEnd: null, lastNote: null },
        });
        if (active.stopped) return;
        // Its piece was taken out while this turn was on its way.
        const piece = active.taskId === null ? undefined : b.state.tasks[active.taskId];
        if (piece?.leaving === true || piece?.state === "discarded")
          interruptCrew(b, [b.state.members[member.handle]!], true);
      };
    }
    case "EffectRequested": {
      // Its session opening or its send asked for: admission let the run through.
      const runId = event.runId;
      if ((event.kind !== "session.open" && event.kind !== "provider.send") || runId === null) {
        return undefined;
      }
      return (b, member) => {
        if (member.active?.runId === runId) passedAdmission(b, member.handle);
      };
    }
    case "UsagePauseLifted":
      return limitLifted;
    case "RunStarted": {
      const runId = event.runId;
      return (b, member) => {
        if (member.active?.runId === runId) passedAdmission(b, member.handle);
        const current = b.state.members[member.handle]?.active;
        if (current?.runId === runId && !current.reached) {
          b.emit({
            _tag: "CrewmateUpdated",
            handle: member.handle,
            set: { active: { ...current, reached: true } },
          });
        }
      };
    }
    case "ItemUpdated":
      return steerReading(event);
    case "ItemClosed": {
      const { runId, body } = event;
      if (body.kind === "person") return steerReading(event);
      if (runId === null || body.kind !== "note" || body.card !== undefined) return undefined;
      const text = body.text;
      if (text.trim() === "") return undefined;
      return (b, member) =>
        b.emit({
          _tag: "CrewmateUpdated",
          handle: member.handle,
          set: { lastNote: { runId, text } },
        });
    }
    case "ItemOpened":
      if (event.body.kind === "person") return steerReading(event);
      if (event.body.kind !== "marker" || event.body.marker.kind !== "compacted") return undefined;
      return (b, member) =>
        b.emit({
          _tag: "CrewmateUpdated",
          handle: member.handle,
          set: { session: { ...member.session, compactions: member.session.compactions + 1 } },
        });
    case "RunEnded": {
      const ended = event;
      return (b, member) => runEnded(b, member, ended);
    }
    default:
      return undefined;
  }
};

const toolNameOf = (name: string): string => name.replace(/^mcp__[^_]+__/, "");

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * The services a `zerops_deploy` or `zerops_deploy_batch` call deploys onto. Its input line names
 * them when its row no longer shows its input.
 */
const deployTargets = (shows: unknown, line: string | undefined): ReadonlyArray<string> => {
  const input = shownCallInput(shows);
  const targets = Array.isArray(input?.targets) ? input.targets : [input];
  const named = targets.flatMap((target) =>
    isRecord(target) && typeof target.targetService === "string" ? [target.targetService] : [],
  );
  const hosts =
    named.length > 0
      ? named
      : [...(line ?? "").matchAll(/targetService["':=\s]+([A-Za-z0-9-]+)/g)].map(
          ([, host]) => host!,
        );
  return [...new Set(hosts)];
};

/** The dev service a `zerops_dev_server` call names, as its row shows its input. */
const devServerHost = (shows: unknown, line: string | undefined): string | undefined => {
  const named = shownCallInput(shows)?.hostname;
  if (typeof named === "string") return named;
  return line?.match(/hostname["':=\s]+([A-Za-z0-9-]+)/)?.[1];
};

/** The services a call deploys onto, by `zerops_deploy` or `zerops_deploy_batch`; none for any other item. */
export const deployHostsOf = (body: ItemBody): ReadonlyArray<string> => {
  if (body.kind !== "call") return [];
  const tool = toolNameOf(body.tool.name);
  return tool === "zerops_deploy" || tool === "zerops_deploy_batch"
    ? deployTargets(body.shows, body.input)
    : [];
};

/**
 * A deploy call in the Mate's conversation. A row opened or updated as running starts the deploy; a
 * closed row says that the call returned or was cut off, which is not the deploy's end: its process
 * may still run.
 */
const deployCallOf = (
  event: KnownEngineEvent,
):
  | { readonly hosts: ReadonlyArray<string>; readonly phase: "started" | "returned" }
  | undefined => {
  if (event._tag !== "ItemOpened" && event._tag !== "ItemUpdated" && event._tag !== "ItemClosed") {
    return undefined;
  }
  const body = event.body;
  if (body.kind !== "call") return undefined;
  const hosts = deployHostsOf(body);
  if (hosts.length === 0) return undefined;
  if (body.state === "running") {
    return event._tag === "ItemClosed" ? undefined : { hosts, phase: "started" };
  }
  return event._tag === "ItemClosed" ? { hosts, phase: "returned" } : undefined;
};

/**
 * The dev service a finished `zerops_dev_server` call moved onto the dev-server supervisor: zcp
 * redeploys it once for the move and says so with `migratedToSupervisor: true` in its JSON result.
 * That redeploy is a deploy of the host the call named, known only when the call returns.
 */
const supervisorMigrationOf = (event: KnownEngineEvent): string | undefined => {
  if (event._tag !== "ItemClosed") return undefined;
  const body = event.body;
  if (body.kind !== "call" || toolNameOf(body.tool.name) !== "zerops_dev_server") return undefined;
  const text = body.result?.resultText;
  if (text === undefined) return undefined;
  let result: unknown;
  try {
    result = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!isRecord(result) || result.migratedToSupervisor !== true) return undefined;
  return devServerHost(body.shows, body.input);
};

/** The Draft a finished `open-change` of the Mate's opened, and the branch it is on. */
const draftOpenedOf = (
  event: KnownEngineEvent,
): { readonly number: number; readonly branch: string } | undefined => {
  if (event._tag !== "ItemClosed") return undefined;
  const body = event.body;
  if (body.kind !== "call" || toolNameOf(body.tool.name) !== "zerops_workflow") return undefined;
  if (shownCallInput(body.shows)?.action !== "open-change") return undefined;
  let answer: unknown;
  try {
    answer = JSON.parse(body.result?.resultText ?? "");
  } catch {
    return undefined;
  }
  if (!isRecord(answer) || typeof answer.branch !== "string") return undefined;
  const change = changeOfZcpAnswer(answer);
  return change === null ? undefined : { number: change.number, branch: answer.branch };
};

/**
 * The crewmate's run got past admission: the engine's `RunAdmitted` only takes its slot, the
 * admission is `run.prepare`'s. A task its first turn starts is working from here; a refused one
 * stays queued with its Can't start row. Its lead's turn about a piece leaves its builder's wait as
 * it stands.
 */
const passedAdmission = (b: Builder, handle: string): void => {
  const active = b.state.members[handle]?.active;
  if (active == null) return;
  const task = active.taskId === null ? undefined : b.state.tasks[active.taskId];
  if (active.purpose === "task" && task !== undefined && isStarting(task)) {
    step(
      b,
      task,
      {
        type: "dispatch",
        facts: { dependenciesLanded: true, laneIdle: true, hostFrozen: false, admitted: true },
      },
      { starting: null, cantStart: null, midway: null, wait: null },
    );
  } else if (task?.owner === handle && task.midway !== null) {
    b.emit({ _tag: "TaskUpdated", taskId: task.id, set: { midway: null } });
  }
};

type RunEndedEvent = Extract<KnownEngineEvent, { _tag: "RunEnded" }>;

/** How a crew turn ended, for its task. */
export type Ending =
  | { readonly kind: "completed" }
  | { readonly kind: "overflow" }
  | {
      readonly kind: "infrastructure";
      readonly detail: string;
      /**
       * Its agent answered the turn with a failure of its own (its quota, its model, its key), on
       * this login and model: the same agent on the same model refuses it again.
       */
      readonly refusedOn?: TaskRefusedOn;
    }
  /** `byPerson`: a person pressed Stop on this turn itself, not on the run, nor to apply a save. */
  | { readonly kind: "stopped"; readonly byPerson?: true }
  | { readonly kind: "cut" }
  /** Its agent refused it at the plan's usage limit: no restart's cut, nothing to send again. */
  | { readonly kind: "usage-limit"; readonly resetsAt: number | null };

const endingOf = (
  event: RunEndedEvent,
  member: Pick<MemberRecord, "login" | "model">,
  takes: RunEndCrew["takes"],
): Ending => {
  if (event.detail === "overflow") return { kind: "overflow" };
  const end = event.end;
  // Its agent stopped the turn with nobody asking: interrupted, as V1 reads it, not broken.
  if (end.kind === "failed" && end.reason === AGENT_STOPPED_ITSELF && event.detail === undefined) {
    return { kind: "stopped" };
  }
  if (event.detail === "provider-error" || end.kind === "failed" || end.kind === "crashed") {
    return {
      kind: "infrastructure",
      detail:
        end.kind === "failed" || end.kind === "crashed" ? end.reason : "the provider broke off",
      ...(end.kind === "failed" && end.reason.trim() !== ""
        ? { refusedOn: { login: member.login, model: member.model } }
        : {}),
    };
  }
  if (end.kind === "stopped") {
    // The crew's own Stop keeps the words; a person's on the turn gives them back.
    return end.by.kind === "person" && takes === "along"
      ? { kind: "stopped", byPerson: true }
      : { kind: "stopped" };
  }
  if (end.kind === "usage-limit") return { kind: "usage-limit", resetsAt: end.resetsAt };
  if (end.kind === "cut-by-restart") return { kind: "cut" };
  return { kind: "completed" };
};

/**
 * A run's cost, from the session total its driver reported (V1's metering): the rise over the
 * total last counted counts toward the run; a total below it starts the count again from it,
 * counting nothing; a turn that reached its agent and reported none leaves the session's history
 * unknown, so its next total counts nothing either.
 */
const countCost = (b: Builder, handle: string, event: RunEndedEvent, reached: boolean): void => {
  const member = b.state.members[handle]!;
  const kept = member.session.costKept === undefined ? 0 : member.session.costKept;
  const total = event.costUsd;
  if (total === undefined) {
    if (reached && event.end.kind === "completed" && kept !== null) {
      b.emit({
        _tag: "CrewmateUpdated",
        handle,
        set: { session: { ...member.session, costKept: null } },
      });
    }
    return;
  }
  const counted = kept !== null && total >= kept ? total - kept : 0;
  if (total !== kept) {
    b.emit({
      _tag: "CrewmateUpdated",
      handle,
      set: { session: { ...member.session, costKept: total } },
    });
  }
  const run = runOn(b.state);
  if (run !== undefined && counted > 0) {
    b.emit({ _tag: "RunUpdated", set: { spentUsd: run.spentUsd + counted } });
  }
  // The attempt it ran for carries its cost.
  const task = openTaskOf(b.state, handle);
  const rows = task?.attemptRows;
  const at = rows?.findIndex((row) => row.attempt === task!.counters.attempt) ?? -1;
  if (task !== undefined && rows !== undefined && at !== -1 && counted > 0) {
    b.emit({
      _tag: "TaskUpdated",
      taskId: task.id,
      set: {
        attemptRows: rows.map((row, index) =>
          index === at ? { ...row, costUsd: row.costUsd + counted } : row,
        ),
      },
    });
  }
};

/**
 * Work a restart left that the crew does not carry on by itself: a row with Continue / Drop it, until
 * its work goes on without it (`withoutInterruptions`).
 */
const interrupted = (
  b: Builder,
  member: MemberRecord,
  task: TaskRecord | undefined,
  words: string,
  delivery: DeliveryRecord | undefined,
  runId?: RunId,
): void => {
  const id =
    task === undefined ? `interrupted:${runId ?? member.handle}` : `interrupted:${task.id}`;
  if (b.state.attention.some((row) => row.id === id)) return;
  b.emit({
    _tag: "AttentionRaised",
    row: {
      id,
      handle: member.handle,
      taskId: task?.id ?? null,
      text: words,
      at: b.now,
      operation: {
        kind: "dispatch",
        stage: "dispatching",
        confirmedStage: "prepared",
        status: "interrupted",
        resumeState: task?.state ?? "working",
        startedBy: userOf(delivery?.principal ?? b.envelope.principal),
        attempt: task?.counters.attempt ?? 0,
        row: true,
        ...(delivery?.text == null
          ? {}
          : {
              turn: {
                text: delivery.text,
                card: delivery.card,
                principal: delivery.principal,
                ...(delivery.attachments === undefined
                  ? {}
                  : { attachments: delivery.attachments }),
                ...(delivery.along === undefined ? {} : { along: delivery.along }),
              },
            }),
      },
    },
  });
};

/**
 * A crewmate's turn its agent refused at the plan's usage limit: its row says whose plan and when it
 * lifts, and keeps the turn, which goes again when the person continues it (`continueOn`), or once
 * the plan gives again unless its run was stopped (`stopped`). The crew starts nothing on that login
 * meanwhile (`loginHold`), never the turn again into the limit.
 */
const heldByLimit = (
  b: Builder,
  member: MemberRecord,
  resetsAt: number | null,
  turn: SentTurn | null,
  taskId: string | null,
  stopped: boolean,
): void => {
  // One row for each crewmate: what an earlier refused turn said goes with this one.
  const earlier = limitHeld(b.state, member.handle);
  if (earlier?.limit?.turn != null) {
    keepSaid(b, member.handle, earlier.taskId, earlier.limit.turn, earlier.limit.stopped);
  }
  b.emit({
    _tag: "AttentionRaised",
    row: {
      id: limitRowId(member.handle),
      handle: member.handle,
      taskId,
      text: "",
      at: b.now,
      limit: {
        login: member.login,
        resetsAt,
        turn,
        stopped,
      },
    },
  });
};

/**
 * A crewmate's conversation let go of its usage limit before the plan's reset (another account
 * signed in): the turn its row holds goes again, once, and its login holds nobody for it.
 */
const limitLifted = (b: Builder, member: MemberRecord): void => {
  const row = limitHeld(b.state, member.handle);
  if (row?.limit === undefined) return;
  b.emit({ _tag: "AttentionCleared", id: row.id });
  continueLimited(b, member.handle, row.taskId, row.limit);
};

/**
 * What becomes of a run's unread messages, as its conversation's engine says. A record written
 * before the engine said it is read by whether the turn began.
 */
const leftBy = (event: RunEndedEvent, began: boolean): RunEndCrew =>
  event.crew ??
  (event.end.kind === "completed"
    ? { read: true, takes: "nothing" }
    : event.end.kind === "failed" && !began && event.detail !== "resume-failed"
      ? { read: false, takes: "along" }
      : { read: began && event.end.kind !== "usage-limit", takes: "words" });

const runEnded = (b: Builder, member: MemberRecord, event: RunEndedEvent): void => {
  const linked = deliveriesOfRun(b.state, event.runId);
  // Its words go in a later run's turn: that run's end says what becomes of them.
  if (event.end.kind === "folded") {
    const { into } = event.end;
    // That run's own message too: its agent reads them as one turn, whichever leads it here.
    for (const [effectId] of [...linked, ...deliveriesOfRun(b.state, into)]) {
      b.emit({ _tag: "DeliveryLinked", effectId: effectId as EffectId, runId: into, folded: true });
    }
    return;
  }
  const active = member.active?.runId === event.runId ? member.active : null;
  const own = active === null ? linked[0]?.[0] : active.delivery;
  const sent = linked.find(([effectId]) => effectId === own)?.[1];
  // Its agent took none of these (`steerReading`).
  if (active === null && sent === undefined) return;
  const { read, takes } = leftBy(event, active?.reached === true);
  const steered = linked.flatMap(([effectId, each]) =>
    effectId === own || (read && each.folded === true) ? [] : [each],
  );
  // The whole turn goes again, or waits, and takes the messages steered into it.
  const whole = takes === "words" && !read;
  const delivery =
    sent !== undefined && whole ? withSteered(b, member.handle, sent, steered) : sent;
  const purpose = active?.purpose ?? delivery?.purpose ?? "self";
  const taskId = active?.taskId ?? delivery?.taskId ?? null;
  const note = member.lastNote;
  const words = note?.runId === event.runId ? firstLineWords(note.text) : null;
  b.emit({
    _tag: "CrewmateUpdated",
    handle: member.handle,
    set: {
      active: null,
      lastEnd: { at: event.at, completed: event.end.kind === "completed" },
      ...(words === null ? {} : { lastSaid: { words, at: event.at } }),
    },
  });
  for (const [effectId] of linked)
    b.emit({ _tag: "DeliveryClosed", effectId: effectId as EffectId });
  countCost(b, member.handle, event, active?.reached === true);

  const orderEnded = active?.stopped === true || runOn(b.state) === undefined;
  if (event.detail === "refused") {
    const refused = whole ? sentTurnOf(delivery, purpose) : null;
    if (refused !== null) keepSaid(b, member.handle, taskId, refused, orderEnded);
    else if (sent !== undefined) keepAlong(b, member.handle, sent, orderEnded);
    const words = event.refusal ?? "admission refused the turn";
    const task = taskId === null ? undefined : b.state.tasks[taskId];
    const starting = purpose === "task" ? task?.starting : null;
    if (task !== undefined && starting != null) {
      b.emit({
        _tag: "TaskUpdated",
        taskId: task.id,
        set: { starting: null, cantStart: { text: words, at: event.at } },
      });
      if (runningRun(b.state) !== undefined && !starting.ownCall) pauseRun(b, "refused", words);
    } else if (runningRun(b.state) !== undefined) {
      pauseRun(b, "refused", words);
    } else if (purpose === "continue" && task !== undefined && isOpenTask(task.state)) {
      // A task its restart could not carry on: it waits on the person, Continue or Drop it.
      // What rode with it waits by itself.
      interrupted(b, member, task, words, sent && { ...sent, along: [] });
    }
    return;
  }

  // Its session did not open resuming the agent's own thread, so the turn never reached it: it
  // goes again on a new session, with nobody pressing anything.
  if (event.detail === "resume-failed" && whole && delivery?.text != null) {
    sendOnNewSession(b, b.state.members[member.handle]!, { ...delivery, text: delivery.text });
    return;
  }

  const ending = endingOf(event, member, takes);
  const turn = whole ? sentTurnOf(delivery, purpose) : null;
  const serving = b.state.lead.serving;
  if (member.kind === "lead") {
    settleLead(b, b.state.members[member.handle]!, event.runId, ending.kind === "completed");
    // The lead has no task whose turn end rotates it (turnEnded): a lead conversation that outgrew
    // its context goes on in a new session at once, never resumed into the same overflow.
    if (ending.kind === "overflow") {
      const principal = active?.principal ?? delivery!.principal;
      rotateSession(b, b.state.members[member.handle]!, "context-overflow", principal);
    }
  }
  if (purpose === "claim-start" || purpose === "claim-release") {
    const host = member.host;
    const claim = host === null ? undefined : b.state.claims[host];
    if (host !== null && claim?.handle === member.handle)
      readClaim(b, host, claim, purpose === "claim-start" ? "after-start" : "after-release");
  }
  const cutLeadMessage =
    ending.kind === "cut" && member.kind === "lead" && purpose === "lead-message" && !whole;
  // Its run or its login holds what a restart cut: it waits, as what a stop left does.
  const held =
    active?.stopped === true ||
    b.state.run?.state === "paused" ||
    loginHold(b.state, member.login)?.kind === "stop";
  const moved = active?.moves === true && ending.kind === "stopped";
  const goesAgain = (ending.kind === "cut" || moved) && active !== null && !held;
  if (ending.kind === "usage-limit") {
    heldByLimit(b, member, ending.resetsAt, turn, taskId, active?.stopped === true);
  } else if (ending.kind === "completed" && active !== null) {
    planGave(b, member.login, active.since);
  } else if (cutLeadMessage) {
    // A person's own turn to the lead a restart cut: kept as a row, never sent again unasked.
    // What was steered into it unread waits for the next turn, as in any other.
    interrupted(b, member, undefined, "The Mate restarted during its turn.", sent, event.runId);
  }
  if (turn !== null && ending.kind !== "usage-limit" && !goesAgain) {
    keepSaid(b, member.handle, taskId, turn, active === null ? orderEnded : active.stopped);
  }
  if (moved && goesAgain && sent !== undefined) {
    const others = linked.flatMap(([effectId, each]) => (effectId === own ? [] : [each]));
    sendWhereMoved(b, member.handle, sent, others);
  } else if (!whole && takes !== "nothing") {
    if (!read && sent !== undefined) keepAlong(b, member.handle, sent, orderEnded);
    keepSteered(b, member.handle, steered, takes, orderEnded);
  }
  if (ending.kind === "cut" && active?.stopped !== true && !cutLeadMessage) {
    if (b.state.run?.state === "paused") {
      b.emit({
        _tag: "CrewmateUpdated",
        handle: member.handle,
        set: { carryOn: { why: RUN_PAUSED, as: null } },
      });
    } else if (loginHold(b.state, member.login)?.kind === "stop") {
      // Its login is at the run's usage stop: it goes on once the stop no longer holds it.
      b.emit({
        _tag: "CrewmateUpdated",
        handle: member.handle,
        set: { carryOn: { why: PLAN_AT_STOP, as: null } },
      });
    } else if (
      goesAgain &&
      turn?.purpose === "lead-wake" &&
      crewHolds(b.state, b.state.members[member.handle]!)
    ) {
      // The lead is woken for it again once nothing holds it (`wakeLead`).
      keepSaid(b, member.handle, taskId, turn);
    } else if (goesAgain && turn !== null) {
      if (turn.purpose === "lead-wake" && serving !== null) {
        const woken = { ...b.state.lead.woken, [serving.key]: true as const };
        b.emit({ _tag: "LeadUpdated", set: { serving, woken } });
      }
      keepAlong(b, member.handle, turn);
      sendTurn(
        b,
        b.state.members[member.handle]!,
        { text: turn.text, card: turn.card },
        turn.principal,
        turn.purpose,
        taskId,
        turn.attachments,
      );
    } else if (taskId !== null) {
      b.emit({
        _tag: "CrewmateUpdated",
        handle: member.handle,
        // Carried on by the engine for whoever it ran for, outside their session (V1's).
        set: {
          carryOn: {
            why: RESTART_CUT,
            as: active === null ? null : crewFor(active.principal),
          },
        },
      });
    }
  }

  // The lead's turn serves a task it was woken about, which stays its crewmate's.
  if (member.kind === "lead") return leadTurnEnded(b, ending);
  // A builder may leave its app running on its crew port for whoever reviews it: read whether it does.
  if (member.kind === "writer") probeApp(b, b.state.members[member.handle]!);
  const task =
    (taskId === null ? undefined : b.state.tasks[taskId]) ?? openTaskOf(b.state, member.handle);
  if (task === undefined || !isOpenTask(task.state)) return;
  if (member.kind === "writer") {
    b.emit({ _tag: "TaskUpdated", taskId: task.id, set: { checkpointing: true } });
    checkpoint(b, member, b.task(task.id), "turn-end", { ending });
    return;
  }
  turnEnded(b, task, ending);
};

/**
 * A lead's second turn in a row that broke off stops its run with why, in its agent's words: woken
 * again and again into the same failure, it would plan for ever and nobody would be told.
 */
const leadTurnEnded = (b: Builder, ending: Ending): void => {
  const broke = ending.kind === "infrastructure";
  const again = broke && b.state.lead.broke === true;
  if ((b.state.lead.broke === true) !== (broke && !again)) {
    b.emit({ _tag: "LeadUpdated", set: { broke: broke && !again } });
  }
  if (!again || runningRun(b.state) === undefined) return;
  const why = brokeOffReason(ending.detail).trim();
  pauseRun(b, "refused", why === "" ? null : why);
};

/**
 * How a turn that left its task `working` ended its attempt, and the words its row gives; `login`:
 * its crewmate's, whose usage stop may be what stopped it.
 */
export const midwayEnding = (
  state: CrewState,
  ending: Ending,
  login?: string,
): { readonly ending: string; readonly detail: string } => {
  const run = state.run;
  const hold = login === undefined ? null : loginHold(state, login);
  const ended = attemptEndingOf({
    state:
      ending.kind === "stopped"
        ? "interrupted"
        : ending.kind === "completed"
          ? "completed"
          : "failed",
    errorMessage:
      ending.kind === "infrastructure"
        ? ending.detail
        : ending.kind === "cut"
          ? "its turn was cut off by a restart"
          : undefined,
    run:
      run === null
        ? undefined
        : {
            state: run.state,
            reason: run.reason,
            stopAtUsagePercent: run.options.stopAtUsagePercent,
          },
    heldAtStop: hold?.kind === "stop" ? hold.stop : null,
  });
  return ending.kind === "stopped" && ending.byPerson === true && ended.ending === "interrupted"
    ? PERSON_STOPPED
    : ended;
};

/** A crew turn ended (after its WIP commit, for a writer): what its task does next. */
export const turnEnded = (b: Builder, task: TaskRecord, ended: Ending): void => {
  if (task.checkpointing) {
    b.emit({ _tag: "TaskUpdated", taskId: task.id, set: { checkpointing: false } });
  }
  const current = b.task(task.id);
  if (current.state !== "working" || (ended.kind === "stopped" && ended.byPerson === true)) {
    endWait(b, current.owner);
  }
  // However the turn of a piece on its way out ended, it only stopped: the piece leaves next.
  const ending: Ending = current.leaving === true ? { kind: "stopped" } : ended;
  if (current.state === "merging" && current.leaving !== true) return mergeIn(b, current);
  if (current.state !== "working") return;
  // A reader's answer to a person's message is its turn: answered once it ends, report or not, so
  // no later run carries it on as a piece.
  if (ending.kind === "completed" && answersMessage(b.member(current.owner), current)) {
    const answered = step(b, current, { type: "report-done" }, { midway: null });
    if (answered !== undefined) mergeIn(b, answered);
    return;
  }
  switch (ending.kind) {
    case "overflow": {
      const moved = step(
        b,
        current,
        { type: "rotation-ending" },
        {
          midway: { since: b.now, why: "its conversation outgrew its context" },
        },
      );
      if (moved?.state !== "working") return;
      const member = b.member(moved.owner);
      rotateSession(b, member, "context-overflow", dispatchPrincipal(b.state, moved));
      b.emit({
        _tag: "CrewmateUpdated",
        handle: member.handle,
        set: { carryOn: { why: NEW_SESSION, as: null } },
      });
      unattended(b, moved);
      return;
    }
    case "infrastructure": {
      const moved = step(b, current, { type: "infrastructure-ending" }, { midway: null });
      // Stopped after its second such turn: why, in its agent's own words where it said any, and
      // what it ran on where its agent refused it, so its row offers another model first.
      const words = brokeOffReason(ending.detail).trim();
      if (moved?.state === "parked" && words !== "") {
        b.emit({
          _tag: "TaskUpdated",
          taskId: moved.id,
          set: {
            wait: {
              on: "triage",
              reason: words,
              paths: [],
              ...(ending.refusedOn === undefined ? {} : { refusedOn: ending.refusedOn }),
            },
          },
        });
      }
      return;
    }
    case "usage-limit":
    case "completed":
    case "stopped":
    case "cut": {
      // Its crewmate's usage-limit row stands for it until its turn goes again; in a stopped run,
      // where it doesn't by itself, the piece stands stopped.
      const refused = ending.kind === "usage-limit";
      if (refused && limitHeld(b.state, current.owner)?.limit?.stopped !== true) return;
      const ended =
        ending.kind === "completed"
          ? NO_REPORT
          : midwayEnding(
              b.state,
              refused ? { kind: "stopped" } : ending,
              b.state.members[current.owner]?.login,
            );
      b.emit({
        _tag: "TaskUpdated",
        taskId: current.id,
        set: { midway: { since: b.now, why: ended.detail, ending: ended.ending } },
      });
      unattended(b, current);
      return;
    }
  }
};
