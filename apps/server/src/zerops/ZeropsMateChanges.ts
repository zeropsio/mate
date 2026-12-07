/**
 * ZeropsMateChanges — this Mate's own changes, asked of HQ when the crew needs them: which Drafts
 * are open, their branches, heads and titles.
 *
 * HQ owns them. The crew asks at the press that needs them (a start or a finish in a Draft):
 * `GET {hqOrigin}/api/mate/state` under the Mate's own key, the Mate's state as HQ reads it on
 * request (mate-hq `spec/protocol.md`, "Mate link"). The Mate keeps no copy: HQ silent — no key,
 * no answer within {@link CHANGES_WAIT}, anything but a `200` or a body this build cannot read —
 * answers `null`, which the crew words as HQ being unreachable, never a stale list.
 *
 * @module ZeropsMateChanges
 */
import { MateChange } from "@t3tools/shared/hqChanges";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import * as HttpClient from "effect/http/HttpClient";

import * as ServerConfig from "../config.ts";
import { requestWithMateKey, ZeropsMateKey } from "./ZeropsMateKey.ts";

/** How long one ask waits on HQ. */
export const CHANGES_WAIT = Duration.seconds(10);

/** What of HQ's `GET /api/mate/state` answer the crew reads: the Mate's changes. */
const StateAnswer = Schema.Struct({
  mate: Schema.Struct({ changes: Schema.Array(MateChange) }),
});
const decodeStateAnswer = Schema.decodeUnknownOption(StateAnswer);

export class ZeropsMateChanges extends Context.Service<
  ZeropsMateChanges,
  {
    /** The Mate's changes as HQ answers now; `null` while HQ does not answer. */
    readonly current: Effect.Effect<ReadonlyArray<MateChange> | null>;
  }
>()("t3/zerops/ZeropsMateChanges") {}

/** One ask of HQ: its answer, or its silence. */
type Asked =
  | { readonly kind: "answered"; readonly changes: ReadonlyArray<MateChange> }
  | { readonly kind: "silent" };
const SILENT: Asked = { kind: "silent" };

export const make = Effect.gen(function* () {
  const { zerops } = yield* ServerConfig.ServerConfig;
  const mateKey = yield* ZeropsMateKey;
  const http = yield* HttpClient.HttpClient;
  const ask: Effect.Effect<Asked> =
    zerops === undefined
      ? Effect.succeed(SILENT)
      : requestWithMateKey(mateKey, (key) =>
          http.get(`${zerops.hqOrigin}/api/mate/state`, {
            headers: { authorization: `Project ${key}`, accept: "application/json" },
          }),
        ).pipe(
          Effect.flatMap(({ response }) =>
            response?.status === 200
              ? Effect.map(response.json, (body) =>
                  Option.match(decodeStateAnswer(body), {
                    onNone: () => SILENT,
                    onSome: (answer): Asked => ({ kind: "answered", changes: answer.mate.changes }),
                  }),
                )
              : Effect.succeed(SILENT),
          ),
          // A failed ask is HQ's silence, a read state of its own.
          Effect.result,
          Effect.map(Result.match({ onFailure: (): Asked => SILENT, onSuccess: (asked) => asked })),
          Effect.timeoutOrElse({ duration: CHANGES_WAIT, orElse: () => Effect.succeed(SILENT) }),
        );
  // The crew's words for silence are `null`: HQ unreachable.
  const current = Effect.map(ask, (asked) => (asked.kind === "answered" ? asked.changes : null));
  return ZeropsMateChanges.of({ current });
});

/** The crew's one way to its Mate's changes. */
export const layer = Layer.effect(ZeropsMateChanges, make);
