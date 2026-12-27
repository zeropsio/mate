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
    panel: { show: () => ({ shown: false, why: "nothing to show here" }) },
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

// witness: apps/web/src/zerops/voice/call/callSession.ts | if (now().link !== "live" || shown === looked) return; → if (shown === looked) return;
it("VCH-SCREEN: A call's voice is told which design stands on the person's screen once the call is live, again only when it changes, and when none stands there any more; breaks: on a call with the Guestbook design open the voice writes a message that changes the app", () => {
  const call = called(NOT_BEGUN);
  const guestbook = { design: "Guestbook", page: "Home" };
  call.session.looks(guestbook);
  expect(call.told).toEqual([]);
  call.line.hears({ kind: "connected" });
  call.session.looks(guestbook);
  call.session.looks({ design: "Guestbook", page: "Sign in" });
  call.session.looks(null);
  expect(
    call.told.map(({ kind, text }) => [
      kind,
      text.includes("Guestbook"),
      text.includes("Home"),
      text.includes("Sign in"),
    ]),
  ).toEqual([
    ["know", true, true, false],
    ["know", true, false, true],
    ["know", false, false, false],
  ]);
});
