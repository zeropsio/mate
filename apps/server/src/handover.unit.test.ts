import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { awaitGo, type GateSocket, listenOptions } from "./handover.ts";

/**
 * The supervisor's end of the handover socket, in memory. Its answer comes once the server has
 * written, so an answer can never precede `prepared`.
 */
const supervisor = (...answer: ReadonlyArray<string | null>) => {
  const written: Array<string> = [];
  const listeners = new Map<string, Set<(chunk: string) => void>>();
  const emit = (event: string, chunk = "") => {
    for (const listener of [...(listeners.get(event) ?? [])]) listener(chunk);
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

// witness: apps/server/src/handover.ts |     socket.write("prepared\n"); →     socket.write("ready\n");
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

// witness: apps/server/src/handover.ts |       if (newline !== -1) settle(received.slice(0, newline) === "go" ? "go" : "end"); →       if (newline !== -1) settle("go");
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
