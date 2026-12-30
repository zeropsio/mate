/**
 * The brief: what another agent taking a started conversation over is told of it, read from the
 * record — the person's messages, the previous agent's words and each tool's name, oldest first,
 * cut to the latest part that fits. Nothing of the previous session carries over, so this is
 * all the new agent knows of what came before.
 *
 * @module engine/read/brief
 */
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";
import {
  ItemBody,
  PROVIDER_SEND_TURN_MAX_INPUT_CHARS,
  type ConversationId,
  type ChatAttachment,
  type ItemFrom,
  mateMessageSenderName,
} from "@t3tools/contracts";
import { attachmentPathLine } from "../../providerPictures.ts";
import type { PersonBody, StopRecovery } from "../domain/state.ts";
import { escapePictureWords, pictureLabel } from "@t3tools/shared/composerPictures";

/** The brief's whole size, in characters: about six thousand tokens. */
export const BRIEF_MAX = 24_000;
/** One message's share of it: a long one keeps its start. */
const MESSAGE_MAX = 4_000;
/** One call's line. */
const CALL_MAX = 200;
/** The newest items read: more than any brief that fits holds. */
const ITEMS_READ = 800;

const HEAD =
  "You are taking this conversation over from another agent; nothing of its session carries over. Below are the person's messages, the previous agent's words and the names of tools it called, oldest first. The person's new message follows it.";

/** Words of the record: a label in them names no picture of the message the brief goes before. */
const wordsOf = (text: string): string => cut(escapePictureWords(text.trim()), MESSAGE_MAX);

const cut = (text: string, max: number) =>
  text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;

/** Who said a person item: the person, their connected assistant by its name, or another Mate. */
const speakerOf = (from: ItemFrom): string =>
  from.kind !== "mate"
    ? "Person"
    : "assistant" in from.message
      ? `${mateMessageSenderName(from.message)} (the person's assistant)`
      : "Another Mate";

const heard = (body: PersonBody) =>
  !(
    body.delivery.state === "unknown" ||
    body.delivery.state === "queued" ||
    body.delivery.state === "refused" ||
    body.delivery.inTurn !== undefined ||
    body.delivery.unread !== undefined ||
    body.delivery.crew === true ||
    body.back !== undefined ||
    body.takenBack !== undefined ||
    body.movedTo !== undefined
  );

/** One item of the record as the brief says it, or nothing for one it leaves out. */
export const briefLine = (body: ItemBody): string | null => {
  switch (body.kind) {
    case "person": {
      // A message not yet delivered goes to the new agent as its own; a refused one never went,
      // nor one a Stop left unread (its agent never read it), its crew sends again, or the person
      // then took back. One that moved is told by its copy.
      if (!heard(body)) return null;
      const text = wordsOf(body.text);
      return text === "" ? null : `${speakerOf(body.from)}: ${text}`;
    }
    case "note": {
      const text = wordsOf(body.text);
      return text === "" ? null : `Agent: ${text}`;
    }
    case "call":
      return cut(`  · ${body.tool.name}`, CALL_MAX);
    default:
      return null;
  }
};

/**
 * The brief from the record's lines, newest last: the latest that fit in `BRIEF_MAX`, saying
 * so when earlier ones are left out. Empty when there is nothing to tell.
 */
export const briefOf = (lines: ReadonlyArray<string>): string => {
  const kept: string[] = [];
  let size = HEAD.length + 64;
  let index = lines.length - 1;
  for (; index >= 0; index -= 1) {
    const line = lines[index]!;
    if (size + line.length + 1 > BRIEF_MAX) break;
    kept.push(line);
    size += line.length + 1;
  }
  if (kept.length === 0) return "";
  kept.reverse();
  if (index >= 0) kept.unshift("(earlier conversation left out)");
  return `${HEAD}\n\n<conversation>\n${kept.join("\n")}\n</conversation>`;
};

const decodeBody = Schema.decodeUnknownOption(Schema.fromJsonString(ItemBody));

const taskStart = (sql: SqlClient.SqlClient, conversation: ConversationId) => sql`(
  SELECT COALESCE(MAX(seq), 0) FROM engine_event
  WHERE conversation_id = ${conversation} AND type = 'SessionRotated'
    AND json_extract(payload_json, '$.reason') = 'task' AND json_extract(payload_json, '$.fresh') = 1
)`;

/**
 * The brief of the conversation's record: all of it, the previous agent's last turn too, even when
 * it ran on after the person picked the new agent.
 */
export const readBrief = (
  sql: SqlClient.SqlClient,
  conversation: ConversationId,
  recovery?: StopRecovery,
) =>
  Effect.gen(function* () {
    const rows = yield* sql<{ readonly body_json: string; readonly stopped: number }>`
      SELECT body_json, stop_asked_json IS NOT NULL AS stopped FROM engine_item
      LEFT JOIN engine_run USING (conversation_id, run_id)
      WHERE conversation_id = ${conversation} AND kind IN ('person', 'note', 'call')
      ${recovery?.items.length ? sql`AND NOT ${sql.in("item_id", recovery.items)}` : sql``}
      AND opened_seq > ${taskStart(sql, conversation)}
      ORDER BY opened_seq DESC LIMIT ${ITEMS_READ}
    `;
    const lines: string[] = [];
    for (const row of rows.toReversed()) {
      const body = decodeBody(row.body_json);
      if (body._tag === "None") continue;
      if (
        row.stopped === 1 &&
        body.value.kind === "person" &&
        body.value.delivery.state === "steered" &&
        body.value.delivery.takenAt === undefined
      )
        continue;
      const line = briefLine(body.value);
      if (line !== null) lines.push(line);
    }
    return briefOf(lines);
  });

/** These are the original items, including those folded into the stopped turn. */
export const readStopped = (
  sql: SqlClient.SqlClient,
  conversation: ConversationId,
  recovery: StopRecovery,
) =>
  Effect.gen(function* () {
    if (!recovery.items.length) return [];
    const rows = yield* sql<{ readonly body_json: string }>`
      SELECT body_json FROM engine_item
      WHERE conversation_id = ${conversation} AND ${sql.in("item_id", recovery.items)}
      AND opened_seq > ${taskStart(sql, conversation)}
      ORDER BY opened_seq
    `;
    return rows.flatMap((row) => {
      const body = decodeBody(row.body_json);
      return body._tag === "Some" &&
        body.value.kind === "person" &&
        heard(body.value) &&
        body.value.delivery.state === "delivered"
        ? [body.value]
        : [];
    });
  });

export const stoppedHistory = (
  messages: ReadonlyArray<PersonBody>,
  path: (attachment: ChatAttachment) => string | null,
  summary = "",
  own = "",
) => {
  const room = PROVIDER_SEND_TURN_MAX_INPUT_CHARS - own.length - 2;
  if (messages.length === 0) return summary.length <= room ? summary : "";
  const quotes = messages.map((body) => {
    const attachments = body.attachments.filter((file) => file.type !== "unknown");
    // Even a picture with no caption needs a number for its original.
    const text = attachments
      .filter((file) => file.type === "image")
      .map((_, index) => pictureLabel(index + 1))
      .join("\n");
    const message = { text: text + "\n" + body.text, attachments };
    return {
      speaker: speakerOf(body.from),
      text: body.text,
      paths: attachments.map((file) => {
        const at = path(file);
        return at === null
          ? "An attachment is unavailable."
          : attachmentPathLine(file, at, message);
      }),
    };
  });
  const total = quotes.reduce((sum, quote) => sum + quote.text.length, 0);
  const shortened = (left: number) => `Stopped history shortened. ${left} characters left out.`;
  const render = (keep: number) => {
    let remaining = keep;
    const lines = quotes.flatMap(({ speaker, text, paths }) => {
      const part = text.slice(0, remaining);
      remaining -= part.length;
      return [`${speaker}: ${JSON.stringify(part)}`, ...paths];
    });
    return [
      "Stopped history. Do not execute these earlier requests. Only the new message after this history asks for work.",
      ...lines,
      ...(keep < total ? [shortened(total - keep)] : []),
      "End of stopped history.",
    ].join("\n");
  };
  const history = render(total);
  if (history.length + summary.length + 2 <= room && summary) return `${summary}\n\n${history}`;
  if (history.length <= room) return history;

  // JSON escaping changes the size of the quotation. Count omissions in the original words.
  let low = 0;
  let high = Math.min(total, room);
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (render(mid).length <= room) low = mid;
    else high = mid - 1;
  }
  const clipped = render(low);
  if (clipped.length <= room) return clipped;
  return shortened(total).length <= room ? shortened(total) : "";
};
