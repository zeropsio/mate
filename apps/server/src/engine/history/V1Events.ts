/**
 * A V1 thread as its events tell it. `orchestration_events` is the source of every V1 turn: the
 * projection tables V1 kept beside it were folded from these events, and they are gone on most
 * Mates. This module folds one thread's events the way V1's projectors did, into the skeleton and
 * bodies the history plan reads (V1History's shape), so a thread can be imported whole whether its
 * projection rows still exist or not. Read-only.
 *
 * @module engine/history/V1Events
 */
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";
import type { SqlError } from "effect/sql/SqlError";
import { isCompactCommandMessage } from "@t3tools/shared/userAsk";

import type { Entry, V1ActivityHead, V1Bodies, V1Skeleton, V1Turn } from "./v1.ts";

const TOOL_KINDS = new Set(["tool.started", "tool.updated", "tool.completed"]);
const TASK_KINDS = new Set(["task.started", "task.progress", "task.updated", "task.completed"]);

const idOf = (value: unknown): string | null =>
  typeof value === "string" && value.trim().length > 0 ? value.trim() : null;

/** The call or task an activity belongs to, keyed as V1's activity rows were. */
const v1ActivityKeys = (kind: string, payload: unknown) => {
  const record =
    typeof payload === "object" && payload !== null ? (payload as Record<string, unknown>) : null;
  const data = record?.data;
  return {
    callId: TOOL_KINDS.has(kind)
      ? (idOf(record?.toolCallId) ??
        idOf(
          typeof data === "object" && data !== null
            ? (data as Record<string, unknown>).toolCallId
            : null,
        ))
      : null,
    taskId: TASK_KINDS.has(kind) ? idOf(record?.taskId) : null,
  };
};

/** One row of `orchestration_events`, its payload parsed. */
export interface V1Event {
  readonly sequence: number;
  readonly type: string;
  readonly occurredAt: string;
  readonly commandId: string | null;
  readonly eventId: string;
  readonly payload: unknown;
}

/** What the import needs of a thread beside its plan. */
export interface V1ThreadMeta {
  readonly threadId: string;
  readonly projectId: string | null;
  readonly worktreePath: string | null;
  readonly createdAt: string | null;
  /** The thread's last event. */
  readonly updatedAt: string | null;
  readonly archivedAt: string | null;
  readonly deleted: boolean;
}

export interface V1Thread {
  readonly meta: V1ThreadMeta;
  readonly skeleton: V1Skeleton;
  /** Messages the import carries (V1's system lines aside): the count it must show back. */
  readonly messages: number;
  readonly bodies: (
    entries: ReadonlyArray<Entry>,
  ) => Effect.Effect<V1Bodies, SqlError, SqlClient.SqlClient>;
}

/** Kinds whose payload the plan reads whole; the rest is read by slice, from its event. */
const heavy = (kind: string) =>
  kind === "tool.started" ||
  kind === "tool.updated" ||
  kind === "tool.completed" ||
  kind === "tool.progress" ||
  kind.startsWith("task.");

/** How many events one read takes. */
const PAGE = 2000;

type Json = Record<string, unknown>;
const rec = (value: unknown): Json =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Json) : {};
const str = (value: unknown): string | null => (typeof value === "string" ? value : null);
const num = (value: unknown): number | null => (typeof value === "number" ? value : null);

const parse = (text: string | null): unknown => {
  if (text === null) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
};

interface Message {
  role: string;
  turnId: string | null;
  text: string;
  attachments: ReadonlyArray<unknown> | undefined;
  createdAt: string;
}

interface Activity {
  head: V1ActivityHead;
  /** The event holding a heavy kind's payload, read again by slice. */
  readonly at: number | null;
}

type Turn = { -readonly [K in keyof V1Turn]: V1Turn[K] };

const settledState = (status: string): "completed" | "interrupted" | "error" | null => {
  switch (status) {
    case "idle":
    case "ready":
      return "completed";
    case "error":
      return "error";
    case "interrupted":
    case "stopped":
      return "interrupted";
    default:
      return null;
  }
};

const requestIdOf = (payload: unknown) => str(rec(payload).requestId);

/**
 * The fold of one thread's events, in sequence order, as V1's projectors folded them into its
 * thread, message, activity, plan and turn rows (orchestration/Layers/ProjectionPipeline.ts, deleted
 * in 15eca83b5d): a `thread.created` begins the thread anew, a streaming message appends, a session
 * leaving "running" settles its turns.
 */
export const foldV1Thread = (threadId: string) => {
  let meta: { -readonly [K in keyof V1ThreadMeta]: V1ThreadMeta[K] } = {
    threadId,
    projectId: null,
    worktreePath: null,
    createdAt: null,
    updatedAt: null,
    archivedAt: null,
    deleted: false,
  };
  let messages = new Map<string, Message>();
  let activities = new Map<string, Activity>();
  let plans = new Map<string, V1ActivityHead>();
  let turns = new Map<string, Turn>();
  let pending: { messageId: string; requestedAt: string } | null = null;
  let session: { status: string; activeTurnId: string | null } | null = null;

  const turnOf = (turnId: string, base: Partial<Turn> & Pick<Turn, "state" | "requestedAt">) => {
    const turn: Turn = {
      key: turnId,
      turnId,
      pendingMessageId: null,
      startedAt: null,
      completedAt: null,
      ...base,
    };
    turns.set(turnId, turn);
    return turn;
  };

  const add = (event: V1Event) => {
    const p = rec(event.payload);
    meta.updatedAt = event.occurredAt;
    switch (event.type) {
      case "thread.created":
        meta = {
          ...meta,
          projectId: str(p.projectId),
          worktreePath: str(p.worktreePath),
          createdAt: str(p.createdAt) ?? event.occurredAt,
          archivedAt: null,
          deleted: false,
        };
        messages = new Map();
        activities = new Map();
        plans = new Map();
        turns = new Map();
        pending = null;
        session = null;
        return;
      case "thread.meta-updated":
        if (p.worktreePath !== undefined) meta.worktreePath = str(p.worktreePath);
        return;
      case "thread.archived":
        meta.archivedAt = str(p.archivedAt);
        return;
      case "thread.unarchived":
        meta.archivedAt = null;
        return;
      case "thread.deleted":
        meta.deleted = true;
        return;
      case "thread.message-sent":
        return messageSent(p);
      case "thread.proposed-plan-upserted": {
        const plan = rec(p.proposedPlan);
        const id = str(plan.id);
        if (id === null) return;
        plans.set(id, {
          id: "plan:" + id,
          kind: "proposed-plan",
          summary: "Proposed plan",
          turnId: str(plan.turnId),
          callId: null,
          taskId: null,
          createdAt: str(plan.createdAt) ?? event.occurredAt,
          sequence: null,
          payload: { planMarkdown: str(plan.planMarkdown) ?? "" },
        });
        return;
      }
      case "thread.activity-appended":
        return activityAppended(event, rec(p.activity));
      case "thread.turn-start-requested": {
        const held = pending === null ? undefined : messages.get(pending.messageId);
        if (held !== undefined && isCompactCommandMessage(held)) return;
        const messageId = str(p.messageId);
        if (messageId !== null)
          pending = { messageId, requestedAt: str(p.createdAt) ?? event.occurredAt };
        return;
      }
      case "thread.session-set":
        return sessionSet(event, rec(p.session));
      case "thread.turn-interrupt-requested": {
        const turnId = str(p.turnId);
        if (turnId === null) return;
        const at = str(p.createdAt) ?? event.occurredAt;
        const turn = turns.get(turnId);
        if (turn === undefined) {
          turnOf(turnId, { state: "interrupted", requestedAt: at, startedAt: at, completedAt: at });
          return;
        }
        turn.state = "interrupted";
        turn.completedAt ??= at;
        turn.startedAt ??= at;
        return;
      }
      default:
        return;
    }
  };

  const messageSent = (p: Json) => {
    const id = str(p.messageId);
    const role = str(p.role);
    if (id === null || role === null) return;
    const turnId = str(p.turnId);
    const text = str(p.text) ?? "";
    const createdAt = str(p.createdAt) ?? "";
    const updatedAt = str(p.updatedAt) ?? createdAt;
    const attachments = Array.isArray(p.attachments) ? (p.attachments as unknown[]) : undefined;
    const streaming = p.streaming === true;
    const before = messages.get(id);
    messages.set(id, {
      role,
      turnId,
      text: streaming
        ? (before?.text ?? "") + text
        : text.length === 0 && before !== undefined
          ? before.text
          : text,
      attachments: attachments ?? before?.attachments,
      createdAt: before?.createdAt ?? createdAt,
    });
    if (turnId === null || role !== "assistant") return;
    const stillRunning = session?.status === "running" && session.activeTurnId === turnId;
    const settles = !streaming && !stillRunning;
    const turn = turns.get(turnId);
    if (turn === undefined) {
      turnOf(turnId, {
        state: settles ? "completed" : "running",
        requestedAt: createdAt,
        startedAt: createdAt,
        completedAt: settles ? updatedAt : null,
      });
      return;
    }
    if (settles) {
      if (turn.state !== "interrupted" && turn.state !== "error") turn.state = "completed";
      turn.completedAt ??= updatedAt;
    }
    turn.startedAt ??= createdAt;
  };

  const activityAppended = (event: V1Event, a: Json) => {
    const id = str(a.id);
    const kind = str(a.kind);
    if (id === null || kind === null) return;
    if (
      (kind === "context-compaction" || kind === "provider.turn.start.failed") &&
      pending !== null &&
      pending.messageId === requestIdOf(a.payload)
    )
      pending = null;
    const keys = v1ActivityKeys(kind, a.payload);
    activities.set(id, {
      head: {
        id,
        kind,
        summary: str(a.summary) ?? "",
        turnId: str(a.turnId),
        callId: keys.callId,
        taskId: keys.taskId,
        createdAt: str(a.createdAt) ?? event.occurredAt,
        sequence: num(a.sequence),
        payload: heavy(kind) ? null : (a.payload ?? null),
      },
      at: heavy(kind) ? event.sequence : null,
    });
  };

  const sessionSet = (event: V1Event, s: Json) => {
    const status = str(s.status) ?? "";
    const activeTurnId = str(s.activeTurnId);
    const updatedAt = str(s.updatedAt) ?? event.occurredAt;
    session = { status, activeTurnId };
    const interruption = s.interruption;
    if (interruption !== undefined && interruption !== null) {
      activities.set(event.eventId, {
        head: {
          id: event.eventId,
          kind: "runtime.interrupted",
          summary: "Interrupted by a Mate restart",
          turnId: str(rec(interruption).turnId),
          callId: null,
          taskId: null,
          createdAt: updatedAt,
          sequence: event.sequence,
          payload: { interruption },
        },
        at: null,
      });
    }
    if (activeTurnId === null || status !== "running") {
      if (
        (status === "ready" &&
          event.commandId?.startsWith("server:provider-session-set:") === true) ||
        status === "error" ||
        status === "stopped" ||
        status === "interrupted"
      )
        pending = null;
      const settled = settledState(status);
      if (settled === null) return;
      const interrupted = str(rec(interruption).turnId);
      for (const turn of turns.values())
        if (turn.state === "running" || (interrupted === turn.turnId && turn.state === "error")) {
          turn.state = settled;
          turn.completedAt = updatedAt;
        }
      return;
    }
    for (const turn of turns.values())
      if (turn.turnId !== activeTurnId && turn.state === "running") {
        turn.state = "completed";
        turn.completedAt = updatedAt;
      }
    const turn = turns.get(activeTurnId);
    const from = pending?.requestedAt ?? event.occurredAt;
    if (turn === undefined) {
      turnOf(activeTurnId, {
        pendingMessageId: pending?.messageId ?? null,
        state: "running",
        requestedAt: from,
        startedAt: from,
      });
    } else {
      if (turn.state !== "completed" && turn.state !== "error") turn.state = "running";
      turn.pendingMessageId ??= pending?.messageId ?? null;
      turn.startedAt ??= from;
    }
    pending = null;
  };

  const done = () => {
    const allTurns: Array<V1Turn> = [...turns.values()];
    if (pending !== null)
      allTurns.push({
        key: "pending:" + pending.messageId,
        turnId: null,
        pendingMessageId: pending.messageId,
        state: "pending",
        requestedAt: pending.requestedAt,
        startedAt: null,
        completedAt: null,
      });
    const heads = [...messages].map(([id, message]) => ({
      id,
      role: message.role,
      turnId: message.turnId,
      createdAt: message.createdAt,
    }));
    const skeleton: V1Skeleton = {
      turns: allTurns,
      messages: heads,
      activities: [...[...activities.values()].map((activity) => activity.head), ...plans.values()],
    };
    const held = messages;
    const heavyAt = new Map(
      [...activities].flatMap(([id, activity]) =>
        activity.at === null ? [] : [[id, activity.at] as const],
      ),
    );
    const light = new Map([...activities].map(([id, activity]) => [id, activity.head] as const));
    const bodies = (entries: ReadonlyArray<Entry>) =>
      Effect.gen(function* () {
        const out: {
          messages: Map<string, { text: string; attachments: ReadonlyArray<unknown> }>;
          activities: Map<string, { kind: string; summary: string; payload: unknown }>;
        } = { messages: new Map(), activities: new Map() };
        const wanted: Array<number> = [];
        for (const entry of entries) {
          if (entry.kind === "message") {
            const message = held.get(entry.id);
            if (message !== undefined)
              out.messages.set(entry.id, {
                text: message.text,
                attachments: message.attachments ?? [],
              });
          }
          if (entry.kind === "call" || entry.kind === "work")
            for (const id of entry.ids) {
              const at = heavyAt.get(id);
              const head = light.get(id);
              if (at !== undefined) wanted.push(at);
              else if (head !== undefined)
                out.activities.set(id, {
                  kind: head.kind,
                  summary: head.summary,
                  payload: head.payload,
                });
            }
        }
        if (wanted.length > 0) {
          const sql = yield* SqlClient.SqlClient;
          for (let from = 0; from < wanted.length; from += 400) {
            const rows = yield* sql<{ readonly payload_json: string }>`
              SELECT payload_json FROM orchestration_events
              WHERE ${sql.in("sequence", wanted.slice(from, from + 400))}
            `;
            for (const row of rows) {
              const a = rec(rec(parse(row.payload_json)).activity);
              const id = str(a.id);
              if (id !== null)
                out.activities.set(id, {
                  kind: str(a.kind) ?? "",
                  summary: str(a.summary) ?? "",
                  payload: a.payload ?? null,
                });
            }
          }
        }
        return out satisfies V1Bodies;
      });
    return {
      meta: { ...meta },
      skeleton,
      messages: heads.filter((head) => head.role !== "system").length,
      bodies,
    } satisfies V1Thread;
  };

  return { add, done };
};

/** The threads `orchestration_events` holds, by the order they began. */
export const v1EventThreads = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ readonly threadId: string }>`
    SELECT stream_id AS "threadId" FROM orchestration_events
    WHERE aggregate_kind = 'thread' GROUP BY stream_id ORDER BY min(sequence)
  `;
  return rows.map((row) => row.threadId);
});

/** One thread's events, read a page at a time and folded. */
export const readV1Thread = (threadId: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const fold = foldV1Thread(threadId);
    let after = 0;
    for (;;) {
      const rows = yield* sql<{
        readonly sequence: number;
        readonly event_type: string;
        readonly occurred_at: string;
        readonly command_id: string | null;
        readonly event_id: string;
        readonly payload_json: string;
      }>`
        SELECT sequence, event_type, occurred_at, command_id, event_id, payload_json
        FROM orchestration_events
        WHERE aggregate_kind = 'thread' AND stream_id = ${threadId} AND sequence > ${after}
        ORDER BY sequence LIMIT ${PAGE}
      `;
      for (const row of rows)
        fold.add({
          sequence: row.sequence,
          type: row.event_type,
          occurredAt: row.occurred_at,
          commandId: row.command_id,
          eventId: row.event_id,
          payload: parse(row.payload_json),
        });
      if (rows.length < PAGE) break;
      after = rows[rows.length - 1]!.sequence;
    }
    return fold.done();
  });

/** Where the thread's relative paths resolve: its worktree, else its project's root. */
export const workspaceRootOf = (meta: V1ThreadMeta) =>
  Effect.gen(function* () {
    if (meta.worktreePath !== null) return meta.worktreePath;
    if (meta.projectId === null) return null;
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql<{ readonly root: string }>`
      SELECT workspace_root AS root FROM projection_projects WHERE project_id = ${meta.projectId}
    `;
    return rows[0]?.root ?? null;
  });
