// @effect-diagnostics nodeBuiltinImport:off globalTimers:off
import * as NodeFS from "node:fs";
import * as NodeHttp2 from "node:http2";
import * as NodeNet from "node:net";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeReadline from "node:readline";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import { ZeropsComputerActInput } from "@t3tools/contracts";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { runReportingFailure } from "../../cli/computer.ts";
import { ServerConfig } from "../../config.ts";
import { browserWords, make } from "../ZeropsComputerDoors.ts";
import { ZeropsComputerEntry } from "../ZeropsComputerEntry.ts";
import { layer, ZeropsComputers } from "../ZeropsComputers.ts";
import { computerPaths } from "./record.ts";
import { keptComputer, writeComputerRecord } from "./attach.ts";
import { readAll } from "./client.ts";
import { DOOR_WORDS, type DoorHere } from "./wire.ts";

const connected = Effect.gen(function* () {
  const folder = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "doors-"));
  const paths = computerPaths(folder);
  NodeFS.mkdirSync(paths.dir);
  const id = "0123456789abcdef";
  writeComputerRecord(paths, {
    id,
    computer: {
      name: "Studio",
      system: "linux",
      version: "1",
      confined: true,
      apps: "none",
      missing: [],
    },
  });
  const socket = NodeHttp2.createServer();
  const sessions = new Set<NodeHttp2.ServerHttp2Session>();
  socket.on("session", (session) => sessions.add(session));
  yield* Effect.addFinalizer(() =>
    Effect.sync(() => {
      for (const session of sessions) session.destroy();
      socket.close();
      NodeFS.rmSync(folder, { recursive: true, force: true });
    }),
  );
  yield* Effect.promise(
    () =>
      new Promise<void>((resolve, reject) =>
        socket.once("error", reject).listen(paths.socket(id), resolve),
      ),
  );
  return { folder, paths, id, socket };
});

// witness: apps/server/src/zerops/ZeropsComputers.ts | "/door/yes", { → "/go-on", {
it.live(
  "YC-SIGNED: A signed Let in reaches the computer and the page hears its refusal whole",
  () =>
    Effect.gen(function* () {
      const { folder, id, socket } = yield* connected;
      const yes = { random: "nonce", key: "browser", signature: "signed" };
      const refusal = { refused: "Somebody else came in meanwhile." };
      let sent;
      socket.on("stream", async (stream, headers) => {
        sent = [
          headers[":method"],
          headers[":path"],
          JSON.parse((await readAll(stream)).toString()),
        ];
        stream.end(JSON.stringify(refusal));
      });
      const input = yield* Schema.decodeUnknownEffect(ZeropsComputerActInput)({
        computer: id,
        readsAnswer: true,
        act: { kind: "open-door", ...yes },
      });
      expect(input.act).toEqual({ kind: "open-door", ...yes });
      const result = yield* Effect.flatMap(ZeropsComputers, (service) => service.act(input)).pipe(
        Effect.provide(
          layer.pipe(
            Layer.provide(
              Layer.mock(ZeropsComputerEntry)({ shown: Effect.undefined, changes: Stream.empty }),
            ),
            Layer.provide(ServerConfig.layerTest(folder, folder)),
          ),
        ),
      );
      expect(sent).toEqual(["POST", "/door/yes", yes]);
      expect(result).toEqual(refusal);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

const counting = {
  inForce: false,
  waits: false,
  cuts: false,
  closedFor: [],
  counted: { days: 2, byKind: { visit: 3 } },
};
const publish = (stream: NodeHttp2.ServerHttp2Stream, here: DoorHere) =>
  stream.write(JSON.stringify(here) + "\n");

// witness: apps/server/src/zerops/ZeropsComputerDoors.ts | watcher: { container, number: told } → watcher: { container, number: read }
it.live(
  "YC-SIGNEDWORD: The computer hears HQ's refusal then its word with the number told and its reasons go up once",
  () =>
    Effect.gen(function* () {
      const { folder, paths, socket } = yield* connected;
      const requests: unknown[] = [];
      const replies: unknown[] = [];
      const watch = folder + "/watch";
      const watcher = NodeNet.createServer((peer) => {
        peer.write('{"hello":{"container":"c","number":3}}\n');
        NodeReadline.createInterface({ input: peer }).on("line", (text) => {
          const { read, told, number } = JSON.parse(text);
          peer.write(
            JSON.stringify(read ? { read, number: 4 } : { told, number: number + 2 }) + "\n",
          );
        });
      });
      yield* Effect.addFinalizer(() => Effect.sync(() => watcher.close()));
      yield* Effect.promise(
        () =>
          new Promise<void>((resolve, reject) =>
            watcher.once("error", reject).listen(watch, resolve),
          ),
      );
      let feed: NodeHttp2.ServerHttp2Stream;
      const here = { ...counting, inForce: true, closedFor: [12] };
      socket.on("stream", async (stream, headers) => {
        const path = headers[":path"];
        if (path === "/door?port=7890") {
          feed = stream;
          publish(feed, { ...here, asks: { random: "one" } });
          return;
        }
        replies.push([headers[":method"], path, JSON.parse((await readAll(stream)).toString())]);
        stream.end("{}");
        if (path === "/door/failed") publish(feed, { ...here, asks: { random: "two", since: 9 } });
      });
      yield* make({
        paths,
        port: 7890,
        watch,
        post: (path, body) =>
          Effect.sync(() => {
            requests.push([path, body]);
            if (path !== "word") return { status: 204 };
            return replies.length
              ? { status: 200, body: { word: "w1.signed" } }
              : { status: 409, body: { code: "no_word", reason: "watcher_ahead" } };
          }),
      });
      yield* Effect.promise(async () => expect.poll(() => replies.length).toBe(2));
      expect(replies).toEqual([
        ["POST", "/door/failed", { code: "watcher_ahead" }],
        ["PUT", "/door/word", { word: "w1.signed" }],
      ]);
      const named = { container: "c", number: 6 };
      expect(requests).toEqual(
        expect.arrayContaining([
          ["computer-closed", { numbers: [12] }],
          ["word", { random: "one", watcher: named }],
          ["word", { random: "two", since: 9, watcher: named }],
        ]),
      );
      expect(requests).toHaveLength(3);
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/zerops/ZeropsComputerDoors.ts | if (!anyInForce()) return true; → if (sessionId) return true;
it.live(
  "YC-ACTS: Only in force does work wait for HQ and concurrent calls share the session's first answer",
  () =>
    Effect.gen(function* () {
      const { folder, paths, socket } = yield* connected;
      let feed: NodeHttp2.ServerHttp2Stream;
      let closing: NodeHttp2.ServerHttp2Stream | undefined;
      socket.on("stream", (stream, headers) => {
        if (headers[":path"]?.startsWith("/door/closing?")) {
          closing = stream;
          return;
        }
        feed = stream;
        publish(feed, counting);
      });
      const release = yield* Deferred.make<void>();
      const sent: unknown[] = [];
      const doors = yield* make({
        paths,
        port: 7890,
        watch: folder + "/absent",
        post: (path, body) =>
          Effect.gen(function* () {
            sent.push([path, body]);
            yield* Deferred.await(release);
            return { status: 204 };
          }),
      });
      yield* Effect.promise(async () =>
        expect.poll(() => Effect.runSync(doors.counted)).toEqual(counting.counted),
      );
      expect(yield* doors.acts("a")).toBe(true);
      publish(feed!, { ...counting, inForce: true });
      yield* Effect.promise(async () => expect.poll(doors.anyInForce).toBe(true));
      const first = yield* Effect.forkScoped(doors.acts("b"));
      const next = yield* Effect.forkScoped(doors.acts("b"));
      const close = yield* Effect.forkScoped(doors.closeForBrowser);
      yield* Effect.promise(async () => expect.poll(() => Boolean(closing)).toBe(true));
      expect([first, next, close].map((f) => f.pollUnsafe())).toEqual([
        undefined,
        undefined,
        undefined,
      ]);
      closing!.end(JSON.stringify(counting));
      yield* Fiber.join(close);
      yield* Deferred.succeed(release, undefined);
      expect(yield* Fiber.join(first)).toBe(true);
      expect(yield* Fiber.join(next)).toBe(true);
      expect(yield* doors.acts("b")).toBe(true);
      expect(sent).toEqual([
        ["acts", { sessionId: "a" }],
        ["acts", { sessionId: "b" }],
      ]);
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/zerops/ZeropsComputerDoors.ts | computerPerson(computer) === userId → computer
it.live(
  "YC-GAVEFROM: A computer hears from which browser its person last gave the Mate work, once a minute at most; breaks: it names a colleague's browser, or each call goes to it",
  () =>
    Effect.gen(function* () {
      const { folder, paths, id, socket } = yield* connected;
      const record = keptComputer(paths, id);
      if (typeof record !== "object") throw new Error("no record");
      writeComputerRecord(paths, { ...record, person: "jana" });
      const heard: unknown[] = [];
      let followed = false;
      socket.on("stream", async (stream, headers) => {
        if (headers[":path"] !== "/door/gave") {
          followed = true;
          return publish(stream, counting);
        }
        heard.push(JSON.parse((await readAll(stream)).toString()));
        stream.end("{}");
      });
      const doors = yield* make({
        paths,
        port: 7890,
        watch: folder + "/absent",
        post: () => Effect.succeed({ status: 204 }),
      });
      yield* Effect.promise(async () => expect.poll(() => followed).toBe(true));
      const phone = "clientBrowser=Safari&clientOs=iOS&clientDeviceType=phone";
      const from = browserWords(new URLSearchParams(phone));
      yield* doors.acts("b", { userId: "petr", from: "Edge on Windows" });
      yield* doors.acts("a", { userId: "jana", from });
      yield* doors.acts("a", { userId: "jana", from });
      yield* doors.acts("a", { userId: "jana", from: "Chrome on Mac" });
      yield* Effect.promise(async () => expect.poll(() => heard.length > 1).toBe(true));
      expect(heard).toEqual([{ from: "Safari on iPhone" }, { from: "Chrome on Mac" }]);
      expect(browserWords(new URLSearchParams("clientBrowser=Evil"))).toBe("a browser");
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/zerops/ZeropsComputerDoors.ts | at < (askAgain.get(sessionId) ?? 0) → at < 0
it.live(
  "YC-ACTSREFUSED: While no door is in force an HQ that takes no first work is asked once a minute; breaks: each call of each page asks it again",
  () =>
    Effect.gen(function* () {
      const { folder, paths } = yield* connected;
      let sent = 0;
      const doors = yield* make({
        paths,
        port: 7890,
        watch: folder + "/absent",
        post: () => Effect.sync(() => ({ status: (sent++, 404) })),
      });
      expect(yield* doors.acts("a")).toBe(true);
      yield* Effect.promise(async () => expect.poll(() => sent).toBe(1));
      yield* Effect.sleep("50 millis");
      expect(yield* doors.acts("a")).toBe(true);
      yield* Effect.sleep("50 millis");
      expect(sent).toBe(1);
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/cli/computer.ts | computer.door.state !== "open") → computer.door.state === "open")
it.live(
  "YC-CUTWORDS: A file cut by the door tells the agent why; breaks: it takes a closed computer for a bad link and tries again",
  () =>
    Effect.gen(function* () {
      const { folder, socket } = yield* connected;
      socket.on("stream", (stream, headers) => {
        if (headers[":path"] === "/state") {
          stream.end(
            JSON.stringify({
              computer: { level: "files", door: { state: "closed", inForce: true } },
              runs: [],
            }),
          );
        } else stream.end("{");
      });
      const error = console.error;
      const said: string[] = [];
      try {
        console.error = (message) => said.push(message);
        const code = yield* Effect.promise(() =>
          runReportingFailure(["get", "/here", folder], folder, async () => ({
            cgroup: "0::/system.slice/zerops@mate.service",
            server: true,
          })),
        );
        expect(said).toEqual([DOOR_WORDS]);
        expect(code).toBe(77);
      } finally {
        console.error = error;
      }
    }).pipe(Effect.scoped),
);
