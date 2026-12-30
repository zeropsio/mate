/**
 * A snapshot already in its wire form: the server encodes each finished run once
 * (`sentRuns.ts`), so a window is put together from encoded records and leaves as it is, never
 * decoded and encoded again by the RPC. Clients read it by the contract's own schema.
 *
 * @module engine/wire/sentWindow
 */
import {
  ConversationHeader,
  EngineConversationFrame,
  type EngineWindow,
  Item,
  Request,
  RunRecord,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as SchemaTransformation from "effect/SchemaTransformation";

/** A `snapshot` frame whose header and records are encoded. */
export interface SentSnapshot {
  readonly type: "snapshot";
  readonly protocol: number;
  readonly epoch: number;
  readonly origin: string;
  readonly head: number;
  readonly header: unknown;
  readonly runs: ReadonlyArray<object>;
  readonly items: ReadonlyArray<object>;
  readonly requests: ReadonlyArray<object>;
  readonly window: EngineWindow;
}

export class SentWindow {
  readonly type = "snapshot";
  readonly sent: SentSnapshot;
  constructor(sent: SentSnapshot) {
    this.sent = sent;
  }
}

/** What the server sends of a conversation: a contract frame, or a window in its wire form. */
export const ServedConversationFrame = Schema.Union([
  Schema.instanceOf(SentWindow, {
    toCodecJson: () =>
      Schema.link<SentWindow>()(
        Schema.Any,
        SchemaTransformation.transform({
          decode: (sent: SentSnapshot) => new SentWindow(sent),
          encode: (window) => window.sent,
        }),
      ),
  }),
  EngineConversationFrame,
]);
export type ServedConversationFrame = typeof ServedConversationFrame.Type;

/** What a closed card draws (`RunSummary.cards`), its items encoded. */
export interface SentCards {
  readonly items: ReadonlyArray<object>;
  readonly more: boolean;
}

export const encodeSentRun = Schema.encodeEffect(Schema.toCodecJson(RunRecord));
export const encodeSentItem = Schema.encodeEffect(Schema.toCodecJson(Item));
export const encodeSentRequest = Schema.encodeEffect(Schema.toCodecJson(Request));
const decodeSentItems = Schema.decodeUnknownEffect(Schema.toCodecJson(Schema.Array(Item)));
/** A run's cards as its record carries them, for an answer the RPC encodes itself. */
export const decodeSentCards = (cards: SentCards) =>
  Effect.map(decodeSentItems(cards.items), (items) => ({ items, more: cards.more }));
export const encodeSentHeader = Schema.encodeEffect(Schema.toCodecJson(ConversationHeader));
