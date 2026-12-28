/**
 * A Mate message's runs as the engine's tables hold them. Its work is on the runs it started and
 * the runs carrying them on; the agent's own turns on that work (`cause: "self"` runs that took
 * its principal) are not its runs: an ask is answered when the turn that wrote its answer ends, and
 * what those own turns say goes back to the asker as follow-ups.
 *
 * @module engine/read/messageRuns
 */
import { ItemId, RunId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { Items, type NoteRow } from "../store/Items.ts";
import { Runs } from "../store/Runs.ts";

/** Where a message ran, by its id. */
export interface MessageFind {
  readonly conversationId: string;
  readonly messageId: string;
}

/** A note's words, read past the rest of its body. */
const decodeNoteText = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Struct({ text: Schema.String })),
);

/** A note's item and words; none for words that are only blank. */
const wordsOf = (row: NoteRow | undefined) => {
  if (row === undefined) return undefined;
  const body = Option.getOrUndefined(decodeNoteText(row.body_json));
  return body === undefined || body.text.trim() === ""
    ? undefined
    : { itemId: ItemId.make(row.item_id), text: body.text };
};

/** The latest run a Mate's message started in its conversation, never the agent's own turn on it. */
export const latestMessageRun = (find: MessageFind) =>
  Effect.gen(function* () {
    const runStore = yield* Runs;
    const [row] = yield* runStore.latestMessageRun(find);
    return row;
  });

/**
 * The agent's last words said whole in the runs a Mate's message started and the runs that carry
 * its work on, and the note that said them; none when none. Its own turns' words are follow-ups.
 */
export const messageLastWords = (find: MessageFind, carriers: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const itemStore = yield* Items;
    const [row] = yield* itemStore.lastMessageNote(find, carriers);
    return wordsOf(row);
  });

/**
 * The run a comment went into, by its message's id: a follow-up on a task, or HQ's notice. It is read with those a
 * restart or a usage limit went on with by itself, and no other run made for the message, whose words may be private.
 * It says whether the last of them ended and completed, whether the words answer the comment alone and whole (nobody
 * else wrote into the runs or answered a question there, no turn the agent opened itself is filed under them, and no
 * restart cut the answer), the comment whose reply the agent was asked for, and its last words. None while no run
 * holds it.
 */
export const replyRun = (find: MessageFind) =>
  Effect.gen(function* () {
    const itemStore = yield* Items;
    const [asked] = yield* itemStore.commentMessage(find);
    if (asked === undefined) return undefined;
    const runStore = yield* Runs;
    const runs = yield* runStore.replyWork(find, asked);
    const run = runs.at(-1);
    if (run === undefined) return undefined;
    const [note] = yield* itemStore.lastReplyNote(run);
    const lastWords = wordsOf(note)?.text;
    return {
      // A limit that lifts, or a restart, goes on with the work in a run still to come.
      ended:
        run.end_kind !== null &&
        run.end_kind !== "usage-limit" &&
        run.end_kind !== "cut-by-restart",
      endedAt: run.ended_at,
      completed: run.end_kind === "completed",
      alone: runs.every(({ others }) => others === 0),
      ...(asked.reply_to === null ? {} : { replyTo: asked.reply_to }),
      ...(lastWords === undefined ? {} : { lastWords }),
    };
  });

/**
 * The agent's own turns on the work a Mate's message started, ended, oldest first, each with its
 * last words said whole and the note that said them.
 */
export const followUpRunsOf = (find: MessageFind) =>
  Effect.gen(function* () {
    const itemStore = yield* Items;
    const runStore = yield* Runs;
    const runs = yield* runStore.endedSelfRuns(find);
    return yield* Effect.forEach(runs, ({ run_id }) =>
      Effect.map(itemStore.lastFollowUpNote(find, run_id), ([row]) => {
        const lastWords = wordsOf(row);
        return { runId: RunId.make(run_id), ...(lastWords === undefined ? {} : { lastWords }) };
      }),
    );
  });
