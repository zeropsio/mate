import { personBodyWithFrom } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const Json = Schema.fromJsonString(Schema.Unknown);
const decodeJson = Schema.decodeUnknownEffect(Json);
/** A row's JSON as a record; none for one that does not parse, which the upgrade leaves as it was. */
const recordOf = (json: string) =>
  decodeJson(json).pipe(
    Effect.map((value) => (isRecord(value) ? Option.some(value) : Option.none())),
    Effect.orElseSucceed(() => Option.none<Record<string, unknown>>()),
  );
const jsonOf = Schema.encodeUnknownEffect(Json);

/** A stored event's payload with its person body (`ItemOpened`, `ItemUpdated`, `ItemClosed`) moved. */
export const payloadWithFrom = (payload: Record<string, unknown>): Record<string, unknown> =>
  isRecord(payload.body) && payload.body.kind === "person"
    ? { ...payload, body: personBodyWithFrom(payload.body) }
    : payload;

/**
 * Every stored person item says where it came from in one `from`: the events' bodies, which a
 * refold reads, and the items' bodies, which the reads and their SQL filters read. A conversation's
 * snapshot is not rewritten: the state's shape changed, so its key no longer matches and its first
 * load refolds it, as every shape change does. One pass over the events that hold a person body and
 * one over the person items.
 */
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const events = yield* sql<{ readonly gseq: number; readonly payload_json: string }>`
    SELECT gseq, payload_json FROM engine_event
    WHERE json_extract(payload_json, '$.body.kind') = 'person'
  `;
  for (const row of events) {
    const payload = yield* recordOf(row.payload_json);
    if (Option.isNone(payload)) continue;
    yield* sql`
      UPDATE engine_event SET payload_json = ${yield* jsonOf(payloadWithFrom(payload.value))}
      WHERE gseq = ${row.gseq}
    `;
  }
  const items = yield* sql<{ readonly item_id: string; readonly body_json: string }>`
    SELECT item_id, body_json FROM engine_item WHERE kind = 'person'
  `;
  for (const row of items) {
    const body = yield* recordOf(row.body_json);
    if (Option.isNone(body)) continue;
    yield* sql`
      UPDATE engine_item SET body_json = ${yield* jsonOf(personBodyWithFrom(body.value))}
      WHERE item_id = ${row.item_id}
    `;
  }
});
