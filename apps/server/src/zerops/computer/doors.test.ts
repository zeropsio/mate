// @effect-diagnostics nodeBuiltinImport:off globalTimers:off
import * as NodeFS from "node:fs";
import * as NodeHttp from "node:http";
import * as NodeHttp2 from "node:http2";
import * as NodeNet from "node:net";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeReadline from "node:readline";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import { ZeropsComputerActInput } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { runReportingFailure } from "../../cli/computer.ts";
import { ServerConfig } from "../../config.ts";
import { browserWords, make, tellTime } from "../ZeropsComputerDoors.ts";
import { ZeropsComputerEntry } from "../ZeropsComputerEntry.ts";
import { layer, ZeropsComputers } from "../ZeropsComputers.ts";
import { computerPaths } from "./record.ts";
import { HELD_BACK, keptComputer, writeComputerRecord } from "./attach.ts";
import { readAll } from "./client.ts";
import { DOOR_WORDS, type DoorHere } from "./wire.ts";

/** A word as HQ frames it: its key's number and its end in five bytes, then what it says. */
const signed = (says: object) =>
  `w1.${Buffer.concat([Buffer.from([7, 0, 0, 0, 1]), Buffer.from(JSON.stringify(says))]).toString("base64url")}.s`;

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
/** Whether it came to hold within a second. */
const soon = (holds: () => boolean) =>
  Effect.promise(async () => {
    for (let looks = 0; !holds() && looks < 40; looks++)
      await new Promise((resolve) => setTimeout(resolve, 25));
    return holds();
  });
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

// witness: apps/server/src/zerops/ZeropsComputerDoors.ts | days = Math.max(days, door.counted.days); → void days;
it.live(
  "YC-COUNTS: What a computer counts reaches the Mate, and the door is in force once the computer says so; breaks: nobody learns how often it would have closed",
  () =>
    Effect.gen(function* () {
      const { folder, paths, socket } = yield* connected;
      let feed: NodeHttp2.ServerHttp2Stream;
      socket.on("stream", (stream) => publish((feed = stream), counting));
      const doors = yield* make({
        paths,
        port: 7890,
        watch: folder + "/absent",
        post: () => Effect.undefined,
      });
      while ((yield* doors.counted).days !== counting.counted.days)
        yield* Effect.sleep("10 millis");
      expect(yield* doors.counted).toEqual(counting.counted);
      expect(NodeFS.existsSync(paths.inForce)).toBe(false);
      publish(feed!, { ...counting, inForce: true });
      expect(yield* soon(() => NodeFS.existsSync(paths.inForce))).toBe(true);
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/zerops/ZeropsComputerDoors.ts | return fails("refused"); → return undefined;
it.live(
  "YC-REFUSEDWORD: A computer that refuses HQ's word is told it got none, so it asks again later and says why; breaks: it stays checking for good, or asks HQ without a pause",
  () =>
    Effect.gen(function* () {
      const { folder, paths, socket } = yield* connected;
      const failed: unknown[] = [];
      socket.on("stream", async (stream, headers) => {
        const path = headers[":path"];
        if (path?.startsWith("/door?"))
          return publish(stream, { ...counting, asks: { random: "one" } });
        const body = JSON.parse((await readAll(stream)).toString());
        if (path === "/door/failed") failed.push(body);
        else stream.respond({ ":status": 409 });
        stream.end('"signed by a key it does not know"');
      });
      yield* make({
        paths,
        port: 7890,
        watch: folder + "/absent",
        post: () => Effect.succeed({ status: 200, body: { word: "w1.signed" } }),
      });
      yield* soon(() => failed.length > 0);
      expect(failed).toEqual([{ code: "refused" }]);
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/zerops/ZeropsComputerDoors.ts | markTooOld(paths, id, true); → void markTooOld;
it.live(
  "YC-ENDOLD: In force the Mate ends an older connector's link whose end here is from before the door too, once and at no other link, and its record says to update; breaks: nobody closes that computer, and whoever came in works on there",
  () =>
    Effect.gen(function* () {
      const { folder, paths, id, socket } = yield* connected;
      let answer = HELD_BACK;
      socket.on("stream", (stream) => {
        stream.respond({ ":status": 404 });
        stream.end(JSON.stringify(answer));
      });
      let ended = 0;
      const start = (inForce: boolean) =>
        make({
          paths,
          port: 7890,
          watch: folder + "/absent",
          post: () =>
            Effect.succeed({
              status: 200,
              body: {
                word: signed({ inForce }),
              },
            }),
          endAttach: async () => ended++ < 0,
        });
      const tooOld = () => {
        const record = keptComputer(paths, id);
        return typeof record === "object" && record.tooOld === true;
      };
      yield* start(true).pipe(
        Effect.andThen(soon(() => NodeFS.existsSync(paths.inForce))),
        Effect.andThen(Effect.sleep("150 millis")),
        Effect.scoped,
      );
      expect([ended, tooOld()]).toEqual([0, false]);
      answer = "unknown";
      NodeFS.rmSync(paths.inForce);
      yield* start(false).pipe(Effect.andThen(Effect.sleep("150 millis")), Effect.scoped);
      expect([ended, tooOld()]).toEqual([0, false]);
      yield* start(true);
      expect(yield* soon(() => ended > 0)).toBe(true);
      expect(yield* soon(() => !NodeFS.existsSync(paths.socket(id)))).toBe(true);
      expect([ended, tooOld()]).toEqual([1, true]);
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/zerops/ZeropsComputerDoors.ts | ? endOld(id) → ? Effect.void
it.live(
  "YC-OLDFORCE: A Mate whose computers are all from before the door learns from HQ that it is in force, and knows it after a restart too; breaks: work goes on through a computer that can't close itself",
  () =>
    Effect.gen(function* () {
      const { folder, paths, socket } = yield* connected;
      socket.on("stream", (stream) => {
        stream.respond({ ":status": 404 });
        stream.end('"unknown"');
      });
      const word = signed({ inForce: true });
      const start = (post: Parameters<typeof make>[0]["post"]) =>
        make({ paths, port: 7890, watch: folder + "/absent", post });
      yield* start(() => Effect.succeed({ status: 200, body: { word } }));
      expect(yield* soon(() => NodeFS.existsSync(paths.inForce))).toBe(true);
      yield* start(() => Effect.undefined).pipe(
        Effect.andThen(Effect.sleep("150 millis")),
        Effect.scoped,
      );
      expect(NodeFS.existsSync(paths.inForce)).toBe(true);
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/zerops/ZeropsComputerDoors.ts | computerPerson(computer) === userId → computer
it.live(
  "YC-GAVEFROM: A computer hears from which browser its person last gave the Mate work and how long ago, once a minute at most; breaks: it names a colleague's browser, each call goes to it, or a computer linked again takes that moment for the work's",
  () =>
    Effect.gen(function* () {
      const { folder, paths, id, socket } = yield* connected;
      const record = keptComputer(paths, id);
      if (typeof record !== "object") throw new Error("no record");
      writeComputerRecord(paths, { ...record, person: "jana" });
      const heard: { from: string; ago: number }[] = [];
      let followed = false;
      let leave = () => {};
      socket.on("stream", async (stream, headers) => {
        if (headers[":path"] !== "/door/gave") {
          leave = () => stream.session?.destroy();
          followed = true;
          return publish(stream, counting);
        }
        heard.push(JSON.parse((await readAll(stream)).toString()) as (typeof heard)[number]);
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
      yield* doors.gave({ userId: "petr", from: "Edge on Windows" });
      yield* doors.gave({ userId: "jana", from });
      yield* doors.gave({ userId: "jana", from });
      yield* doors.gave({ userId: "jana", from: "Chrome on Mac" });
      yield* Effect.promise(async () => expect.poll(() => heard.length > 1).toBe(true));
      expect(heard).toEqual([
        { from: "Safari on iPhone", ago: 0 },
        { from: "Chrome on Mac", ago: 0 },
      ]);
      yield* Effect.sleep("300 millis");
      leave();
      yield* Effect.promise(async () =>
        expect.poll(() => heard.length > 2, { timeout: 15_000 }).toBe(true),
      );
      expect(heard[2]).toMatchObject({ from: "Chrome on Mac" });
      expect(heard[2]!.ago).toBeGreaterThanOrEqual(300);
      expect(browserWords(new URLSearchParams("clientBrowser=Evil"))).toBe("a browser");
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

// witness: apps/server/src/zerops/ZeropsComputerDoors.ts | server.listen(0, () => → server.listen(0, "127.0.0.1", () =>
it.live(
  "YC-OWNLOGIN: A computer can prove the address it logs in from, over IPv6 as well; breaks: its own login closes it",
  () =>
    Effect.gen(function* () {
      const port = yield* tellTime;
      for (const host of ["127.0.0.1", "::1"]) {
        const said = yield* Effect.promise(
          () =>
            new Promise<NodeHttp.IncomingMessage | string>((resolve) =>
              NodeHttp.get({ host, port, path: "/", agent: false }, resolve).on("error", (error) =>
                resolve(error.message),
              ),
            ),
        );
        expect(typeof said === "string" ? said : said.statusCode).toBe(204);
        expect(
          typeof said !== "string" && Number.isFinite(Date.parse(said.headers.date ?? "")),
        ).toBe(true);
      }
    }).pipe(Effect.scoped),
);
