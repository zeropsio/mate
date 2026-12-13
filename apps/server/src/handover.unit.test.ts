import { expect, it } from "@effect/vitest";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Effect from "effect/Effect";

import { awaitGo, type GateSocket, listenOptions, passHandoverGate } from "./handover.ts";

/**
 * The supervisor's end of the handover socket, in memory. Its answer comes once the server has
 * written, so an answer can never precede `prepared`.
 */
const supervisor = (...answer: ReadonlyArray<string | null>) => {
  const written: Array<string> = [];
  const listeners = new Map<string, Set<(chunk: string) => void>>();
  const emit = (event: string, chunk = "") => {
    for (const listener of Array.from(listeners.get(event) ?? [])) listener(chunk);
  };
  const socket: GateSocket = {
    on: (event, listener) =>
      listeners.set(event, (listeners.get(event) ?? new Set()).add(listener)),
    off: (event, listener) => listeners.get(event)?.delete(listener),
    write: (line) => {
      written.push(line);
      for (const part of answer) {
        if (part === null) emit("end");
        else emit("data", part);
      }
    },
  };
  return { socket, written };
};

// witness: apps/server/src/handover.ts | socket.write(attempt === undefined ? "prepared\n" : → socket.write(attempt === undefined ? "ready\n" :
it.effect("AW-GO: a server says prepared and opens its state on go", () =>
  Effect.gen(function* () {
    const { socket, written } = supervisor("go\n");
    expect(yield* awaitGo(socket)).toBe("go");
    expect(written).toEqual(["prepared\n"]);
  }),
);

// witness: apps/server/src/handover.ts |     const onEnd = () => settle("end"); →     const onEnd = () => settle("go");
it.effect("AW-EOF: a server whose supervisor closes before go ends untouched", () =>
  Effect.gen(function* () {
    const { socket } = supervisor(null);
    expect(yield* awaitGo(socket)).toBe("end");
  }),
);

// witness: apps/server/src/handover.ts |       if (newline !== -1) settle(received.slice(0, newline) === goLine ? "go" : "end"); →       if (newline !== -1) settle("go");
it.effect("AW-LINE: any line but go ends the server", () =>
  Effect.gen(function* () {
    const { socket } = supervisor("gone\n");
    expect(yield* awaitGo(socket)).toBe("end");
  }),
);

// witness: apps/server/src/handover.ts |       received += String(chunk); →       received = String(chunk);
it.effect("AW-SPLIT: a go split across reads still opens the state", () =>
  Effect.gen(function* () {
    const { socket } = supervisor("g", "o\n");
    expect(yield* awaitGo(socket)).toBe("go");
  }),
);

// witness: apps/server/src/handover.ts |   config.listenFd === undefined →   true
it("AW-LISTEN: a server serves on the supervisor's held socket in place of host and port", () => {
  expect(listenOptions({ host: undefined, port: 3773, listenFd: 3 })).toEqual({ fd: 3 });
  expect(listenOptions({ host: undefined, port: 3773 })).toEqual({ host: "127.0.0.1", port: 3773 });
});

// witness: apps/server/src/handover.ts |     const goLine = attempt === undefined ? "go" : `go ${attempt}`; →     const goLine = "go";
it.effect(
  "AW-ATTEMPT: under the loader a server says prepared with its attempt and opens only on go for that attempt; breaks: a go meant for an older or other attempt opens a second server on one store",
  () =>
    Effect.gen(function* () {
      const own = supervisor("go 7.ab12cd34.b\n");
      expect(yield* awaitGo(own.socket, "7.ab12cd34.b")).toBe("go");
      expect(own.written).toEqual(["prepared 7.ab12cd34.b\n"]);
      expect(yield* awaitGo(supervisor("go 6.ab12cd34.a\n").socket, "7.ab12cd34.b")).toBe("end");
      expect(yield* awaitGo(supervisor("go\n").socket, "7.ab12cd34.b")).toBe("end");
    }),
);

// witness: apps/server/src/handover.ts |   if (underLoader && Option.isNone(env.handoverFd)) →   if (underLoader && Option.isNone(env.listenFd))
it.effect(
  "AW-NOGATE: a server the loader started without its gate refuses before touching any state; breaks: a hand-started or misconfigured slot opens the store beside the running Mate",
  () =>
    Effect.gen(function* () {
      const outcome = yield* passHandoverGate.pipe(
        Effect.map(() => "opened"),
        Effect.catchTags({ LoaderGateMissing: () => Effect.succeed("refused") }),
        Effect.provide(
          ConfigProvider.layer(
            ConfigProvider.fromEnv({
              env: { MATE_LOADER: "1", MATE_LISTEN_FD: "3", MATE_ATTEMPT: "7.ab12cd34.b" },
            }),
          ),
        ),
      );
      expect(outcome).toBe("refused");
    }),
);

// witness: apps/server/src/handover.ts |     STATE_ENV, →     "MATE_LOADER_STATE_KEPT",
it.effect(
  "AW-STRIP: once the gate read them, the loader's keys and zcp's candidate flag are gone from the environment every child inherits; breaks: a terminal's mate or an agent's child takes itself for the loader's slot or a candidate",
  () =>
    Effect.gen(function* () {
      const keys = ["MATE_LOADER", "MATE_SLOT", "MATE_LOADER_STATE", "ZCP_UPDATE_CANDIDATE"];
      for (const key of keys) process.env[key] = "1";
      yield* passHandoverGate.pipe(
        Effect.catchTags({ LoaderGateMissing: () => Effect.void }),
        Effect.provide(ConfigProvider.layer(ConfigProvider.fromEnv({ env: { MATE_LOADER: "1" } }))),
      );
      expect(keys.filter((key) => process.env[key] !== undefined)).toEqual([]);
    }),
);
