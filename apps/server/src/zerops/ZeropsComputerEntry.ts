// @effect-diagnostics nodeBuiltinImport:off
/**
 * Lets the person's computers into the project's private network, each with a key of its own
 * (`computer/entry.ts`): the words their lines carry, who asks, the way in once Zerops lists the key,
 * and the keys of forgotten computers taken off Zerops. Only a person's own session can add a key
 * there; the Mate's key reads the list and removes.
 *
 * @module ZeropsComputerEntry
 */
import * as NodeUtil from "node:util";

import type { ZeropsComputersState } from "@t3tools/contracts";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as PubSub from "effect/PubSub";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";
import { HttpClient } from "effect/http";

import { ServerConfig } from "../config.ts";
import { readComputerRecords } from "./computer/attach.ts";
import {
  type Answer,
  type Asking,
  keyForgotten,
  keyRemoved,
  keysToRemove,
  forgetKey,
  makeAsks,
  type Way,
  wayIn,
} from "./computer/entry.ts";
import { type ComputerPaths, computerPaths } from "./computer/record.ts";
import { watchFolder, type WatchFiles } from "./fileWatch.ts";
import { readJson, zeropsGet } from "./zeropsApiRead.ts";
import { zeropsDelete } from "./zeropsApiWrite.ts";
import { requestWithMateKey, ZeropsMateKey } from "./ZeropsMateKey.ts";

/** Several computers that ask at once are answered from one read of Zerops. */
const LIST_KEPT_MS = 2_000;
const REMOVE_AGAIN = "1 minute";

export interface EntryOptions {
  readonly paths: ComputerPaths;
  /** Zerops' list of the project's keys, as it answers it; nothing where it did not. */
  readonly list: Effect.Effect<unknown>;
  /** Whether Zerops has the key no longer. */
  readonly remove: (key: string) => Effect.Effect<boolean>;
  readonly watch: WatchFiles;
  readonly now?: () => number;
}

export class ZeropsComputerEntry extends Context.Service<
  ZeropsComputerEntry,
  {
    /** What the page shows of it; nothing outside a Zerops project. */
    readonly shown: Effect.Effect<ZeropsComputersState["entry"]>;
    /** Somebody asks, or no longer does. */
    readonly changes: Stream.Stream<void>;
    readonly answer: (asking: Asking) => Effect.Effect<Answer>;
    readonly refuse: (key: string) => Effect.Effect<void>;
    /** The way of a key the person has let in. */
    readonly wayOf: (key: string) => Effect.Effect<Way | "unreadable" | undefined>;
  }
>()("t3/zerops/ZeropsComputerEntry") {}

export const make = (options: EntryOptions) =>
  Effect.gen(function* () {
    const { paths } = options;
    const asks = makeAsks(options.now);
    const changed = yield* PubSub.sliding<void>(1);
    const reading = yield* Semaphore.make(1);
    let listed: { readonly at: number; readonly body: unknown } | undefined;
    const wayOf = (key: string) =>
      reading.withPermits(1)(
        Effect.gen(function* () {
          const now = yield* Clock.currentTimeMillis;
          if (listed === undefined || now - listed.at >= LIST_KEPT_MS) {
            listed = { at: now, body: yield* options.list };
          }
          return wayIn(listed.body, key);
        }),
      );
    const keysKept = () =>
      new Set(readComputerRecords(paths).computers.flatMap(({ key }) => key ?? []));
    const answer = (asking: Asking): Effect.Effect<Answer> =>
      Effect.gen(function* () {
        const { key } = asking;
        if (keyForgotten(paths, key)) {
          // To the line in its terminal it was turned away; to a connector that runs it is over.
          return { answer: asks.refused(asking) ? "refused" : "forgotten" };
        }
        const before = asks.shown();
        const said = asks.ask(asking);
        // A computer this Mate has may read its way again; a stranger's word costs Zerops no read.
        const ours = keysKept().has(key);
        if (said !== "waits" && !ours) return { answer: said };
        const way = yield* wayOf(key);
        if (way === undefined || way === "unreadable") {
          // Only now: one that is in already never stands before the person as one that asks.
          if (!NodeUtil.isDeepStrictEqual(before, asks.shown())) {
            yield* PubSub.publish(changed, undefined);
          }
          // Zerops said nothing of a computer this Mate has: that is no word against its key.
          return { answer: ours && way === "unreadable" ? "waits" : said };
        }
        asks.stands(key, "in");
        yield* PubSub.publish(changed, undefined);
        return { answer: "way", way };
      });

    /** Takes forgotten computers' keys off Zerops, again until each is gone, also after a restart. */
    const sweep = Effect.scoped(
      Effect.gen(function* () {
        const changes = yield* options.watch;
        while (true) {
          const left = keysToRemove(paths);
          for (const key of left) {
            if (yield* options.remove(key)) yield* Effect.sync(() => keyRemoved(paths, key));
          }
          yield* keysToRemove(paths).length === 0 ? changes.next : Effect.sleep(REMOVE_AGAIN);
        }
      }),
    ).pipe(
      Effect.catchCause((why) =>
        Effect.logWarning("zerops computers: a key's removal failed", why),
      ),
      Effect.andThen(Effect.sleep(REMOVE_AGAIN)),
      Effect.forever,
    );
    yield* Effect.forkScoped(sweep);

    return {
      shown: Effect.sync(() => {
        const kept = keysKept();
        return {
          word: asks.word(),
          // One let in stands here until it is a computer of this Mate's, or was one.
          asks: asks
            .shown()
            .filter(
              (ask) => ask.in !== true || !(kept.has(ask.key) || keyForgotten(paths, ask.key)),
            ),
        };
      }),
      changes: Stream.fromPubSub(changed),
      answer,
      refuse: (key) =>
        Effect.andThen(
          Effect.sync(() => {
            // It may have been let in before, and the press alone knows: its key leaves Zerops either way.
            if (asks.stands(key, "refused")) forgetKey(paths, key);
          }),
          Effect.asVoid(PubSub.publish(changed, undefined)),
        ),
      wayOf,
    } satisfies ZeropsComputerEntry["Service"];
  });

export const layer = Layer.effect(
  ZeropsComputerEntry,
  Effect.gen(function* () {
    const config = yield* ServerConfig;
    const zerops = config.zerops;
    if (zerops === undefined) {
      return {
        shown: Effect.undefined,
        changes: Stream.empty,
        answer: () => Effect.succeed<Answer>({ answer: "unknown" }),
        refuse: () => Effect.void,
        wayOf: () => Effect.undefined,
      } satisfies ZeropsComputerEntry["Service"];
    }
    const mateKey = yield* ZeropsMateKey;
    const http = yield* HttpClient.HttpClient;
    const url = `${zerops.apiBaseUrl}/project/${encodeURIComponent(zerops.projectId)}/vpn`;
    const paths = computerPaths(config.baseDir);
    const list = Effect.gen(function* () {
      const call = { op: "the project's VPN keys read", bound: "5 seconds" } as const;
      const { response } = yield* requestWithMateKey(mateKey, (token) =>
        zeropsGet({ url: `${url}/list`, token, ...call }),
      );
      return response?.status === 200 ? yield* readJson(response, call) : undefined;
    }).pipe(
      Effect.catch((error) =>
        Effect.as(Effect.logWarning(`zerops computers: ${error.reason}`), undefined),
      ),
      Effect.provideService(HttpClient.HttpClient, http),
    );
    return yield* make({
      paths,
      watch: watchFolder(paths.keys),
      list,
      remove: (key) =>
        Effect.gen(function* () {
          const op = "a forgotten computer's VPN key delete";
          const { response } = yield* requestWithMateKey(mateKey, (token) =>
            zeropsDelete({ url, token, body: { publicKey: key }, op }),
          );
          if (response?.status !== 200) return false;
          yield* Effect.logInfo("zerops computers: a forgotten computer's key left Zerops");
          return true;
        }).pipe(
          Effect.catch((error) =>
            Effect.as(Effect.logWarning(`zerops computers: ${error.reason}`), false),
          ),
          // Its answer may be lost, or say only that there was no such key: the list decides.
          Effect.flatMap((gone) =>
            gone
              ? Effect.succeed(true)
              : Effect.map(list, (body) => wayIn(body, key) === undefined),
          ),
          Effect.provideService(HttpClient.HttpClient, http),
        ),
    });
  }),
);
