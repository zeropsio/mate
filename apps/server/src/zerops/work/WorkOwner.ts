/**
 * The work HQ hands the Mate, as an owner kind of the engine (`kind: "work"`): one owner,
 * {@link MATE_MESSAGES_OWNER}, holds every Mate message taken and not acknowledged
 * (`messageLifecycle.ts`). The engine keeps its record, its receipts and its recovery as it keeps a
 * conversation's; its one projection is each taken message by id, which admission reads
 * (`takenMessageOf`) without reaching the engine it admits runs for.
 *
 * @module zerops/work/WorkOwner
 */
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import { ConversationId, MateMessage } from "@t3tools/contracts";

import { type AnyDomain, type Domain, OwnerDomains, type Projection } from "../../engine/owners.ts";
import { WorkMessages } from "./WorkMessages.ts";
import {
  WORK_STATE_EPOCH,
  WorkEvent,
  decideMessage,
  evolveMessages,
  initialWorkState,
  type WorkCommand,
  type WorkEventDraft,
  type WorkState,
} from "./messageLifecycle.ts";

/** The work owners' ids: `work/…`, never a conversation's. */
const WORK_PREFIX = "work/";

/**
 * The command-id prefix of a worker's step (`MessageWork`): each is told once by this process and
 * taken again from the record at its next look, so the boot drops their receipts.
 */
export const WORK_STEP_PREFIX = "work-step:";

/** The one owner of the Mate's messages. */
export const MATE_MESSAGES_OWNER = ConversationId.make(`${WORK_PREFIX}mate-messages`);

const decodeEvent = Schema.decodeUnknownEffect(WorkEvent);
const encodeEvent = Schema.encodeUnknownEffect(WorkEvent);
const decodeMessage = Schema.decodeUnknownEffect(Schema.fromJsonString(MateMessage));
const encodeMessage = Schema.encodeEffect(Schema.fromJsonString(MateMessage));

export const workProjection = (
  messages: WorkMessages["Service"],
): Projection<WorkState, WorkEvent> => ({
  project: (event) =>
    Effect.gen(function* () {
      switch (event._tag) {
        case "MessageTaken": {
          // The message was decoded as it was taken: encoding it back cannot fail.
          const json = yield* Effect.orDie(encodeMessage(event.message));
          yield* messages.take(event, json);
          return;
        }
        case "MessageAcked":
          yield* messages.acknowledge(event);
          return;
        default:
          return;
      }
    }),
});

/** A taken message not acknowledged yet, by its id; none for another. */
export const takenMessageOf = (messageId: string) =>
  Effect.gen(function* () {
    const messages = yield* WorkMessages;
    const [row] = yield* messages.takenMessage(messageId);
    return row === undefined ? undefined : yield* decodeMessage(row.message_json);
  });

/** The work owner, as the engine hosts it. */
export const workDomain: Domain<WorkState, WorkCommand, WorkEvent, WorkEventDraft> = {
  kind: "work",
  owns: (owner) => owner.startsWith(WORK_PREFIX),
  stateEpoch: WORK_STATE_EPOCH,
  initial: initialWorkState,
  decide: (state, envelope) => decideMessage(state, envelope.command),
  evolve: evolveMessages,
  decode: (row) => decodeEvent(row),
  encode: (event) => encodeEvent(event),
  rowAgent: () => null,
  runOf: () => null,
  processCommandPrefixes: [WORK_STEP_PREFIX],
};

/** The engine's owner kinds besides the conversation: the work owner, then `others` (the crew's). */
export const ownerDomainsLayer = (others: ReadonlyArray<AnyDomain>) =>
  Layer.succeed(OwnerDomains, [workDomain, ...others]);
