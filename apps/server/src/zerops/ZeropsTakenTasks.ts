/**
 * What the Mate reads and tells HQ about tasks under its project key.
 * `GET {hqOrigin}/api/mate/tasks` confirms the task of a follow-up is still taken here.
 * `GET {hqOrigin}/api/mate/tasks/attachments/:id` reads a picture a task's brief names, one of the
 * Mate's own application (`404` for any other, or none); HQ's answer comes within `TELL_WAIT`.
 * `POST {hqOrigin}/api/mate/tasks/:taskId/started {conversationId}`, its brief reached the agent;
 * `POST {hqOrigin}/api/mate/tasks/:taskId/change {repo, number}`, a change of this Mate linked to it;
 * `POST {hqOrigin}/api/mate/tasks/:taskId/progress {seq, state, done, total}`, the progress of the
 * crew run for it.
 * HQ answers `204` once kept (a start or a link it holds already included) and refuses a task not
 * taken on this Mate, or a change not this Mate's own or not open; an HQ from before a route answers
 * it `404`, a refusal like any other.
 *
 * @module ZeropsTakenTasks
 */
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import type {
  HqTaskChangeRequest,
  HqTaskProgressRequest,
  HqTaskStartedRequest,
} from "@t3tools/shared/hqIntake";

import * as ServerConfig from "../config.ts";
import { PROVIDER_SEND_TURN_MAX_IMAGE_BYTES } from "@t3tools/contracts";

import type { TaskPictureFetch } from "@t3tools/shared/taskPictures";

import type { TakenTaskAnswer } from "../engine/ports.ts";
import { ZeropsMateKey } from "./ZeropsMateKey.ts";

/** How long one word waits on HQ before it is told again. */
const TELL_WAIT = Duration.seconds(15);

const decodeRefusal = Schema.decodeUnknownOption(Schema.Struct({ code: Schema.String }));
const decodeOpenTasks = Schema.decodeUnknownOption(
  Schema.Struct({
    tasks: Schema.Array(
      Schema.Struct({
        id: Schema.String,
        state: Schema.String,
        taker: Schema.optionalKey(
          Schema.NullOr(Schema.Struct({ kind: Schema.String, mateProjectId: Schema.String })),
        ),
      }),
    ),
  }),
);

/** HQ told of the Mate's taken tasks by its own key, as the engine's `TakenTasks` port takes it. */
export const make = Effect.gen(function* () {
  const config = yield* ServerConfig.ServerConfig;
  const mateKey = yield* ZeropsMateKey;
  const httpClient = yield* HttpClient.HttpClient;
  const isTakenHere = (taskId: string) =>
    Effect.gen(function* () {
      const environment = config.zerops;
      if (environment === undefined) return null;
      const key = yield* mateKey.read;
      if (key === undefined) return null;
      const response = yield* httpClient.execute(
        HttpClientRequest.get(`${environment.hqOrigin}/api/mate/tasks`).pipe(
          HttpClientRequest.setHeaders({
            authorization: `Project ${key}`,
            accept: "application/json",
          }),
        ),
      );
      if (response.status !== 200) return null;
      const answer = decodeOpenTasks(yield* response.json);
      if (Option.isNone(answer)) return null;
      return answer.value.tasks.some(
        ({ id, state, taker }) =>
          id === taskId &&
          state === "taken" &&
          taker?.kind === "person" &&
          taker.mateProjectId === environment.projectId,
      );
    }).pipe(
      Effect.orElseSucceed(() => null),
      Effect.timeoutOrElse({ duration: TELL_WAIT, orElse: () => Effect.succeed(null) }),
    );

  /** `POST` of `body` to the task's `verb` on the Mate door, as HQ answered it. */
  const tell = (taskId: string, verb: "started" | "change" | "progress", body: object) =>
    Effect.gen(function* () {
      const environment = config.zerops;
      if (environment === undefined)
        return { outcome: "unreachable", why: "not a Zerops project" } as const;
      const key = yield* mateKey.read;
      if (key === undefined) return { outcome: "unreachable", why: "no Mate key" } as const;
      const request = HttpClientRequest.post(
        `${environment.hqOrigin}/api/mate/tasks/${encodeURIComponent(taskId)}/${verb}`,
      ).pipe(
        HttpClientRequest.setHeaders({
          authorization: `Project ${key}`,
          accept: "application/json",
        }),
        HttpClientRequest.bodyJsonUnsafe(body),
      );
      return yield* httpClient.execute(request).pipe(
        Effect.flatMap((response): Effect.Effect<TakenTaskAnswer, unknown> =>
          response.status === 204 || response.status === 200
            ? Effect.succeed({ outcome: "kept" })
            : response.status >= 500
              ? Effect.succeed({ outcome: "unreachable", why: `status ${response.status}` })
              : response.json.pipe(
                  Effect.orElseSucceed(() => null),
                  Effect.map((answer): TakenTaskAnswer => ({
                    outcome: "refused",
                    status: response.status,
                    code: Option.match(decodeRefusal(answer), {
                      onNone: () => null,
                      onSome: (refusal) => refusal.code,
                    }),
                  })),
                ),
        ),
        Effect.orElseSucceed((): TakenTaskAnswer => ({
          outcome: "unreachable",
          why: "unreachable",
        })),
        Effect.timeoutOrElse({
          duration: TELL_WAIT,
          orElse: () =>
            Effect.succeed<TakenTaskAnswer>({ outcome: "unreachable", why: "timed out" }),
        }),
      );
    });
  /** A picture a task's brief names, by HQ's id, read through the Mate door. */
  const picture = (id: string): Effect.Effect<TaskPictureFetch> =>
    Effect.gen(function* () {
      const environment = config.zerops;
      if (environment === undefined) return { kind: "unreachable" } as const;
      const key = yield* mateKey.read;
      if (key === undefined) return { kind: "unreachable" } as const;
      const response = yield* httpClient.execute(
        HttpClientRequest.get(
          `${environment.hqOrigin}/api/mate/tasks/attachments/${encodeURIComponent(id)}`,
        ).pipe(
          HttpClientRequest.setHeaders({ authorization: `Project ${key}`, accept: "image/*" }),
        ),
      );
      if (response.status === 404) return { kind: "gone" } as const;
      if (response.status !== 200) return { kind: "unreachable" } as const;
      // One past what a turn takes is never read whole.
      const length = Number(response.headers["content-length"] ?? Number.NaN);
      if (length > PROVIDER_SEND_TURN_MAX_IMAGE_BYTES) return { kind: "too-large" } as const;
      const bytes = new Uint8Array(yield* response.arrayBuffer);
      if (bytes.byteLength > PROVIDER_SEND_TURN_MAX_IMAGE_BYTES)
        return { kind: "too-large" } as const;
      const mimeType = (response.headers["content-type"] ?? "").split(";")[0]!.trim().toLowerCase();
      return { kind: "read", bytes, mimeType } as const;
    }).pipe(
      Effect.orElseSucceed((): TaskPictureFetch => ({ kind: "unreachable" })),
      Effect.timeoutOrElse({
        duration: TELL_WAIT,
        orElse: () => Effect.succeed<TaskPictureFetch>({ kind: "unreachable" }),
      }),
    );
  return {
    isTakenHere,
    picture,
    started: (input: {
      readonly taskId: string;
      readonly conversationId: string;
    }): Effect.Effect<TakenTaskAnswer> =>
      tell(input.taskId, "started", {
        conversationId: input.conversationId,
      } satisfies HqTaskStartedRequest),
    link: (input: {
      readonly taskId: string;
      readonly repo: string;
      readonly number: number;
    }): Effect.Effect<TakenTaskAnswer> =>
      tell(input.taskId, "change", {
        repo: input.repo,
        number: input.number,
      } satisfies HqTaskChangeRequest),
    progress: ({ taskId, ...word }: { readonly taskId: string } & HqTaskProgressRequest) =>
      tell(taskId, "progress", word satisfies HqTaskProgressRequest),
  };
});
