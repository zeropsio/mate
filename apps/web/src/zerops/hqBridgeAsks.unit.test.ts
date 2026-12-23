import type { ZeropsSessionClient } from "@zerops/session/session.client";
import type { SessionView } from "@zerops/session/session.model";
import { expect, it } from "vite-plus/test";

import { makeHqBridgeAsks } from "./hqBridgeAsks";

const PERSON = { userId: "a", accessToken: "t" } as SessionView;
const settled = async () => {
  for (let turn = 0; turn < 10; turn += 1) await Promise.resolve();
};

/** HQ's bridge as the session package opens it: each frame answers only when the case says so. */
function bridge() {
  let now = 0;
  const timers: { readonly at: number; readonly run: () => void }[] = [];
  const frames: {
    readonly load: () => void;
    readonly answer: (view: SessionView | null) => void;
    given: boolean;
  }[] = [];
  const client = makeHqBridgeAsks(
    () => {
      let answered: SessionView | null | undefined;
      let load!: () => void;
      let ready!: (view: SessionView | null) => void;
      const loaded = new Promise<void>((resolve) => (load = resolve));
      const first = new Promise<SessionView | null>((resolve) => (ready = resolve));
      const frame = {
        load,
        answer: (view: SessionView | null) => {
          answered = view;
          ready(view);
        },
        given: false,
      };
      frames.push(frame);
      return {
        client: {
          ready: () => first,
          mode: () => (answered === undefined ? null : "bridge"),
          current: () => answered ?? null,
          changes: () => () => undefined,
        } as unknown as ZeropsSessionClient,
        loaded,
        giveUp: () => (frame.given = true),
      };
    },
    (delayMs, run) => timers.push({ at: now + delayMs, run }),
  );
  const pass = async (ms: number) => {
    await settled();
    now += ms;
    for (const timer of timers.splice(0).toSorted((a, b) => a.at - b.at)) {
      if (timer.at <= now) timer.run();
      else timers.push(timer);
    }
    await settled();
  };
  return { client, frames, pass };
}

// witness: apps/web/src/zerops/hqBridgeAsks.ts | if (waiting === resolve && first === held) replace(); → if (waiting === resolve && first !== held) replace();
it("CDS-HQ-BRIDGE-LOST: A bridge frame that loaded and says nothing for a second is replaced within the same ask, and the new frame's answer is the ask's; breaks: one page request lost to a network change leaves a load without its session", async () => {
  const { client, frames, pass } = bridge();
  const answer = client.ready();
  frames[0]!.load();
  await pass(1_000);
  expect(frames.map((frame) => frame.given)).toEqual([true, false]);
  frames[1]!.answer(PERSON);
  expect(await answer).toBe(PERSON);
});

// witness: apps/web/src/zerops/hqBridgeAsks.ts | if (asked) replace(); → if (!asked) replace();
it("CDS-HQ-BRIDGE-AGAIN: An ask that got no answer in five seconds fails, the next ask opens a new frame, and an answer between the two reaches the listeners; breaks: every later ask waits on the frame that will never answer, or a slow answer is lost", async () => {
  const { client, frames, pass } = bridge();
  const heard: (SessionView | null)[] = [];
  client.changes((view) => heard.push(view));
  const failed = client.ready().then(
    () => "answered",
    () => "no answer",
  );
  await pass(5_000);
  expect(await failed).toBe("no answer");
  expect(frames.map((frame) => frame.given)).toEqual([false]);
  const next = client.ready().catch(() => "no answer");
  expect(frames.map((frame) => frame.given)).toEqual([true, false]);
  await pass(5_000);
  await next;
  frames[0]!.answer(null);
  frames[1]!.answer(PERSON);
  await settled();
  expect(heard).toEqual([PERSON]);
});

// witness: apps/web/src/zerops/hqBridgeAsks.ts | if (waiting !== null && asking !== null) return asking; → if (waiting !== null && asking === null) return asking;
it("CDS-HQ-BRIDGE-SHARED: Who asks while an ask is out shares its frame and its answer; breaks: the app starting throws away the frame the page's boot entry opened and waits for a second one", async () => {
  const { client, frames } = bridge();
  const first = client.ready();
  const boot = frames.length;
  expect(client.ready()).toBe(first);
  expect(frames).toHaveLength(boot);
  frames.at(-1)!.answer(PERSON);
  expect(await first).toBe(PERSON);
});
