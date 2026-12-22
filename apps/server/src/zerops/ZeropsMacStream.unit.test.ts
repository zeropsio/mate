import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import {
  decodeMacViewRecord,
  macStatusReport,
  macTookNoAnswer,
  type MacHostRecord,
  renderMacStatus,
} from "./mac/MacHost.ts";
import { MAC_UNREADABLE, make, readMacFile } from "./ZeropsMacStream.ts";

// witness: apps/server/src/zerops/ZeropsMacStream.ts | read.kind === "absent" ? undefined : read.kind === "read" ? read.value : MAC_UNREADABLE, → read.kind === "absent" ? undefined : read.kind === "read" ? read.value : undefined,
it.effect(
  "RH-MACUNREAD: A Mate whose Mac pairing file is there but cannot be read shows the Mac view as unreadable, never as no Mac paired; breaks: a Mate tells its person to pair a Mac that is paired while its pairing file cannot be read",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const dir = yield* fs.makeTempDirectoryScoped();
      const view = path.join(dir, "view.json");
      expect(yield* readMacFile(view, decodeMacViewRecord)).toBeUndefined();
      yield* fs.writeFileString(view, "{ half a document");
      expect(yield* readMacFile(view, decodeMacViewRecord)).toBe(MAC_UNREADABLE);
      yield* fs.writeFileString(view, JSON.stringify({ app: "Notes", at: 1 }));
      expect(yield* readMacFile(view, decodeMacViewRecord)).toEqual({ app: "Notes", at: 1 });

      // The view draws what the read said: unreadable, not "not-paired".
      yield* fs.writeFileString(view, "{ half a document");
      const stream = yield* make({
        pairCommands: ["pair"],
        removeCommands: ["remove"],
        readRecord: readMacFile(view, decodeMacViewRecord).pipe(
          Effect.map((read) => (read === MAC_UNREADABLE ? read : undefined)),
          Effect.provideService(FileSystem.FileSystem, fs),
        ),
        readView: Effect.succeed(undefined),
        watch: Effect.succeed({ next: Effect.never }),
        forget: Effect.void,
        openStream: () => Effect.die("no stream while the pairing is unreadable"),
        runDevice: () => Effect.die("no device while the pairing is unreadable"),
      });
      const events = yield* stream.subscribe;
      const settled = yield* events.pipe(
        Stream.filter((event) => event.type === "state" && event.status !== "connecting"),
        Stream.take(1),
        Stream.runCollect,
      );
      expect(settled).toEqual([
        { type: "state", status: "unreadable", inUse: false, removeCommands: ["remove"] },
      ]);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

const mac: MacHostRecord = {
  name: "Studio",
  user: "ana",
  address: "10.0.0.7",
  port: 47022,
  hostKey: "ssh-ed25519 AAAA",
  root: "/Users/ana/.mate",
  workspace: "/Users/ana/mate",
  macos: "15.2",
};

/** ssh's own words, as OpenSSH prints them at LogLevel=ERROR. */
const TOOK_NO_ANSWER = "Connection timed out during banner exchange\n";
const NOT_REACHED = "ssh: connect to host 10.0.0.7 port 47022: Connection timed out\n";

// witness: apps/server/src/zerops/mac/MacHost.ts | ...(probe?.busy ? { busy: true as const } : {}), → ...(probe?.busy ? {} : {}),
it.effect(
  "RH-MACBUSY: A paired Mac that takes the connection and gives no SSH answer reads as busy, to be tried again, while one never reached reads as not answering, to be woken; breaks: a Mate stops its work and asks its person to wake a Mac that is awake and rendering (2026-12-21)",
  () =>
    Effect.sync(() => {
      const report = (stderr: string) =>
        macStatusReport({
          projectId: "p1",
          host: "zcp",
          record: mac,
          probe: { code: 255, stdout: "", busy: macTookNoAnswer(stderr) },
        });
      const busy = report(TOOK_NO_ANSWER);
      // The stage stays one every zcp reads; busy is said beside it.
      expect(busy).toMatchObject({ stage: "unreachable", busy: true });
      expect(renderMacStatus(busy).text).toContain("too busy to answer");
      expect(renderMacStatus(busy).text).not.toContain("make sure it is awake");
      const gone = report(NOT_REACHED);
      expect(gone).not.toHaveProperty("busy");
      expect(renderMacStatus(gone).text).toContain("make sure it is awake");
    }),
);

// witness: apps/server/src/zerops/ZeropsMacStream.ts | macTookNoAnswer(said) ? → macTookNoAnswer("") ?
it.effect(
  "RH-MACBUSYVIEW: The Mac view of a Mac too busy to answer says so and asks nothing of the person, while one never reached brings the steps to reach it; breaks: the Mac tab tells a person to wake and pair again a Mac that is awake and connected",
  () =>
    Effect.gen(function* () {
      const firstState = (said: string) =>
        Effect.gen(function* () {
          const stream = yield* make({
            pairCommands: ["pair"],
            removeCommands: ["remove"],
            readRecord: Effect.succeed(mac),
            readView: Effect.succeed({ app: "Notes", at: 1 }),
            watch: Effect.succeed({ next: Effect.never }),
            forget: Effect.void,
            openStream: () =>
              Effect.succeed({
                output: Stream.empty,
                exitCode: Effect.succeed(255),
                said: Effect.succeed(said),
              }),
            runDevice: () => Effect.die("no device in this case"),
          });
          const events = yield* stream.subscribe;
          return yield* events.pipe(
            Stream.filter((event) => event.type === "state" && event.status !== "connecting"),
            Stream.runHead,
            Effect.map(Option.getOrUndefined),
          );
        }).pipe(Effect.scoped);
      const busy = yield* firstState(TOOK_NO_ANSWER);
      expect(busy).toMatchObject({ status: "unreachable", busy: true });
      expect(busy).not.toHaveProperty("pairCommands");
      const gone = yield* firstState(NOT_REACHED);
      expect(gone).toMatchObject({ status: "unreachable", pairCommands: ["pair"] });
      expect(gone).not.toHaveProperty("busy");
    }),
);

// witness: apps/server/src/zerops/ZeropsMacStream.ts | : { status: "unreachable", busy: true, inUse: false }, → : { status: "unreachable", inUse: false },
it.effect(
  "RH-MACSILENT: A Mac that takes the connection and sends nothing reads as busy, while one that went silent after it had answered is asked again before anything is said of it; breaks: the Mac tab says a Mac that is awake and connected is asleep",
  () =>
    Effect.gen(function* () {
      /** The first word on the Mac after a connection that sends `first` and then nothing; every later one is never reached. */
      const wordAfter = (first: Stream.Stream<Uint8Array>) =>
        Effect.gen(function* () {
          let opened = 0;
          const stream = yield* make({
            pairCommands: ["pair"],
            removeCommands: ["remove"],
            readRecord: Effect.succeed(mac),
            readView: Effect.succeed({ app: "Notes", at: 1 }),
            watch: Effect.succeed({ next: Effect.never }),
            forget: Effect.void,
            openStream: () =>
              Effect.sync(() => {
                opened += 1;
                return {
                  output: opened === 1 ? Stream.concat(first, Stream.never) : Stream.empty,
                  exitCode: Effect.succeed(255),
                  said: Effect.succeed(NOT_REACHED),
                };
              }),
            runDevice: () => Effect.die("no device in this case"),
          });
          const events = yield* stream.subscribe;
          const word = yield* events.pipe(
            Stream.filter((event) => event.type === "state" && event.status !== "connecting"),
            Stream.runHead,
            Effect.map(Option.getOrUndefined),
            Effect.forkScoped,
          );
          yield* TestClock.adjust("1 minute");
          return yield* Fiber.join(word);
        }).pipe(Effect.scoped);
      const silent = yield* wordAfter(Stream.empty);
      expect(silent).toMatchObject({ status: "unreachable", busy: true });
      expect(silent).not.toHaveProperty("pairCommands");
      const slept = yield* wordAfter(Stream.make(new Uint8Array([0])));
      expect(slept).toMatchObject({ status: "unreachable", pairCommands: ["pair"] });
      expect(slept).not.toHaveProperty("busy");
    }),
);
