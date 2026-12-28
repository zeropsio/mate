import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { afterEach, expect, it } from "vite-plus/test";

import { BROWSER_CLOCK } from "./callClock";
import { handClock } from "./callClock.testing";
import type { ChangeTruth } from "./callChanges";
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
function called(read: WorkNow | null, clock = BROWSER_CLOCK) {
  const told: CallNews[] = [];
  const shares: boolean[] = [];
  const line: { hears: (event: CallEvent) => void } = { hears: () => undefined };
  startCall(
    {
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
          share: (on) => void shares.push(on),
          end: async () => false,
        };
      },
    },
    clock,
  );
  return { told, shares, line, session: useCallStore.getState().session! };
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

// witness: apps/web/src/zerops/voice/call/callSession.ts | if (around === null || now().link !== "live") return; → if (around === null) return;
it("VCH-SCREEN: A call's voice is told what stands around it once the call is live, again only when it changes, the picture before what became of a change, and while it is not known how they stand nothing is told of them; breaks: on a call with the Guestbook design open the voice writes a message that changes the app", () => {
  const call = called(NOT_BEGUN);
  const looks = (text: string, truths: ReadonlyArray<ChangeTruth> | null = []) =>
    call.session.looks({
      app: "shop",
      text,
      head: () => text,
      changes: truths === null ? null : [{ number: 7, title: "Cart", truths }],
    });
  const told = () =>
    call.told.splice(0).map(({ change, picture, text }) => change?.is ?? (picture && text));
  looks("The design Guestbook.");
  expect(told()).toEqual([]);
  call.line.hears({ kind: "connected" });
  looks("The design Guestbook.");
  looks("The design Menu.");
  looks("The design Menu.");
  expect(told()).toEqual(["The design Guestbook.", "The design Menu."]);
  looks("Not known.", null);
  expect(told()).toEqual(["Not known."]);
  looks("Merged.", [{ is: "merged" }]);
  expect(told()).toEqual(["Merged.", "merged"]);
});

// witness: apps/web/src/zerops/voice/call/callSession.ts | event.kind === "you-speak" || !timers.has("shared") → true
it("VCH-FORGOTTEN: A shared window is let go after five minutes without a word of its person, whatever the Mate says and works on", async () => {
  const { clock, pass } = handClock();
  const call = called(NOT_BEGUN, clock);
  call.line.hears({ kind: "connected" });
  call.session.work("works");
  call.line.hears({ kind: "sight", now: "on" });
  await pass(200_000);
  call.line.hears({ kind: "you-speak" });
  await pass(200_000);
  call.line.hears({ kind: "mate-says", id: "a", words: ["Hotovo."] });
  call.line.hears({ kind: "dropped" });
  call.line.hears({ kind: "sight", now: "opening" });
  await pass(99_000);
  call.line.hears({ kind: "connected" });
  call.line.hears({ kind: "sight", now: "on" });
  expect(call.shares).toEqual([]);
  await pass(2000);
  expect(call.shares).toEqual([false]);
  call.session.end();
});
