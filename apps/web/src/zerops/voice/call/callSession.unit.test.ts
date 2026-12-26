import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { afterEach, expect, it } from "vite-plus/test";

import type { CallEvent, CallNews } from "./callEngine";
import { startCall, useCallStore } from "./callSession";
import { NOT_BEGUN, type WorkNow } from "./callWork";

const WAITS: WorkNow = { ...NOT_BEGUN, waits: { kind: "press", id: "p", words: "wants to run" } };

// The call's own sounds play to nobody here.
Object.assign(globalThis, {
  Audio: class {
    play = async () => undefined;
  },
});

/** A call whose opening reads the conversation once, as its line does. */
function called(read: WorkNow | null) {
  const told: CallNews[] = [];
  const line: { hears: (event: CallEvent) => void } = { hears: () => undefined };
  startCall({
    place: {
      threadRef: { environmentId: EnvironmentId.make("e"), threadId: ThreadId.make("t") },
      mateName: "Nova",
      tint: "sky" as never,
      shape: "round" as never,
      projectName: null,
    },
    from: null,
    czech: false,
    box: {} as never,
    conversation: () => (read === null ? null : { now: () => read, unseenSince: () => null }),
    connect: (hears, _hands, _czech, conversation) => {
      line.hears = hears;
      conversation()?.now();
      return {
        levels: () => ({ you: 0, mate: 0 }) as never,
        mute: () => undefined,
        letSpeak: () => undefined,
        tell: (news) => void told.push(news),
        end: async () => false,
      };
    },
  });
  return { told, line, session: useCallStore.getState().session! };
}
afterEach(() => useCallStore.getState().session?.end());

// witness: apps/web/src/zerops/voice/call/callSession.ts | if (now().link === "live") standsNow(); →
it("VCH-FIRSTREAD: Work the page read only after its call began is told as it stands; one the call was opened with is not told again", () => {
  const late = called(null);
  late.line.hears({ kind: "connected" });
  expect(late.told).toEqual([]);
  late.session.sees(WAITS);
  expect(late.told.map(({ kind }) => kind)).toEqual(["know", "say"]);
  late.session.sees(WAITS);
  expect(late.told).toHaveLength(2);

  const before = called(WAITS);
  before.session.sees(WAITS);
  before.line.hears({ kind: "connected" });
  expect(before.told).toEqual([]);
});
