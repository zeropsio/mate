/**
 * Tell HQ that a task taken on this Mate reached its agent, using the Mate's own key.
 *
 * @module ZeropsTakenTasks
 */
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import type { HqTaskStartedRequest } from "@t3tools/shared/hqIntake";

import * as ServerConfig from "../config.ts";
import type { TakenTaskAnswer } from "../engine/ports.ts";
import { ZeropsMateKey } from "./ZeropsMateKey.ts";

/** How long one word waits on HQ before it is told again. */
const TELL_WAIT = Duration.seconds(15);

const decodeRefusal = Schema.decodeUnknownOption(Schema.Struct({ code: Schema.String }));

/** HQ told of the Mate's taken tasks by its own key, as the engine's `TakenTasks` port takes it. */
export const make = Effect.gen(function* () {
  const config = yield* ServerConfig.ServerConfig;
  const mateKey = yield* ZeropsMateKey;
  const httpClient = yield* HttpClient.HttpClient;
  const started = ({
    taskId,
    conversationId,
  }: {
    readonly taskId: string;
    readonly conversationId: string;
  }): Effect.Effect<TakenTaskAnswer> =>
    Effect.gen(function* () {
      const environment = config.zerops;
      if (environment === undefined)
        return { outcome: "unreachable", why: "not a Zerops project" } as const;
      const key = yield* mateKey.read;
      if (key === undefined) return { outcome: "unreachable", why: "no Mate key" } as const;
      const request = HttpClientRequest.post(
        `${environment.hqOrigin}/api/mate/tasks/${encodeURIComponent(taskId)}/started`,
      ).pipe(
        HttpClientRequest.setHeaders({
          authorization: `Project ${key}`,
          accept: "application/json",
        }),
        HttpClientRequest.bodyJsonUnsafe({ conversationId } satisfies HqTaskStartedRequest),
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
  return { started };
});
