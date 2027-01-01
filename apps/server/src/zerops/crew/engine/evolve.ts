/**
 * `evolveCrew(state, event)`: the crew owner's one fold, shared by the actor after a commit and by
 * rehydration. Pure; an event this build does not know only moves the head.
 *
 * @module crew/engine/evolve
 */
import { isKnownCrewEvent, type CrewEvent } from "./events.ts";
import {
  EMPTY_LEAD,
  attemptRowsOf,
  copyUnreadRowId,
  isCopyUnreadRow,
  tookOf,
  type AttentionRecord,
  type CrewState,
  type MemberRecord,
  type NoteSubject,
  type TaskRecord,
} from "./state.ts";

const without = <V>(record: Readonly<Record<string, V>>, key: string): Record<string, V> => {
  const { [key]: _removed, ...rest } = record;
  return rest;
};

const withMember = (
  state: CrewState,
  handle: string,
  update: (member: MemberRecord) => MemberRecord,
): CrewState => {
  const member = state.members[handle];
  return member === undefined
    ? state
    : { ...state, members: { ...state.members, [handle]: update(member) } };
};

const withTask = (
  state: CrewState,
  taskId: string,
  update: (task: TaskRecord) => TaskRecord,
): CrewState => {
  const task = state.tasks[taskId];
  return task === undefined
    ? state
    : { ...state, tasks: { ...state.tasks, [taskId]: update(task) } };
};

/** A crewmate applied before crews had pools is recorded without these: its copy is its dev service's. */
const appliedMember = (member: MemberRecord): MemberRecord => ({
  ...member,
  pool: member.pool ?? null,
  leaseId: member.leaseId ?? null,
  container: member.container ?? null,
});

const COPY_STANDS: ReadonlySet<string> = new Set(["ready", "kept", "releasing"]);

/**
 * A copy that stands no longer (given back, gone, made again, its crewmate removed) can't be
 * unread: the row that said so goes with it, whatever took the copy. One asked back still stands
 * until its lease ended: it may stay (`kept`).
 */
const withoutGoneCopyRows = (state: CrewState): CrewState => {
  const stands = new Set(
    Object.values(state.members)
      .filter(({ lane }) => lane !== null && COPY_STANDS.has(lane.state))
      .map(({ handle }) => copyUnreadRowId(handle)),
  );
  const attention = state.attention.filter((row) => !isCopyUnreadRow(row.id) || stands.has(row.id));
  return attention.length === state.attention.length ? state : { ...state, attention };
};

export const evolveCrew = (
  state: CrewState,
  event: { readonly _tag: string; readonly seq: number },
): CrewState => {
  const moved: CrewState = { ...state, headSeq: event.seq };
  if (!isKnownCrewEvent(event)) return moved;
  const folded = fold(moved, event);
  return folded.lastError !== null && movedOn(event, folded.lastError.about)
    ? { ...folded, lastError: null }
    : folded;
};

/**
 * Whether an event moves a note's subject on, so the note no longer stands: a task that steps (it
 * landed, was discarded, or the step that failed went on), a host whose record or claim changes (it
 * thawed, its claim was answered), a kept copy given back or its crewmate
 * removed, the crew applied again.
 */
const movedOn = (event: CrewEvent, about: NoteSubject): boolean => {
  switch (event._tag) {
    case "TaskStepped":
      return about === `task:${event.taskId}`;
    case "HostUpdated":
    case "ClaimUpdated":
      return about === `host:${event.host}`;
    case "CopyGivenBack":
      return about === `copy:${event.handle}`;
    case "CrewApplied":
      return about === "crew" || event.removed.some((handle) => about === `copy:${handle}`);
    default:
      return false;
  }
};

/**
 * A turn a restart cut, or a carry-on its admission refused, waits on the person (*Continue* /
 * *Drop it*) only until its work moves on without them: once the crewmate's next turn completes, or
 * the run it was cut in ends. Its row then stands no longer, so *Needs you* never asks for help
 * with work that went on.
 */
const withoutInterruptions = (
  state: CrewState,
  settles: (row: AttentionRecord) => boolean,
): CrewState => {
  const attention = state.attention.filter(
    (row) => row.operation?.status !== "interrupted" || !settles(row),
  );
  return attention.length === state.attention.length ? state : { ...state, attention };
};

const fold = (state: CrewState, event: CrewEvent): CrewState => {
  switch (event._tag) {
    case "WakeArmed":
      return {
        ...state,
        wakes: {
          ...state.wakes,
          [event.wakeId]: {
            kind: event.kind,
            dueAt: event.dueAt,
            armedSeq: event.seq,
            ...(event.word === undefined ? {} : { word: event.word }),
          },
        },
      };
    case "WakeFired":
    case "WakeCancelled":
      return { ...state, wakes: without(state.wakes, event.wakeId) };
    case "EffectOutcomeRecorded":
      return { ...state, effects: without(state.effects, event.effectId) };
    case "EffectAsked":
      return {
        ...state,
        effectSeq: state.effectSeq + 1,
        effects: { ...state.effects, [event.effectId]: event.pending },
      };
    case "CrewApplied": {
      const members: Record<string, MemberRecord> = {};
      const ordinals: Record<string, number> = { ...state.ordinals };
      for (const member of event.members) {
        members[member.handle] = appliedMember(member);
        const n = Number(member.conversationId.split("-").at(-1));
        if (Number.isInteger(n)) ordinals[member.handle] = n;
      }
      let { hosts, claims } = state;
      for (const handle of event.removed) {
        const old = state.members[handle];
        if (old?.pool != null && old.host !== null) {
          hosts = without(hosts, old.host);
          claims = without(claims, old.host);
        }
      }
      // The crew was created by its first apply; a later one keeps that time.
      const createdAt = state.applied === null ? event.at : state.applied.createdAt;
      return withoutGoneCopyRows({
        ...state,
        // A crewmate seated again has the copy they left for their own. A turn that waited for a
        // crewmate who left goes to nobody, so it holds no login and asks nothing.
        attention: state.attention.filter((row) => {
          const gone = members[row.handle ?? ""] === undefined;
          return gone
            ? row.limit === undefined && row.operation?.status !== "interrupted"
            : row.kept === undefined;
        }),
        applied: {
          definition: event.definition,
          briefVersion: event.briefVersion,
          ...(createdAt === undefined ? {} : { createdAt }),
        },
        order: event.members.map((member) => member.handle),
        members,
        ordinals,
        hosts,
        claims,
      });
    }
    case "CrewRemoved":
      return {
        ...state,
        applied: null,
        order: [],
        members: {},
        hosts: {},
        claims: {},
        tasks: {},
        // A copy that stayed outlives the crew: its row is the one way left to drop it.
        attention: state.attention.filter((row) => row.kept !== undefined),
        heldLandings: {},
        run: null,
        starting: null,
        upNext: null,
        lead: EMPTY_LEAD,
        lastError: null,
      };
    case "CrewmateUpdated": {
      const set = withMember(state, event.handle, (member) => ({ ...member, ...event.set }));
      const updated = event.set.lane === undefined ? set : withoutGoneCopyRows(set);
      // Its next turn that completed took its work up again.
      return event.set.lastEnd?.completed === true
        ? withoutInterruptions(updated, (row) => row.handle === event.handle)
        : updated;
    }
    case "CopyGivenBack": {
      const member = state.members[event.handle];
      if (member === undefined) return state;
      const alias = member.host;
      const updated = withoutGoneCopyRows(
        withMember(state, event.handle, (held) => ({
          ...held,
          host: null,
          leaseId: null,
          container: null,
          crewPort: null,
          app: "stopped",
          appFailure: null,
          lane: { state: "unheld", detail: null, stats: null },
        })),
      );
      return alias === null
        ? updated
        : {
            ...updated,
            hosts: without(updated.hosts, alias),
            claims: without(updated.claims, alias),
          };
    }
    case "SessionRotated":
      return withMember(state, event.handle, (member) => ({
        ...member,
        session: {
          count: member.session.count + 1,
          lastReason: event.reason,
          // A resumed session (a run's new cap) keeps the prompt it started with.
          running: event.fresh ? null : member.session.running,
          principal: event.fresh ? null : member.session.principal,
          login: member.login,
          compactions: 0,
          startedAt: event.at,
          // A resumed session (a run's new cap) goes on counting from its total.
          costKept: event.fresh
            ? 0
            : member.session.costKept === undefined
              ? 0
              : member.session.costKept,
        },
        rotateWhenFree: null,
        apply: event.rotation === "prompt-changed" ? null : member.apply,
      }));
    case "TaskCreated":
      return {
        ...state,
        tasks: { ...state.tasks, [event.task.id]: attemptRowsOf(undefined, event.task) },
        nextTaskNumber: Math.max(state.nextTaskNumber, event.task.number + 1),
      };
    case "TaskStepped":
      return withTask(state, event.taskId, (task) =>
        attemptRowsOf(task, {
          ...task,
          ...tookOf(task, event.to, event.at),
          ...event.set,
          state: event.to,
          counters: event.counters,
          updatedAt: event.at,
        }),
      );
    case "TaskUpdated":
      return withTask(state, event.taskId, (task) =>
        attemptRowsOf(task, { ...task, ...event.set }),
      );
    case "HoldUpdated":
      return { ...state, holding: event.holding };
    case "RunStartUpdated":
      return { ...state, starting: event.starting };
    case "UpNextUpdated":
      return { ...state, upNext: event.upNext };
    case "TurnMissed":
      return { ...state, missedTurn: event.missed };
    case "RunStarted":
      return { ...state, run: event.run, starting: null };
    case "RunUpdated": {
      const run = state.run;
      if (run === null) return state;
      const updated = { ...state, run: { ...run, ...event.set } };
      // The run it was cut in ended, finished or stopped: nothing of it waits to go on.
      return event.set.state === "finished" || event.set.state === "stopped"
        ? withoutInterruptions(updated, (row) => row.at >= run.startedAt)
        : updated;
    }
    case "LeadUpdated":
      return { ...state, lead: { ...state.lead, ...event.set } };
    case "ClaimUpdated":
      return {
        ...state,
        claims:
          event.claim === null
            ? without(state.claims, event.host)
            : { ...state.claims, [event.host]: event.claim },
      };
    case "HostUpdated": {
      const host = state.hosts[event.host] ?? {
        frozenSince: null,
        crewPorts: [],
        served: { by: "unknown" as const },
        integration: null,
      };
      return { ...state, hosts: { ...state.hosts, [event.host]: { ...host, ...event.set } } };
    }
    case "PlanUsageRead": {
      const usage = { ...state.usage };
      // None: the login reports no usage now, so no reading stands for it.
      if (event.windows.length === 0) delete usage[event.login];
      else usage[event.login] = { windows: event.windows, at: event.at };
      return { ...state, usage };
    }
    case "DeliveryRecorded": {
      const recorded = {
        ...state,
        deliveries: { ...state.deliveries, [event.effectId]: event.delivery },
      };
      // A turn sent to a task counts toward its attempt's turns.
      const task =
        event.delivery.taskId === null || event.delivery.text === null
          ? undefined
          : state.tasks[event.delivery.taskId];
      if (task === undefined) return recorded;
      const { attempt } = task.counters;
      const count = task.turns?.attempt === attempt ? task.turns.count + 1 : 1;
      return {
        ...recorded,
        tasks: { ...state.tasks, [task.id]: { ...task, turns: { attempt, count } } },
      };
    }
    case "DeliveryLinked": {
      const delivery = state.deliveries[event.effectId];
      return delivery === undefined
        ? state
        : {
            ...state,
            deliveries: {
              ...state.deliveries,
              [event.effectId]: {
                ...delivery,
                runId: event.runId,
                ...(event.folded === true ? { folded: true as const } : {}),
              },
            },
          };
    }
    case "DeliveryClosed":
      return { ...state, deliveries: without(state.deliveries, event.effectId) };
    case "MateRunChanged":
      return { ...state, mate: { conversationId: event.mate, runId: event.runId } };
    case "ObservedUpTo":
      return { ...state, cursors: { ...state.cursors, [event.observed]: event.upTo } };
    case "LandingHeld":
      return {
        ...state,
        heldLandings:
          event.words === null
            ? without(state.heldLandings, event.taskId)
            : { ...state.heldLandings, [event.taskId]: event.words },
      };
    case "AttentionRaised":
      return {
        ...state,
        attention: [...state.attention.filter((row) => row.id !== event.row.id), event.row],
      };
    case "AttentionCleared":
      return { ...state, attention: state.attention.filter((row) => row.id !== event.id) };
    case "ErrorNoted":
      return { ...state, lastError: { text: event.text, about: event.about } };
    case "CrewConfigured":
      return { ...state, timing: event.timing };
    case "Due":
    case "MemoryChanged":
      return state;
  }
};
