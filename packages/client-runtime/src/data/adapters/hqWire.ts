/**
 * The HQ wire over today's HQ client: each segment a socket opened with the session
 * (`HqApi.openScopeSocket`), begun once the socket is open. HQ's planned segment end (`4410`)
 * ends the segment's messages; any other ending, and a sign-in HQ refuses, fails them with its
 * class.
 *
 * @module data/adapters/hqWire
 */
import { HQ_STREAM_SEGMENT_CLOSE, HqStreamRequest } from "@t3tools/shared/hqStream";
import * as Cause from "effect/Cause";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { HqError, type HqApi } from "../../zerops/hq/client.ts";
import { openTiming } from "../../zerops/openTiming.ts";
import type { PlatformSignals } from "../../zerops/knowledge/signals.ts";
import type { StreamFault } from "../streamMachine.ts";
import { accessEnded, SESSION_REFUSED_WORDS } from "../../zerops/hq/accessEnded.ts";
import { classifyHqClose, type HqWire } from "./hq.ts";
import { listenForWireWake } from "./wireWake.ts";
import { failureWords } from "@t3tools/shared/failureWords";

const encodeRequest = Schema.encodeSync(Schema.fromJsonString(HqStreamRequest));

/** The API renews rejected sessions before returning: its final refusal, or an outage. */
export function classifyHqCall(cause: unknown): StreamFault {
  const message = failureWords(cause, "The connection failed.");
  if (!(cause instanceof HqError) || cause.kind !== "refused")
    return {
      outcome: "transient",
      message,
      ...(cause instanceof HqError && cause.problems !== undefined
        ? { problems: cause.problems }
        : {}),
    };
  return {
    outcome: "definitive-refusal",
    message: accessEnded(cause) === "session-ended" ? SESSION_REFUSED_WORDS : message,
    code: cause.code,
    ...(cause.reason === undefined ? {} : { reason: cause.reason }),
    ...(cause.problems === undefined ? {} : { problems: cause.problems }),
  };
}

export function makeHqWire(
  api: Pick<HqApi, "openScopeSocket"> &
    Partial<
      Pick<HqApi, "picture" | "changeMetadata" | "changeCommits" | "reviewRelease" | "liveWorkPage">
    >,
  wakes?: PlatformSignals["listen"],
): HqWire {
  return {
    ...(api.reviewRelease === undefined
      ? {}
      : {
          releaseReview: (
            input: import("../families/hqReleaseReview.ts").ReleaseReviewRequest,
            prepared: boolean,
          ) =>
            Effect.tryPromise({
              try: (signal) => api.reviewRelease!(input.appId, input.request, signal, prepared),
              catch: classifyHqCall,
            }),
        }),
    ...(api.picture === undefined
      ? {}
      : {
          picture: (link: Parameters<HqApi["picture"]>[0]) =>
            Effect.tryPromise({
              try: (signal) => api.picture!(link, signal),
              catch: classifyHqCall,
            }),
        }),
    ...(api.changeMetadata === undefined
      ? {}
      : {
          metadata: (request: import("../families/hqChangeRead.ts").ChangeReadRequest) => {
            const version = request.snapshot?.version;
            const repo = request.snapshot?.repo;
            return Effect.tryPromise({
              try: (signal) =>
                api.changeMetadata!(request.link, signal, {
                  ...(repo === undefined ? {} : { repo }),
                  ...(version === undefined ? {} : { version }),
                  ...(request.versionsAfter === undefined
                    ? {}
                    : { versionsAfter: request.versionsAfter }),
                }),
              catch: (cause) => ({
                ...classifyHqCall(cause),
                ...(cause instanceof HqError && cause.code === "change_not_found"
                  ? { code: "not_found" }
                  : {}),
              }),
            });
          },
        }),
    ...(api.liveWorkPage === undefined
      ? {}
      : {
          liveWorkPage: (path: string) =>
            Effect.tryPromise({
              try: (signal) => api.liveWorkPage!(path, signal),
              catch: classifyHqCall,
            }),
        }),
    ...(api.changeCommits === undefined
      ? {}
      : {
          commits: (request: import("../families/hqChangeRead.ts").ChangeReadRequest) =>
            Effect.tryPromise({
              try: (signal) => api.changeCommits!(request.link, signal, request.snapshot),
              catch: (cause) => ({
                ...classifyHqCall(cause),
                ...(cause instanceof HqError && cause.code === "change_not_found"
                  ? { code: "not_found" }
                  : {}),
              }),
            }),
        }),
    open: (socketCreated) =>
      Effect.gen(function* () {
        const messages = yield* Queue.unbounded<string, StreamFault | Cause.Done>();
        const opened = Deferred.makeUnsafe<void, StreamFault>();
        const socket = yield* Effect.acquireRelease(
          Effect.tryPromise({
            try: (signal) =>
              api.openScopeSocket(
                {
                  open: () => void Deferred.doneUnsafe(opened, Effect.void),
                  message: (data) => void Queue.offerUnsafe(messages, data),
                  close: (code) => {
                    const fault = classifyHqClose(code);
                    Deferred.doneUnsafe(opened, Effect.fail(fault));
                    if (code === HQ_STREAM_SEGMENT_CLOSE.code) Queue.endUnsafe(messages);
                    else Queue.failCauseUnsafe(messages, Cause.fail(fault));
                  },
                },
                signal,
              ),
            catch: classifyHqCall,
          }),
          (held) => Effect.sync(() => held.close()),
        );
        yield* socketCreated;
        if (socket.navigationAsked === true)
          openTiming.asked("hq", socket.detailAsked === undefined ? 1 : 2);
        yield* Deferred.await(opened);
        yield* listenForWireWake(wakes, () => {
          Queue.failCauseUnsafe(
            messages,
            Cause.fail({
              outcome: "transient",
              message: "The connection ended when the tab woke.",
            }),
          );
        });
        return {
          messages: Stream.fromQueue(messages),
          send: (request) =>
            Effect.sync(() => {
              if (request.type === "subscribe" || request.type === "retry")
                openTiming.asked("hq", request.scopes?.length ?? 1);
              socket.send(encodeRequest(request));
            }),
          ...(socket.navigationAsked === true ? { navigationAsked: true as const } : {}),
          ...(socket.detailAsked === undefined ? {} : { detailAsked: socket.detailAsked }),
        };
      }),
  };
}
