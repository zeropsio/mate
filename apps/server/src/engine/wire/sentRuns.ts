/**
 * A window's finished runs in their wire form, each encoded once and kept (`engine/store/runSent.ts`):
 * an opening reads them as they leave, and decodes, cuts and encodes only what is still moving.
 *
 * A run is made from its records in one transaction with the row that keeps it, and any write to
 * those records takes the row away, so a kept run is the run as it is.
 *
 * @module engine/wire/sentRuns
 */
import {
  type ConversationId,
  ENGINE_WIRE_BUDGETS,
  type Item,
  type Request,
  type RunId,
  type RunRecord,
} from "@t3tools/contracts";
import { CLOSED_CARD_RESULT_TOOLS } from "@t3tools/client-runtime/zerops/model";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { builtShape } from "../store/builtShapes.ts";
import { keepSentCards, keepSentRun, readSentRuns } from "../store/runSent.ts";
import { bytesOf, factsItem, fitItem, fitRequest, fitRun } from "./budget.ts";
import type { Records } from "./records.ts";
import { encodeSentItem, encodeSentRequest, encodeSentRun } from "./sentWindow.ts";

/**
 * What a kept run was made by: the hash of the records it carries and of the code that reads, cuts
 * and encodes them, which the build takes (`scripts/lib/state-shapes.ts`). A run another build's code
 * made is made again.
 */
const SHAPE = builtShape("sentRun");

/** Outcome items a run's first read asks for; the next is sized by what these weighed. */
const OUTCOME_FIRST_READ = 32;

/** A record in its wire form, with its bytes there. */
export interface SentRecord {
  readonly id: string;
  readonly seq: number;
  readonly bytes: number;
  readonly sent: object;
}

export interface SentItem extends SentRecord {
  /** A message, an ask or a crew card: it stays when a window over its budget gives up work. */
  readonly stays: boolean;
}

export interface SentRun extends SentRecord {
  readonly ordinal: number;
}

/** A finished run whole, as its row keeps it. */
export interface FinishedRun extends SentRun {
  /** The background work whose end woke it (`trigger.wokenBy`). */
  readonly wokenBy: ReadonlyArray<string>;
  /** Its closed card draws a result its items here do not carry. */
  readonly wantsCards: boolean;
  /** The tools a call of its own failed with. */
  readonly failed: ReadonlyArray<unknown>;
  readonly items: ReadonlyArray<SentItem>;
  readonly requests: ReadonlyArray<SentRecord>;
}

/** What a closed card draws from (`RunSummary.cards`), with the failed tools it was read with. */
interface Cards {
  readonly items: ReadonlyArray<object>;
  readonly more: boolean;
  readonly failed: ReadonlyArray<unknown>;
}

const sentOf = <A extends { readonly id: string; readonly seq: number }, E, R>(
  record: A,
  encoded: Effect.Effect<unknown, E, R>,
) =>
  Effect.map(encoded, (value): SentRecord => {
    const sent = value as object;
    return { id: record.id, seq: record.seq, bytes: bytesOf(sent), sent };
  });

export const sentRun = (run: RunRecord) =>
  Effect.map(sentOf(run, encodeSentRun(fitRun(run))), (record): SentRun => ({
    ...record,
    ordinal: run.ordinal,
  }));

export const sentItem = (item: Item) =>
  Effect.map(sentOf(item, encodeSentItem(fitItem(item))), (record): SentItem => ({
    ...record,
    stays:
      item.kind === "person" ||
      item.kind === "request" ||
      (item.kind === "note" && item.card !== undefined),
  }));

export const sentRequest = (request: Request) =>
  sentOf(request, encodeSentRequest(fitRequest(request)));

const sameTools = (a: ReadonlyArray<unknown>, b: ReadonlyArray<unknown>) =>
  a.length === b.length && a.every((tool) => b.includes(tool));

const written = (kept: FinishedRun | Cards): string => JSON.stringify(kept);
const readRun = (json: string) => JSON.parse(json) as FinishedRun;
const readKeptCards = (json: string) => JSON.parse(json) as Cards;

export const makeSentRuns = (records: Records) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;

    /** Encodes these runs of a conversation that ended, and keeps them. */
    const make = (conversation: ConversationId, runIds: ReadonlyArray<string>) =>
      Effect.gen(function* () {
        const own = yield* records.ownOf(conversation, runIds);
        return yield* Effect.forEach(
          own.runs.filter((run) => run.state === "ended"),
          (run) =>
            Effect.gen(function* () {
              const items = yield* Effect.forEach(
                own.items.filter((item) => item.runId === run.id),
                sentItem,
              );
              const finished: FinishedRun = {
                ...(yield* sentRun(run)),
                wokenBy: run.trigger.kind === "wake" ? (run.trigger.wokenBy ?? []) : [],
                wantsCards:
                  Object.keys(run.summary.calls).length > 0 && items.length < run.summary.items,
                failed: yield* records.failedTools(conversation, [run.id]),
                items,
                requests: yield* Effect.forEach(
                  own.requests.filter((request) => request.runId === run.id),
                  sentRequest,
                ),
              };
              yield* keepSentRun(sql, run.id, SHAPE, written(finished));
              return finished;
            }),
        );
      }).pipe(sql.withTransaction);

    /**
     * What a finished run's closed card draws from, as `engine.readRun` reads it
     * (`only: "outcome"`) from its start, each call's result as its facts (`factsItem`), within
     * `cardsBytes`: past it `more`.
     */
    const readCards = (
      conversation: ConversationId,
      runId: string,
      failed: ReadonlyArray<unknown>,
    ) =>
      Effect.gen(function* () {
        const items: Array<object> = [];
        let taken = 0;
        let afterSeq = 0;
        let limit = OUTCOME_FIRST_READ;
        for (;;) {
          const page = yield* records.runPage(conversation, runId as RunId, {
            afterSeq,
            only: "outcome",
            tools: CLOSED_CARD_RESULT_TOOLS,
            limit,
            failedTools: failed,
            runs: false,
          });
          for (const record of page.items) {
            const item = (yield* encodeSentItem(factsItem(record))) as object;
            const bytes = bytesOf(item) + 1;
            if (taken + bytes > ENGINE_WIRE_BUDGETS.cardsBytes)
              return { items, more: true, failed } satisfies Cards;
            items.push(item);
            taken += bytes;
          }
          if (!page.more || page.items.length === 0)
            return { items, more: false, failed } satisfies Cards;
          afterSeq = Math.max(...page.items.map((item) => item.seq));
          limit = ENGINE_WIRE_BUDGETS.runPageItems;
        }
      });

    /**
     * The finished runs among a window's groups, as they are sent, and what each one's closed card
     * draws. A run not kept yet (it ended since, one of its records changed, or other code
     * kept it) is made and kept here; one still going is not among them.
     */
    const open = (
      conversation: ConversationId,
      groups: ReadonlyArray<{ readonly runs: ReadonlyArray<string> }>,
    ) =>
      Effect.gen(function* () {
        const runIds = groups.flatMap((group) => group.runs);
        const kept = runIds.length === 0 ? [] : yield* readSentRuns(sql, runIds, SHAPE);
        const runs = new Map<string, FinishedRun>();
        const keptCards = new Map<string, { readonly json: string; readonly bytes: number }>();
        for (const row of kept) {
          runs.set(row.run_id, readRun(row.run_json));
          if (row.cards_json !== null)
            keptCards.set(row.run_id, { json: row.cards_json, bytes: row.cards_bytes });
        }
        const ended = yield* records.endedOf(runIds.filter((id) => !runs.has(id)));
        if (ended.length > 0)
          // A Mate whose disk is full keeps nothing, and still reads its conversation: a run not made
          // here is sent as one still going is.
          for (const run of yield* make(conversation, ended).pipe(
            Effect.catchCause((cause) =>
              Effect.logWarning("engine wire: finished runs were not kept", cause).pipe(
                Effect.as([]),
              ),
            ),
          ))
            runs.set(run.id, run);

        /** The tools a call failed with in a run's card, read once a group. */
        const failedIn = new Map<ReadonlyArray<string>, ReadonlyArray<unknown>>();
        const failedOf = (runId: string) =>
          Effect.gen(function* () {
            const card = groups.find((group) => group.runs.includes(runId))?.runs ?? [runId];
            const known = failedIn.get(card);
            if (known !== undefined) return known;
            const going = card.filter((id) => !runs.has(id));
            const failed = [
              ...new Set([
                ...card.flatMap((id) => runs.get(id)?.failed ?? []),
                ...(going.length === 0 ? [] : yield* records.failedTools(conversation, going)),
              ]),
            ];
            failedIn.set(card, failed);
            return failed;
          });

        /**
         * A run's cards when they fit in `room`, else `more` with none: the client reads them
         * after `synchronized`. None at all when they could not be read. Kept until one of the
         * run's records changes, or a tool fails in its card that had not.
         */
        const cardsOf = (run: FinishedRun, room: number) =>
          Effect.gen(function* () {
            const none = { cards: { items: [], more: true }, bytes: 0 };
            const held = keptCards.get(run.id);
            if (held !== undefined && held.bytes > room) return none;
            const failed = yield* failedOf(run.id);
            let cards = held === undefined ? undefined : readKeptCards(held.json);
            if (cards === undefined || !sameTools(cards.failed, failed))
              cards = yield* Effect.gen(function* () {
                const read = yield* readCards(conversation, run.id, failed);
                const bytes = bytesOf({ items: read.items, more: read.more });
                yield* keepSentCards(sql, run.id, SHAPE, written(read), bytes);
                return read;
              }).pipe(sql.withTransaction);
            const shown = { items: cards.items, more: cards.more };
            const bytes = bytesOf(shown);
            return bytes > room ? none : { cards: shown, bytes };
          }).pipe(
            Effect.catchCause((cause) =>
              Effect.logWarning("engine wire: a run's cards were not read", cause).pipe(
                Effect.as(undefined),
              ),
            ),
          );
        return { runs, cardsOf };
      });

    return { open };
  });
