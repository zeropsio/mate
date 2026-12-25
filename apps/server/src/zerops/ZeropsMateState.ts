/**
 * ZeropsMateState — this Mate's own state, asked of HQ when a reader needs it: its changes (which
 * Drafts are open, their branches, heads and titles), who asked for its stand-up with the persona
 * chosen then, and whether it is automated.
 *
 * HQ owns it. A reader asks at the moment that needs it (the crew at a start or a finish in a
 * Draft, the stand-up while it is not settled, the link while the Mate holds no word on whether it
 * is automated, a conflict notice whose change left its branch): `GET {hqOrigin}/api/mate/state`
 * with the parts they use ({@link STATE_PARTS})
 * under the Mate's own key (mate-hq `spec/protocol.md`, "Mate link"). The Mate keeps no copy: HQ
 * silent — no key, no answer within {@link STATE_WAIT}, anything but a `200` or a body this build
 * cannot read — answers `null`, which each reader words as HQ being unreachable, never a stale
 * state.
 *
 * @module ZeropsMateState
 */
import type { RunDraft } from "@t3tools/contracts";
import { type HqMateState, MateStateAnswer } from "@t3tools/shared/mateLink";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import * as HttpClient from "effect/http/HttpClient";

import * as ServerConfig from "../config.ts";
import { requestWithMateKey, ZeropsMateKey, type ZeropsMateKeyReader } from "./ZeropsMateKey.ts";

/** How long one ask waits on HQ. */
const STATE_WAIT = Duration.seconds(10);

const decodeStateAnswer = Schema.decodeUnknownOption(MateStateAnswer);

/**
 * The parts of HQ's state the readers use beside the Mate's own record (its stand-up's asker and
 * persona, whether it is automated): the application, its changes and its repositories' `main`
 * heads. HQ reads no other part (previews, inventory, problems, the Chief, starting candidates) for
 * them.
 */
export const STATE_PARTS = "app,changes,repos";

/** One ask of HQ for the Mate's state under its key; `null` while HQ does not answer. */
export const askState = (
  http: HttpClient.HttpClient,
  mateKey: ZeropsMateKeyReader,
  hqOrigin: string,
): Effect.Effect<HqMateState | null> =>
  requestWithMateKey(mateKey, (key) =>
    http.get(`${hqOrigin}/api/mate/state?parts=${STATE_PARTS}`, {
      headers: { authorization: `Project ${key}`, accept: "application/json" },
    }),
  ).pipe(
    Effect.flatMap(({ response }) =>
      response?.status === 200
        ? Effect.map(response.json, (body) =>
            Option.match(decodeStateAnswer(body), {
              onNone: () => null,
              onSome: (answer) => answer.mate,
            }),
          )
        : Effect.succeed(null),
    ),
    // A failed ask is HQ's silence, a read state of its own.
    Effect.result,
    Effect.map(Result.match({ onFailure: () => null, onSuccess: (state) => state })),
    Effect.timeoutOrElse({ duration: STATE_WAIT, orElse: () => Effect.succeed(null) }),
  );

/** The branch HQ names for `main` of each repository it lists; a repository not read is left out. */
const RepoBranches = Schema.Struct({ repos: Schema.Array(Schema.Unknown) });
const decodeRepoBranches = Schema.decodeUnknownOption(RepoBranches);
const decodeRepoBranch = Schema.decodeUnknownOption(
  Schema.Struct({ name: Schema.String, main: Schema.Struct({ branch: Schema.String }) }),
);

/** HQ's list of an application's repositories, as the branch each has for `main`. */
export const readMainBranches = (body: unknown): ReadonlyMap<string, string> =>
  new Map(
    Option.match(decodeRepoBranches(body), { onNone: () => [], onSome: ({ repos }) => repos })
      .flatMap((entry) => Option.toArray(decodeRepoBranch(entry)))
      .map(({ name, main }) => [name, main.branch] as const),
  );

/** One ask of HQ for the application's repositories under the Mate's key; empty while HQ is silent. */
const askMainBranches = (
  http: HttpClient.HttpClient,
  mateKey: ZeropsMateKeyReader,
  hqOrigin: string,
  appId: string,
): Effect.Effect<ReadonlyMap<string, string>> =>
  requestWithMateKey(mateKey, (key) =>
    http.get(`${hqOrigin}/api/apps/${encodeURIComponent(appId)}/repos`, {
      headers: { authorization: `Project ${key}`, accept: "application/json" },
    }),
  ).pipe(
    Effect.flatMap(({ response }) =>
      response?.status === 200
        ? Effect.map(response.json, readMainBranches)
        : Effect.succeed(NO_BRANCHES),
    ),
    Effect.result,
    Effect.map(Result.match({ onFailure: () => NO_BRANCHES, onSuccess: (read) => read })),
    Effect.timeoutOrElse({ duration: STATE_WAIT, orElse: () => Effect.succeed(NO_BRANCHES) }),
  );

const NO_BRANCHES: ReadonlyMap<string, string> = new Map();

export class ZeropsMateState extends Context.Service<
  ZeropsMateState,
  {
    /** The Mate's state as HQ answers now; `null` while HQ does not answer. */
    readonly current: Effect.Effect<HqMateState | null>;
    /**
     * The branch each repository of the Mate's application has for `main`, by name: GitHub's
     * default branch for one kept on GitHub. Empty while HQ does not answer.
     */
    readonly mainBranches: (appId: string) => Effect.Effect<ReadonlyMap<string, string>>;
  }
>()("t3/zerops/ZeropsMateState") {}

export const make = Effect.gen(function* () {
  const { zerops } = yield* ServerConfig.ServerConfig;
  const mateKey = yield* ZeropsMateKey;
  const http = yield* HttpClient.HttpClient;
  const current: Effect.Effect<HqMateState | null> =
    zerops === undefined ? Effect.succeed(null) : askState(http, mateKey, zerops.hqOrigin);
  return ZeropsMateState.of({
    current,
    mainBranches: (appId) =>
      zerops === undefined
        ? Effect.succeed(NO_BRANCHES)
        : askMainBranches(http, mateKey, zerops.hqOrigin, appId),
  });
});

/**
 * The Mate's open Draft of that number, named with the application HQ holds the Mate in, as its
 * state says; none while HQ is silent, for a Mate in no application, or where HQ lists no open
 * change of the Mate's by that number (merged, closed, or another application's).
 */
export const openDraftOf = (
  state: Pick<HqMateState, "appId" | "changes"> | null,
  number: number,
): RunDraft | undefined =>
  state?.appId == null ||
  !state.changes.some((change) => change.number === number && change.state === "open")
    ? undefined
    : { appId: state.appId, number };

/** The Mate's one way to its own state at HQ. */
export const layer = Layer.effect(ZeropsMateState, make);
