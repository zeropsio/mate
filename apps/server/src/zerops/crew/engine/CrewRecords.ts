import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";
import type { SqlError } from "effect/sql/SqlError";
import { CREW_FINISHED_TASK_STATES, type ConversationId } from "@t3tools/contracts";

import type { CrewMemoryChange, CrewMemoryEntry } from "../CrewMemory.ts";
import type { CrewEvent } from "./events.ts";
import type { TaskRecord } from "./state.ts";

interface MemoryEntryRow {
  readonly entry_id: string;
  readonly kind: string;
  readonly topic: string | null;
  readonly text: string;
  readonly paths_json: string;
  readonly verified_at: string | null;
  readonly from_assignment: string | null;
  readonly updated_at: string;
}

interface MemoryKindRow {
  readonly handle: string;
  readonly kind: string;
}

export class CrewRecords extends Context.Service<
  CrewRecords,
  {
    readonly memoryEntries: (
      ownerId: ConversationId,
      handle: string,
    ) => Effect.Effect<ReadonlyArray<MemoryEntryRow>, SqlError>;
    readonly memoryKinds: (
      ownerId: ConversationId,
    ) => Effect.Effect<ReadonlyArray<MemoryKindRow>, SqlError>;
    readonly putTask: (
      owner: ConversationId,
      task: TaskRecord,
      at: number,
    ) => Effect.Effect<void, SqlError>;
    readonly appendLog: (
      owner: ConversationId,
      event: CrewEvent,
      kind: string,
      payload: unknown,
    ) => Effect.Effect<void, SqlError>;
    readonly putMemory: (
      owner: ConversationId,
      handle: string,
      entry: CrewMemoryEntry,
    ) => Effect.Effect<void, SqlError>;
    readonly deleteMemory: (
      owner: ConversationId,
      handle: string,
      change: Extract<CrewMemoryChange, { kind: "delete" }>,
    ) => Effect.Effect<void, SqlError>;
  }
>()("t3/zerops/crew/engine/CrewRecords") {}

const CREW_LOG_KEPT = 500;
const json = (value: unknown): string => JSON.stringify(value);

export const layer = Layer.effect(
  CrewRecords,
  Effect.map(SqlClient.SqlClient, (sql) =>
    CrewRecords.of({
      memoryEntries: (ownerId, handle) =>
        sql<MemoryEntryRow>`
          SELECT entry_id, kind, topic, text, paths_json, verified_at, from_assignment, updated_at
          FROM engine_crew_memory WHERE owner_id = ${ownerId} AND handle = ${handle}
          ORDER BY CAST(substr(entry_id, 2) AS INTEGER), entry_id
        `,
      memoryKinds: (ownerId) =>
        sql<MemoryKindRow>`
        SELECT handle, kind FROM engine_crew_memory WHERE owner_id = ${ownerId}
      `,
      putTask: (owner, task, at) =>
        sql`
      INSERT INTO engine_crew_task (
        owner_id, task_id, number, handle, state, finished, updated_at, task_json
      ) VALUES (
        ${owner}, ${task.id}, ${task.number}, ${task.owner}, ${task.state},
        ${CREW_FINISHED_TASK_STATES.has(task.state) ? 1 : 0}, ${at}, ${json(task)}
      )
      ON CONFLICT (owner_id, task_id) DO UPDATE SET number = excluded.number,
        handle = excluded.handle, state = excluded.state, finished = excluded.finished,
        updated_at = excluded.updated_at, task_json = excluded.task_json
    `.pipe(Effect.asVoid),
      appendLog: (owner, event, kind, payload) =>
        Effect.gen(function* () {
          yield* sql`
        INSERT INTO engine_crew_log (owner_id, seq, at, kind, payload_json)
        VALUES (${owner}, ${event.seq}, ${event.at}, ${kind}, ${json(payload)})
        ON CONFLICT DO NOTHING
      `;
          yield* sql`
        DELETE FROM engine_crew_log WHERE owner_id = ${owner} AND seq < (
          SELECT seq FROM engine_crew_log WHERE owner_id = ${owner}
          ORDER BY seq DESC LIMIT 1 OFFSET ${CREW_LOG_KEPT - 1}
        )
      `;
        }),
      putMemory: (owner, handle, entry) =>
        sql`
          INSERT INTO engine_crew_memory (
            owner_id, handle, entry_id, kind, topic, text, paths_json, verified_at,
            from_assignment, updated_at
          ) VALUES (
            ${owner}, ${handle}, ${entry.id}, ${entry.kind}, ${entry.topic}, ${entry.text},
            ${json(entry.paths)}, ${entry.verifiedAt}, ${entry.fromAssignment}, ${entry.updatedAt}
          )
          ON CONFLICT (owner_id, handle, entry_id) DO UPDATE SET kind = excluded.kind,
            topic = excluded.topic, text = excluded.text, paths_json = excluded.paths_json,
            verified_at = excluded.verified_at, from_assignment = excluded.from_assignment,
            updated_at = excluded.updated_at
        `.pipe(Effect.asVoid),
      deleteMemory: (owner, handle, change) =>
        sql`
          DELETE FROM engine_crew_memory
          WHERE owner_id = ${owner} AND handle = ${handle} AND entry_id = ${change.id}
        `.pipe(Effect.asVoid),
    }),
  ),
);
