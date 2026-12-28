/**
 * The schedules a conversation proposes on cards that its person neither made nor set aside, as the
 * record says it. Whether one was made since is HQ's to say.
 *
 * @module engine/read/scheduleAsks
 */
import type { ConversationId, MateAttentionSchedule } from "@t3tools/contracts";
import {
  scheduleAsksIn,
  type ScheduleAsksRead,
  withPersonsWords,
  withScheduleAsks,
} from "@t3tools/shared/scheduleAsks";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";

import { Items } from "../store/Items.ts";

import { ConversationRows } from "../store/ConversationRows.ts";

/** One proposal, by its card's key. */
export type ScheduleProposal = Omit<MateAttentionSchedule, "threadId" | "id"> & {
  readonly key: string;
};

/** What one message of the record says of the conversation's schedules. */
type Said = { readonly seq: number } & (
  | { readonly asks: ReadonlyArray<ScheduleProposal> }
  | { readonly words: string }
);

/** A conversation's proposals, and the messages that say them as read up to a place in its record. */
export interface ScheduleProposals {
  /** Those the person did not set aside, the oldest first. */
  readonly open: ReadonlyArray<ScheduleProposal>;
  /** By message: one that changes later takes the place of its earlier reading. */
  readonly said: ReadonlyMap<string, Said>;
  readonly upTo: number;
}

export const NO_PROPOSALS: ScheduleProposals = { open: [], said: new Map(), upTo: 0 };

/**
 * `held` brought to now by what `conversation`'s record gained since it: never the whole again. A
 * Not now that went back to its person, or moved into a later message, says nothing, as on the card.
 */
export const readScheduleAsks = (conversation: ConversationId, held: ScheduleProposals) =>
  Effect.gen(function* () {
    const conversationStore = yield* ConversationRows;
    const itemStore = yield* Items;
    // The place first: a message committed between the two reads is read again, never missed.
    const [head] = yield* conversationStore.head(conversation);
    const rows = yield* itemStore.scheduleChanges(conversation, held);
    const upTo = head?.head_seq ?? held.upTo;
    if (rows.length === 0) return { ...held, upTo } satisfies ScheduleProposals;
    const said = new Map(held.said);
    for (const { item_id: id, seq, at, kind, text, gone } of rows) {
      if (text === null || gone === 1) said.delete(id);
      else if (kind === "person") said.set(id, { seq, words: text });
      else {
        const since = DateTime.formatIso(DateTime.makeUnsafe(at));
        said.set(id, {
          seq,
          asks: scheduleAsksIn(text).map(({ key, name, rule, timeZone }) => ({
            key,
            name,
            rule: { ...rule, ...(timeZone === undefined ? {} : { timeZone }) },
            since,
          })),
        });
      }
    }
    let read: ScheduleAsksRead<ScheduleProposal> = { open: [], setAside: [] };
    for (const each of [...said.values()].toSorted((left, right) => left.seq - right.seq))
      read =
        "asks" in each ? withScheduleAsks(read, each.asks) : withPersonsWords(read, each.words);
    return { open: read.open, said, upTo } satisfies ScheduleProposals;
  });
