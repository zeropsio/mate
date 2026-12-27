/**
 * Today's Zerops transport behind the data layer's `ZeropsWire` port: a receiver socket opened with
 * a fresh web-socket login, the platform's greeting awaited, a heartbeat that breaks a silent
 * socket, and the session's REST client for registrations and reads. It only translates and
 * classifies; when to open again is the supervisor's.
 *
 * @module data/adapters/zeropsWire
 */
import * as Cause from "effect/Cause";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Random from "effect/Random";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { classifyHttp, type ZeropsWire } from "./zerops.ts";
import type { StreamFault } from "../streamMachine.ts";
import { ZeropsApiError } from "../../zerops/errors.ts";
import { unreadableRefusal, type ZeropsApiClient } from "../../zerops/api.ts";
import type { PlatformWatchSocket } from "../../zerops/data/platformSocket.ts";
import type { PlatformSignals } from "../../zerops/knowledge/signals.ts";
import { listenForWireWake } from "./wireWake.ts";

const PUBLIC_WS_PATH = "/api/rest/public/web-socket";
/** Today's heartbeat (`policy.ts`): a ping this often, and a socket whose pong is this late is gone. */
const HEARTBEAT_EVERY_MS = 15_000;
const PONG_DEADLINE_MS = 8_000;

export type ZeropsWireClient = Pick<
  ZeropsApiClient,
  "baseUrl" | "exchangeWebSocketToken" | "requestData" | "renewHeldSession"
> &
  Partial<Pick<ZeropsApiClient, "verifiedUser">>;

const transient = (message: string): StreamFault => ({ outcome: "transient", message });

/** How a failed Zerops request classifies. */
export function zeropsFault(cause: unknown): StreamFault {
  if (!(cause instanceof ZeropsApiError)) return transient(String(cause));
  // Nothing was decided: the read is asked again, and no access ends on it.
  if (unreadableRefusal(cause)) return transient(cause.message);
  if (cause.status !== null)
    return classifyHttp(cause.status, cause.retryAfterMs ?? undefined, cause.message);
  switch (cause.kind) {
    case "expired-session":
      return { outcome: "recoverable-session", message: cause.message };
    case "forbidden":
      return { outcome: "authoritative-denial", message: cause.message };
    case "invalid-input":
    case "not-found":
      return { outcome: "definitive-refusal", message: cause.message };
    default:
      return transient(cause.message);
  }
}

/**
 * The session repaired once, as every request repairs it after a 401. A refresh the platform
 * refuses ends the session (`renewHeldSession`) and refuses the link: nothing will repair it until
 * the person signs in again, and nothing retries it.
 */
export const repairZeropsSession = (client: ZeropsWireClient): Effect.Effect<void, StreamFault> =>
  Effect.tryPromise({
    try: () => client.renewHeldSession(),
    catch: (cause) => {
      const fault = zeropsFault(cause);
      return fault.outcome === "recoverable-session"
        ? { outcome: "definitive-refusal", message: fault.message }
        : fault;
    },
  });

const Typed = Schema.Struct({ type: Schema.String });
const decodeJson = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Unknown));
const decodeTyped = Schema.decodeUnknownOption(Typed);
const PING = Schema.encodeSync(Schema.fromJsonString(Typed))({ type: "ping" });

/** A frame's `type`, or nothing for one that is not a typed JSON object. */
const typeOf = (data: unknown): string | undefined =>
  Option.getOrUndefined(decodeTyped(data))?.type;

/**
 * A failed request: its HTTP status where it had one, and how it classifies. The platform answers
 * a read of a project it no longer has `projectNotFound`, at `400` or `404`, and `status` says 404
 * for it, the one code that proves a project gone. Any other 404 has `status` null and fails the read.
 */
interface RequestFailure {
  readonly status: number | null;
  readonly fault: StreamFault;
}

/** A fresh receiver id: a random (version 4) UUID, as today's receivers use. */
const receiverId: Effect.Effect<string> = Effect.map(
  Effect.forEach(Array.from({ length: 16 }), () => Random.nextIntBetween(0, 255)),
  (bytes) => {
    bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
    bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
    const hex = bytes.map((byte) => byte.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  },
);

/**
 * The code Zerops answers a read of a gone entity with (`<entity>NotFound` at `400`, measured, or
 * `404`): only the entity a path reads is proven gone by its own code, never by another's.
 */
const NOT_FOUND_CODES: ReadonlyArray<readonly [RegExp, string]> = [
  [/^\/project\/[^/?]+$/u, "projectNotFound"],
  [/^\/service-stack\/[^/?]+$/u, "serviceStackNotFound"],
  [/^\/process\/[^/?]+$/u, "processNotFound"],
];

const notFoundCodeOf = (path: string): string | undefined =>
  NOT_FOUND_CODES.find(([pattern]) => pattern.test(path))?.[1];

/**
 * A failed read's status: 404 only for the path's own not-found code, whatever status carried it,
 * and none for a refusal that names no reason.
 */
const statusOf = (path: string, cause: ZeropsApiError): number | null => {
  if (cause.code !== null && notFoundCodeOf(path) === cause.code) return 404;
  return cause.status === 404 || unreadableRefusal(cause) ? null : cause.status;
};

export function makeZeropsWire(options: {
  readonly client: ZeropsWireClient;
  readonly makeSocket?: (url: string) => PlatformWatchSocket;
  readonly wakes?: PlatformSignals["listen"];
}): ZeropsWire {
  const { client } = options;
  const makeSocket =
    options.makeSocket ?? ((url: string) => new WebSocket(url) as unknown as PlatformWatchSocket);
  const request = (
    path: string,
    init: { readonly method: "GET" | "POST"; readonly body?: unknown },
  ) =>
    Effect.tryPromise({
      try: (signal) =>
        client.requestData({
          path,
          method: init.method,
          ...(init.body === undefined ? {} : { body: init.body }),
          operationKind: "read",
          signal,
          background: true,
        }),
      catch: (cause): RequestFailure => ({
        status: cause instanceof ZeropsApiError ? statusOf(path, cause) : null,
        fault: zeropsFault(cause),
      }),
    });

  /** The owner's answer to "gone or not yours?" is a status, not a failure. */
  const get = (path: string, search?: Readonly<Record<string, unknown>>) =>
    request(path, search === undefined ? { method: "GET" } : { method: "POST", body: search }).pipe(
      Effect.map((body) => ({ status: 200, body })),
      Effect.catch(({ status, fault }) =>
        status === 404 || status === 403
          ? Effect.succeed({ status, body: null })
          : Effect.fail(fault),
      ),
    );

  /** The verifying read already handed out: it answers one first read, never a later one. */
  let heldTaken: unknown = null;
  return {
    // Verifying the session reads `/user/info`; that answer, or its wait, is the account's, for this
    // session only, and for its first reader only: a later read may follow our own write.
    held: (path) => {
      if (path !== "/user/info") return undefined;
      const verified = client.verifiedUser?.();
      if (verified == null || verified === heldTaken) return undefined;
      heldTaken = verified;
      return Effect.map(
        Effect.tryPromise({ try: () => verified, catch: zeropsFault }),
        ({ user, atMs }) => ({ body: user, atMs }),
      );
    },
    // The session's REST client alone: no web-socket login, no receiver.
    read: get,
    open: Effect.fn(function* () {
      const id = yield* receiverId;
      const { webSocketToken } = yield* Effect.tryPromise({
        try: (signal) => client.exchangeWebSocketToken(signal),
        catch: zeropsFault,
      });
      const frames = yield* Queue.unbounded<unknown, StreamFault>();
      const greeted = yield* Deferred.make<void, StreamFault>();
      const pongs = yield* Queue.sliding<void>(1);
      const base = client.baseUrl.replace(/\/+$/, "").replace(/^http/i, "ws");
      const socket = makeSocket(`${base}${PUBLIC_WS_PATH}/${id}/${webSocketToken}`);
      const broken = (message: string) => {
        Deferred.doneUnsafe(greeted, Effect.fail(transient(message)));
        Queue.failCauseUnsafe(frames, Cause.fail(transient(message)));
      };
      socket.onmessage = ({ data }) => {
        const frame = Option.getOrUndefined(decodeJson(data));
        if (!Deferred.isDoneUnsafe(greeted)) {
          if (typeOf(frame) === "SocketSuccess") Deferred.doneUnsafe(greeted, Effect.void);
          else broken("The receiver's greeting was not SocketSuccess.");
          return;
        }
        if (typeOf(frame) === "pong") Queue.offerUnsafe(pongs, undefined);
        else Queue.offerUnsafe(frames, frame);
      };
      socket.onclose = () => broken("The receiver's socket closed.");
      socket.onerror = () => broken("The receiver's socket failed.");
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          socket.onmessage = null;
          socket.onclose = null;
          socket.onerror = null;
          socket.onopen = null;
          socket.close();
        }),
      );
      yield* Deferred.await(greeted);
      const wakes = yield* Queue.sliding<void>(1);
      yield* listenForWireWake(options.wakes, () => Queue.offerUnsafe(wakes, undefined));
      const waitForWake = Queue.take(wakes);
      const nextPing = Effect.timeoutOption(waitForWake, HEARTBEAT_EVERY_MS);
      const pongOrWake = Effect.raceFirst(
        Queue.take(pongs).pipe(Effect.as("pong" as const)),
        waitForWake.pipe(Effect.as("wake" as const)),
      ).pipe(Effect.timeoutOption(PONG_DEADLINE_MS));
      // One heartbeat owns sends and deadlines. A wake also replaces a ping outstanding from
      // before sleep, so the receiver gets a fresh deadline to answer.
      yield* Effect.forkScoped(
        Effect.gen(function* () {
          yield* nextPing;
          while (true) {
            yield* Queue.clear(pongs);
            socket.send(PING);
            const answer = yield* pongOrWake;
            if (Option.isNone(answer)) {
              broken("The receiver missed its pong deadline.");
              return;
            }
            if (answer.value === "pong") yield* nextPing;
          }
        }),
      );
      return {
        receiverId: id,
        frames: Stream.fromQueue(frames),
        post: (path, body) =>
          request(path, { method: "POST", body }).pipe(Effect.mapError(({ fault }) => fault)),
        get: (path) => get(path),
      };
    }),
  };
}
