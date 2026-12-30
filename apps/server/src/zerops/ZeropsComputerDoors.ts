// @effect-diagnostics nodeBuiltinImport:off
import * as NodeFS from "node:fs";
import * as NodeUtil from "node:util";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as PubSub from "effect/PubSub";
import * as Stream from "effect/Stream";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";

import { ServerConfig } from "../config.ts";
import { awaitUpdateCommitted } from "../update/UpdateCandidate.ts";
import { closingPath, computerPerson, doorStates, makeKeptReader } from "./computer/attach.ts";
import { askJson, ComputerAnswer, openLink, type Session } from "./computer/client.ts";
import { computerPaths, type ComputerPaths } from "./computer/record.ts";
import { watchDoor } from "./computer/watch.ts";
import type { DoorHere } from "./computer/wire.ts";
import { watchFolder } from "./fileWatch.ts";
import { requestWithMateKey, ZeropsMateKey } from "./ZeropsMateKey.ts";

type Post = (
  path: "word" | "acts" | "computer-closed",
  body: object,
) => Effect.Effect<
  | {
      readonly status: number;
      readonly body?: unknown;
    }
  | undefined
>;

interface Gave {
  readonly userId: string;
  readonly from: string;
}

const BROWSERS = new Set(["Edge", "Opera", "Samsung Internet", "Firefox", "Chrome", "Safari"]);
const SYSTEMS = new Map([
  ["macOS", "Mac"],
  ["Windows", "Windows"],
  ["Linux", "Linux"],
  ["Android", "Android"],
  ["ChromeOS", "ChromeOS"],
]);

/** How a browser names itself where the Mate is opened, in words this server knows. */
export const browserWords = (params: URLSearchParams): string => {
  const browser = params.get("clientBrowser") ?? "";
  const os = params.get("clientOs") ?? "";
  const named = BROWSERS.has(browser) ? browser : "a browser";
  const system =
    os === "iOS"
      ? params.get("clientDeviceType") === "tablet"
        ? "iPad"
        : "iPhone"
      : SYSTEMS.get(os);
  return system === undefined ? named : `${named} on ${system}`;
};

export class ZeropsComputerDoors extends Context.Service<
  ZeropsComputerDoors,
  {
    readonly anyInForce: () => boolean;
    /** `gave` is whose browser it is and how it names itself: the person's computers show it. */
    readonly acts: (sessionId: string, gave?: Gave) => Effect.Effect<boolean>;
    readonly closeForBrowser: Effect.Effect<void>;
    readonly counted: Effect.Effect<DoorHere["counted"]>;
    readonly changes: Stream.Stream<void>;
  }
>()("t3/zerops/ZeropsComputerDoors") {}

export const make = ({
  paths,
  port,
  post,
  watch,
}: {
  readonly paths: ComputerPaths;
  readonly port: number;
  readonly post: Post;
  readonly watch?: string;
}) =>
  Effect.gen(function* () {
    const scope = yield* Effect.scope;
    const watcher = yield* Effect.acquireRelease(
      Effect.sync(() => watchDoor(watch)),
      (w) => Effect.sync(w.stop),
    );
    const readKept = makeKeptReader(paths);
    const here = new Map<string, DoorHere>();
    const changed = yield* PubSub.sliding<void>(1);
    const anyInForce = () => [...here.values()].some((d) => d.inForce);
    const counted = Effect.sync(() => {
      let days = 0;
      const kinds = new Map<string, number>();
      for (const door of here.values()) {
        if (!door.counted) continue;
        if (Number.isSafeInteger(door.counted.days)) days = Math.max(days, door.counted.days);
        for (const [kind, n] of Object.entries(door.counted.byKind)) {
          if (Number.isSafeInteger(n) && n >= 0) kinds.set(kind, (kinds.get(kind) ?? 0) + n);
        }
      }
      return { days, byKind: Object.fromEntries(kinds) };
    });

    const answered = new Set<string>();
    /** An HQ that takes none of it, or is away, is not asked at each call while nothing waits for it. */
    const askAgain = new Map<string, number>();
    const asking = new Map<string, Fiber.Fiber<boolean>>();
    const sessions = new Map<string, Session>();
    const gave = new Map<string, { readonly from: string; at: number }>();
    /** Its answer is not read: an older program has no such line, and the next work says it again. */
    const tellGave = (session: Session, from: string) =>
      Effect.tryPromise(() => askJson(session, "POST", "/door/gave", { from })).pipe(
        Effect.timeout("10 seconds"),
        Effect.ignore,
        Effect.forkIn(scope),
      );
    const given = ({ userId, from }: Gave) =>
      Effect.gen(function* () {
        const at = yield* Clock.currentTimeMillis;
        const last = gave.get(userId);
        if (last?.from === from && at - last.at < 60_000) return;
        gave.set(userId, { from, at });
        for (const computer of readKept().computers) {
          const session = sessions.get(computer.id);
          if (session && computerPerson(computer) === userId) yield* tellGave(session, from);
        }
      });
    const acts = (sessionId: string, by?: Gave) =>
      Effect.gen(function* () {
        if (by) yield* given(by);
        if (!sessionId || answered.has(sessionId)) return true;
        const at = yield* Clock.currentTimeMillis;
        if (!anyInForce() && at < (askAgain.get(sessionId) ?? 0)) return true;
        let pending = asking.get(sessionId);
        if (!pending) {
          const check = post("acts", { sessionId }).pipe(
            Effect.map((answer) => answer?.status === 204),
            Effect.timeoutOrElse({ duration: "10 seconds", orElse: () => Effect.succeed(false) }),
            Effect.tap((ok) =>
              Effect.sync(() => {
                if (ok) answered.add(sessionId);
                if (ok) askAgain.delete(sessionId);
                else askAgain.set(sessionId, at + 60_000);
                asking.delete(sessionId);
              }),
            ),
          );
          pending = yield* Effect.forkIn(check, scope);
          asking.set(sessionId, pending);
        }
        if (!anyInForce()) return true;
        return yield* Fiber.join(pending);
      });

    const word = (asks: NonNullable<DoorHere["asks"]>) =>
      Effect.gen(function* () {
        const { random, since } = asks;
        const question = { random, ...(since === undefined ? {} : { since }) };
        yield* Effect.promise(() => watcher.ready);
        const hello = watcher.hello;
        if (!hello) return yield* post("word", question);
        const { container } = hello;
        const silent = { status: 0, body: { code: "watcher_silent" } };
        const read = yield* Effect.promise(() => watcher.read());
        if (read === undefined || watcher.hello !== hello) return silent;
        const told = yield* Effect.promise(() => watcher.told(read));
        if (told === undefined || watcher.hello !== hello) return silent;
        return yield* post("word", { ...question, watcher: { container, number: told } });
      });
    const reply = (session: Session, asks: NonNullable<DoorHere["asks"]>) =>
      Effect.gen(function* () {
        const answer = yield* word(asks).pipe(
          Effect.timeoutOrElse({ duration: "20 seconds", orElse: () => Effect.undefined }),
        );
        const body = answer?.body;
        const result =
          typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
        const code = result.code === "no_word" ? result.reason : result.code;
        const failed = typeof code === "string" ? code : "unanswered";
        yield* Effect.tryPromise(() =>
          answer?.status === 200 && typeof result.word === "string"
            ? askJson(session, "PUT", "/door/word", { word: result.word })
            : askJson(session, "POST", "/door/failed", { code: failed }),
        ).pipe(Effect.timeout("10 seconds"));
      });

    const reported = new Set<string>();
    const report = (numbers: ReadonlyArray<number>) =>
      Effect.gen(function* () {
        const unique = [...new Set(numbers)].sort((a, b) => a - b);
        for (let i = 0; i < unique.length; i += 200) {
          const part = unique.slice(i, i + 200);
          const key = part.join(",");
          if (reported.has(key)) continue;
          reported.add(key);
          yield* Effect.forkIn(
            Effect.gen(function* () {
              while ((yield* post("computer-closed", { numbers: part }))?.status !== 204)
                yield* Effect.sleep("10 seconds");
            }),
            scope,
          );
        }
      });

    const open = (id: string) =>
      Effect.acquireRelease(
        Effect.promise(() => openLink(paths.socket(id))),
        (session) => Effect.sync(() => session?.destroy()),
      );
    const follow = (id: string) =>
      Effect.scoped(
        Effect.gen(function* () {
          const session = yield* open(id);
          if (!session) return;
          sessions.set(id, session);
          const kept = readKept().computers.find((computer) => computer.id === id);
          const known = gave.get((kept && computerPerson(kept)) ?? "");
          if (known) yield* tellGave(session, known.from);
          let last: string | undefined;
          yield* Stream.fromAsyncIterable(doorStates(session, `/door?port=${port}`), (error) =>
            error instanceof ComputerAnswer && error.status === 404 ? "old" : "away",
          ).pipe(
            Stream.runForEach((door) =>
              Effect.gen(function* () {
                const before = here.get(id);
                here.set(id, door);
                if (!NodeUtil.isDeepStrictEqual(before?.counted, door.counted))
                  yield* PubSub.publish(changed, undefined);
                if (door.inForce) yield* report(door.closedFor);
                if (door.asks && last !== door.asks.random) {
                  last = door.asks.random;
                  yield* Effect.forkScoped(
                    reply(session, door.asks).pipe(
                      Effect.catch(() => Effect.sync(() => session.destroy())),
                    ),
                  );
                }
              }),
            ),
          );
        }),
      ).pipe(
        Effect.ensuring(
          Effect.suspend(() => {
            sessions.delete(id);
            return here.delete(id) ? PubSub.publish(changed, undefined) : Effect.void;
          }),
        ),
        Effect.catch((error) => (error === "old" ? Effect.never : Effect.void)),
        Effect.andThen(Effect.sleep("1 second")),
        Effect.forever,
      );

    const watching = Effect.gen(function* () {
      yield* awaitUpdateCommitted;
      const changes = yield* watchFolder(paths.dir);
      const following = new Map<string, { ino: number; fiber: Fiber.Fiber<never> }>();
      while (true) {
        const sockets = new Map<string, number>();
        for (const { id } of readKept().computers) {
          try {
            const ino = NodeFS.statSync(paths.socket(id), { throwIfNoEntry: false })?.ino;
            if (ino !== undefined) sockets.set(id, ino);
          } catch {
            const current = following.get(id);
            if (current) sockets.set(id, current.ino);
          }
        }
        for (const [id, link] of following) {
          if (sockets.get(id) === link.ino) continue;
          yield* Fiber.interrupt(link.fiber);
          following.delete(id);
        }
        for (const [id, ino] of sockets) {
          if (!following.has(id))
            following.set(id, { ino, fiber: yield* Effect.forkScoped(follow(id)) });
        }
        yield* changes.next;
      }
    });
    yield* Effect.forkScoped(watching);

    const closeForBrowser = Effect.gen(function* () {
      const path = closingPath({ kind: "browser", number: 0, at: yield* Clock.currentTimeMillis });
      yield* Effect.forEach(
        readKept().computers,
        ({ id }) =>
          Effect.scoped(
            Effect.gen(function* () {
              const session = yield* open(id);
              if (session)
                yield* Effect.tryPromise(() => askJson(session, "POST", path)).pipe(Effect.ignore);
            }),
          ),
        { concurrency: "unbounded", discard: true },
      );
    }).pipe(Effect.timeoutOrElse({ duration: "5 seconds", orElse: () => Effect.void }));
    return { anyInForce, acts, closeForBrowser, counted, changes: Stream.fromPubSub(changed) };
  });

export const layer = Layer.effect(
  ZeropsComputerDoors,
  Effect.gen(function* () {
    const config = yield* ServerConfig;
    const key = yield* ZeropsMateKey;
    const http = yield* HttpClient.HttpClient;
    const origin = config.zerops?.hqOrigin;
    const post: Post = (path, body) =>
      Effect.gen(function* () {
        if (!origin) return;
        const { response } = yield* requestWithMateKey(key, (token) =>
          http.execute(
            HttpClientRequest.post(`${origin}/api/mate/${path}`).pipe(
              HttpClientRequest.setHeaders({
                authorization: `Project ${token}`,
                accept: "application/json",
              }),
              HttpClientRequest.bodyJsonUnsafe(body),
            ),
          ),
        );
        if (!response) return;
        return {
          status: response.status,
          ...(path === "word" ? { body: yield* response.json } : {}),
        };
      }).pipe(
        Effect.timeout("10 seconds"),
        Effect.catch(() => Effect.undefined),
      );
    return yield* make({ paths: computerPaths(config.baseDir), port: config.port, post });
  }),
);
