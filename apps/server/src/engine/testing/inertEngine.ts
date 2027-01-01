/**
 * A test double of the Mate engine that runs nothing and serves nothing: for a graft's test that
 * only needs the service present, spread and overridden where the test reads the engine.
 *
 * @module engine/testing/inertEngine
 */
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";

import { EngineWireError, type EngineUnserved } from "@t3tools/contracts";

import { WakeRefused, type MateEngineService } from "../MateEngine.ts";
import type { EngineWireShape } from "../wire/EngineWire.ts";

const NOT_RUNNING = "The Mate engine is not running here.";

const unserved: EngineUnserved = {
  type: "unserved",
  reason: "not-on-engine",
  protocols: [],
  message: NOT_RUNNING,
};
const refused = () => Effect.succeed({ _tag: "Unserved" as const, unserved });

/** A wire that answers every read and call unserved. */
const unservedWire: EngineWireShape = {
  readArchived: () => Effect.fail(new EngineWireError({ message: NOT_RUNNING })),
  subscribe: () => Stream.make(unserved),
  subscribeRows: () => Stream.make(unserved),
  readEarlier: refused,
  readRun: refused,
  readDetail: refused,
  receipt: refused,
  settle: refused,
  recordPageHeight: refused,
  send: refused,
  stop: refused,
  continue: refused,
  answer: refused,
  dismiss: refused,
  steer: refused,
  switchModel: refused,
  setArchived: refused,
  setRuntimeMode: refused,
  assignAgent: refused,
  prepareSession: refused,
};

export const inertMateEngine: MateEngineService = {
  boot: () => Effect.succeed(Effect.void),
  conversations: Effect.succeed({ views: [], unread: [], complete: true }),
  leases: Effect.succeed({ leases: [], complete: true }),
  worksFor: () => Effect.succeed(null),
  conversation: () => Effect.succeed(undefined),
  assetContext: () => Effect.succeed(undefined),
  changes: Stream.empty,
  runEnds: Stream.empty,
  stopSessionsOn: () => Effect.void,
  replaceTools: () => Effect.succeed(true),
  wake: () => Effect.fail(new WakeRefused({ message: NOT_RUNNING })),
  runOutcome: () => Effect.succeed(undefined),
  wakesOf: () => Effect.succeed([]),
  wakeHeld: () => Effect.succeed(false),
  finishedCalls: () => Effect.succeed([]),
  assignAgent: () => Effect.succeed(false),
  callProgress: () => Effect.succeed(undefined),
  itemOfCall: () => Effect.succeed(undefined),
  callData: () => Effect.succeed([]),
  askedIn: () => Effect.succeed(undefined),
  sendCards: (_conversationId, after) => Effect.succeed({ cards: [], upTo: after }),
  proposalCards: (_conversationId, held) => Effect.succeed(held),
  scheduleAsks: (_conversationId, held) => Effect.succeed(held),
  lastDrawn: () => Effect.succeed(undefined),
  runOf: () => Effect.succeed(undefined),
  followUpRuns: () => Effect.succeed([]),
  replyRun: () => Effect.succeed(undefined),
  deliver: () =>
    Effect.succeed({
      _tag: "Rejected",
      rejection: { reason: "unknown", detail: NOT_RUNNING },
    }),
  loginBrief: () => Effect.undefined,
  taskTake: () => Effect.undefined,
  unbegunTakes: Effect.succeed([]),
  eventsAfter: () => Effect.succeed([]),
  owner: () => Option.none(),
  generation: () => Effect.succeed(undefined),
  wire: unservedWire,
};
