import { expect, it } from "vite-plus/test";

import { makeMateSocketsAhead } from "./mateSocketsAhead.ts";

const URL_A = "wss://v1.test/ws";

function harness() {
  let now = 0;
  const timers: Array<{ readonly at: number; readonly run: () => void }> = [];
  const opened: Array<{ url: string; readyState: number; closed: boolean }> = [];
  const ahead = makeMateSocketsAhead({
    nowMs: () => now,
    setTimeout: (run, ms) => timers.push({ at: now + ms, run }),
    openSocket: (url) => {
      const socket = {
        url,
        readyState: 0,
        closed: false,
        close: () => {
          socket.closed = true;
        },
      };
      opened.push(socket);
      return socket as unknown as WebSocket;
    },
  });
  return {
    ahead,
    opened,
    pass: (ms: number) => {
      now += ms;
      for (const timer of timers.splice(0))
        (timer.at <= now ? timer.run : () => timers.push(timer))();
    },
  };
}

// witness: packages/client-runtime/src/data/adapters/mateSocketsAhead.ts | if (socket.readyState !== CONNECTING && socket.readyState !== OPEN) return null; → if (socket.readyState === OPEN) return null;
it("AD-SOCKETAHEAD: a socket opened at the press goes once to the attempt that dials its address, and one already closed to none", () => {
  const { ahead, opened } = harness();
  ahead.open(URL_A);
  expect(ahead.take("wss://v2.test/ws")).toBeNull();
  opened[0]!.readyState = 1;
  expect(ahead.take(URL_A)).toBe(opened[0]);
  expect(ahead.take(URL_A)).toBeNull();
  const closed = harness();
  closed.ahead.open(URL_A);
  closed.opened[0]!.readyState = 3;
  expect(closed.ahead.take(URL_A)).toBeNull();
});

// witness: packages/client-runtime/src/data/adapters/mateSocketsAhead.ts | if (last !== undefined && host.nowMs() - last < AGAIN_MS) return; →
it("AD-SOCKETUNTAKEN: a socket no attempt takes while the Mate waits for its ticket is closed, and its address is dialled ahead once a minute", () => {
  const { ahead, opened, pass } = harness();
  ahead.open(URL_A);
  pass(4_000);
  expect(opened[0]!.closed).toBe(true);
  expect(ahead.take(URL_A)).toBeNull();
  ahead.open(URL_A);
  expect(opened).toHaveLength(1);
  pass(60_000);
  ahead.open(URL_A);
  expect(opened).toHaveLength(2);
});
