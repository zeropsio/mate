/**
 * The conversation as an owner kind: its rules (`decide`), its fold (`evolve`), its record's codec
 * and its projections. It owns every id no other kind claims, except the crew's (`crew/…`) and the
 * work's (`work/…`).
 *
 * @module engine/conversationDomain
 */
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { EngineEvent, KnownEngineEvent } from "@t3tools/contracts";

import type { Domain } from "./owners.ts";
import { requestKeyOf } from "./store/receipts.ts";
import { projectConversation } from "./store/conversationProjections.ts";
import { reserveTaskTake } from "./store/takenTaskHolds.ts";
import type { Command, EventDraft } from "./domain/command.ts";
import { decide } from "./domain/decide.ts";
import { SIGNALS_COMMAND_PREFIX } from "./domain/ids.ts";
import { evolve } from "./domain/evolve.ts";
import { STATE_EPOCH, initialState, type ConversationState } from "./domain/state.ts";

const decodeEvent = Schema.decodeUnknownEffect(EngineEvent);
const encodeEvent = Schema.encodeUnknownEffect(KnownEngineEvent);

/** The crew's and the work's ids: never a conversation's. */
const OTHER_KINDS_PREFIXES = ["crew/", "work/"];

export const conversationDomain: Domain<ConversationState, Command, EngineEvent, EventDraft> = {
  kind: "conversation",
  owns: (owner) => !OTHER_KINDS_PREFIXES.some((prefix) => owner.startsWith(prefix)),
  stateEpoch: STATE_EPOCH,
  requestKey: (by, command) =>
    by.kind === "person" ? requestKeyOf(by.subject, command) : undefined,
  initial: initialState,
  decide,
  evolve,
  decode: (row) => decodeEvent(row),
  encode: (event) => encodeEvent(event),
  reserve: (events) => {
    const hold = events.find((event) => event._tag === "TaskTakeHeld");
    return hold === undefined ? Effect.succeed(undefined) : reserveTaskTake(hold);
  },
  project: (event, state) =>
    event._tag === "Unknown" ? Effect.void : projectConversation(event, state),
  rowAgent: (state) => state.agent,
  runOf: (event) => ("runId" in event && typeof event.runId === "string" ? event.runId : null),
  processCommandPrefixes: [SIGNALS_COMMAND_PREFIX],
};
