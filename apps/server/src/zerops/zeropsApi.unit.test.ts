// @effect-diagnostics nodeBuiltinImport:off -- the case reads the server's own sources.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import { HttpClient, HttpClientResponse } from "effect/http";
import * as TestClock from "effect/testing/TestClock";

import { ServerConfig } from "../config.ts";
import { zeropsGet } from "./zeropsApiRead.ts";
import { resolveZeropsEnvironment } from "./ZeropsEnvironment.ts";
import { snapshotOnlyReader, ZeropsMateKey } from "./ZeropsMateKey.ts";
import * as ProjectFeed from "./ZeropsProjectFeed.ts";
import * as RestartRead from "./ZeropsRestartRead.ts";

const URL_OF_PROJECT = "https://api.zerops.test/api/rest/public/project/TEST000000000000000023";

/** A Zerops answering each GET with the next of `statuses`, or never once they run out. */
const zerops = (statuses: ReadonlyArray<number>, body = "{}") => {
  const asked: Array<string> = [];
  const http = HttpClient.make((request) =>
    Effect.suspend(() => {
      const status = statuses[asked.length];
      asked.push(request.url);
      return status === undefined
        ? Effect.never
        : Effect.succeed(HttpClientResponse.fromWeb(request, new Response(body, { status })));
    }),
  );
  return { asked, http };
};

const read = (http: HttpClient.HttpClient) =>
  zeropsGet({ url: URL_OF_PROJECT, token: "mate-key", op: "the own project read" }).pipe(
    Effect.provideService(HttpClient.HttpClient, http),
  );
const readProject = (http: HttpClient.HttpClient) => Effect.forkChild(read(http));

// witness: apps/server/src/zerops/zeropsApiRead.ts | export const ZEROPS_ANSWER_BOUND: Duration.Input = "10 seconds"; → export const ZEROPS_ANSWER_BOUND: Duration.Input = "1 hour";
it.effect(
  "RH-ZEROPSBOUND: A Zerops read that gets no answer is given up after 10 s, sent once more 1 s later, and fails 10 s after that naming its op; breaks: a stalled Zerops hangs the Mate's project read and every process event behind it",
  () =>
    Effect.gen(function* () {
      const { asked, http } = zerops([]);
      const fiber = yield* Effect.forkChild(Effect.flip(read(http)));
      yield* TestClock.adjust("10 seconds");
      yield* TestClock.adjust("1 second");
      assert.strictEqual(asked.length, 2);
      yield* TestClock.adjust("10 seconds");
      const exit = fiber.pollUnsafe();
      assert.strictEqual(
        exit !== undefined && Exit.isSuccess(exit) ? exit.value.reason : undefined,
        "Zerops did not answer the own project read within 10 s.",
      );
      assert.strictEqual(asked.length, 2);
    }),
);

// witness: apps/server/src/zerops/zeropsApiRead.ts | first.success.status < 500 → first.success.status < 600
it.effect(
  "RH-ZEROPSREADAGAIN: A Zerops read answered 5xx is sent once more after 1 s and that answer is the read's, and a read answered 5xx twice is sent no third time; breaks: one passing platform hiccup fails a Mate's project read",
  () =>
    Effect.gen(function* () {
      const healed = zerops([503, 200]);
      const fiber = yield* readProject(healed.http);
      yield* TestClock.adjust("1 second");
      const exit = fiber.pollUnsafe();
      assert.isTrue(exit !== undefined && Exit.isSuccess(exit) && exit.value.status === 200);

      const down = zerops([503, 502, 200]);
      const second = yield* readProject(down.http);
      yield* TestClock.adjust("1 second");
      const twice = second.pollUnsafe();
      assert.isTrue(twice !== undefined && Exit.isSuccess(twice) && twice.value.status === 502);
      assert.strictEqual(down.asked.length, 2);
    }),
);

// witness: apps/server/src/zerops/ZeropsRestartRead.ts | list.pipe(withinBound) → read
it.effect(
  "RH-CREWPROCESSES: Crew deployment checks read the process list without the project document or container statistics; breaks: each check waits for unrelated restart evidence",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const metadata: Array<string> = [];
        const nothing: Array<string> = [];
        const feed = yield* ProjectFeed.make({
          read: Effect.sync(() => {
            metadata.push("project");
            return { kind: "read", project: { clientId: "owner" } } as const;
          }),
        });
        const rows = [{ id: "deploy" }];
        const { http } = zerops([200, 200], JSON.stringify({ list: rows }));
        const reader = yield* RestartRead.make({ serviceId: "service" }).pipe(
          Effect.provide(
            Layer.succeed(ServerConfig, {
              zerops: resolveZeropsEnvironment({ projectId: "project", apiHost: "api.test" }),
            } as ServerConfig["Service"]),
          ),
          Effect.provideService(ProjectFeed.ZeropsProjectFeed, feed),
          Effect.provideService(ZeropsMateKey, snapshotOnlyReader("key")),
          Effect.provideService(HttpClient.HttpClient, http),
          Effect.provideService(
            FileSystem.FileSystem,
            FileSystem.makeNoop({
              readFileString: (path) =>
                Effect.sync(() => {
                  metadata.push(path);
                  return "";
                }),
            }),
          ),
        );
        for (const [processes, expected] of [
          [reader.processes, nothing],
          [
            Effect.map(reader.read, (result) => result.processes),
            ["project", "/proc/1/stat", "/proc/stat"] as Array<string>,
          ],
        ] as const) {
          metadata.length = 0;
          assert.deepStrictEqual(yield* processes, rows);
          assert.deepStrictEqual(metadata, expected);
        }
      }),
    ),
);

const DOORS = new Set(["zerops/zeropsApiRead.ts", "zerops/zeropsApiWrite.ts"]);
/** An HTTP request made by hand: `fetch`, a built request, or a call on an HTTP client. */
const HAND_REQUEST =
  /\bfetch\(|\bHttpClientRequest\.|\b\w*[Hh]ttp\w*\.(?:get|post|put|patch|del|head|execute)\(/u;
/** What reaches the Zerops REST API: its base or its path. */
const ZEROPS_API = /\bapiBaseUrl\b|\/api\/rest\/public/u;

// witness: apps/server/src/zerops/ZeropsRestartRead.ts | const response = yield* zeropsGet({ → const response = yield* httpClient.get(environment.apiBaseUrl, {
it("RH-ZEROPSDOOR: Only the two Zerops door modules send a request to the Zerops API from the server, so every call has their bound, read retry and named failure; breaks: a new call made with fetch or the HTTP client waits on a stalled Zerops forever", () => {
  const root = NodePath.resolve(import.meta.dirname, "..");
  const strays = NodeFS.readdirSync(root, { encoding: "utf8", recursive: true })
    .filter((file) => /\.tsx?$/u.test(file) && !/\.test\.tsx?$/u.test(file) && !DOORS.has(file))
    .filter((file) => {
      const text = NodeFS.readFileSync(NodePath.join(root, file), "utf8");
      return ZEROPS_API.test(text) && HAND_REQUEST.test(text);
    });
  assert.deepStrictEqual(strays, []);
});
