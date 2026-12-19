import { expect, it } from "vite-plus/test";

import {
  changePressSaid,
  changePressState,
  changePressUnderWay,
  type ChangePressesSent,
  type ChangePressRead,
} from "./changePress.ts";

const settled: ChangePressRead = { kind: "read", unavailable: false };
const idle = { connected: true, hqAway: false, underWay: false, offered: true };
const kindOf = (read: ChangePressRead, ask: Partial<typeof idle> = {}) => {
  const state = changePressState(read, { ...idle, ...ask });
  return state.kind === "held" ? state.cause : state.kind;
};

// witness: packages/client-runtime/src/zerops/work/changePress.ts |       return offered ? READY : held("not-offered", CHANGE_PRESS_WORDS.notOffered); →       return READY;
it("WSA-PRESSREADY: An act HQ writes can be pressed only when the change's record is read, answering and still offers it, with no press of it on its way; otherwise it stands held with its cause; breaks: a press enabled while its record is missing, so it opens the sheet or does nothing", () => {
  expect([
    kindOf(settled),
    kindOf(settled, { offered: false }),
    kindOf({ kind: "reading" }),
    kindOf({ kind: "read", unavailable: true }),
    kindOf({ kind: "gone" }),
    kindOf({ kind: "unavailable", reason: "timeout" }),
    kindOf({ kind: "refused", reason: "forbidden" }),
    kindOf(settled, { connected: false }),
  ]).toEqual([
    "ready",
    "not-offered",
    "reading",
    "not-answering",
    "gone",
    "unreadable",
    "unreadable",
    "connecting",
  ]);
});

// witness: packages/client-runtime/src/zerops/work/changePress.ts |   if (hqAway) return held("hq-away", CHANGE_PRESS_WORDS.reconnecting); →   if (hqAway && read.kind !== "read") return held("hq-away", CHANGE_PRESS_WORDS.reconnecting);
it("WSA-PRESSHQAWAY: While the link to HQ is lost the press stands held, even though the change's record still reads settled from before; breaks: Accept enabled after a cut socket, pressed, answered at once in the tab and never sent", () => {
  expect([kindOf(settled, { hqAway: true }), kindOf(settled, { hqAway: false })]).toEqual([
    "hq-away",
    "ready",
  ]);
});

// witness: packages/client-runtime/src/zerops/work/changePress.ts |   if (underWay) return ON_ITS_WAY; →   if (underWay && read.kind === "read") return ON_ITS_WAY;
it("WSA-PRESSONITSWAY: A press on its way shows as on its way whatever its record is doing meanwhile; breaks: a press already sent offered again during a reconnect, so a second press sends twice", () => {
  expect([
    kindOf(settled, { underWay: true }),
    kindOf({ kind: "read", unavailable: true }, { underWay: true }),
    kindOf({ kind: "reading" }, { underWay: true }),
  ]).toEqual(["on-its-way", "on-its-way", "on-its-way"]);
});

const nothingSent: ChangePressesSent = { sent: null, elsewhere: false, settling: false };

// witness: packages/client-runtime/src/zerops/work/changePress.ts |   return !sent.sent.askAgain || press !== sent.sent.press; →   return !sent.sent.askAgain;
it("WSA-PRESSASKAGAIN: A press HQ may not have received stands free for its own act, so pressing it again asks again, and holds every other act; breaks: Accept and merge drawn enabled beside an unconfirmed Accept, pressed, and nothing sent", () => {
  const unconfirmed = { ...nothingSent, sent: { press: "accept", askAgain: true } };
  expect([
    changePressUnderWay(unconfirmed, "accept"),
    changePressUnderWay(unconfirmed, "accept-merge"),
    changePressUnderWay(unconfirmed),
    changePressUnderWay({ ...nothingSent, sent: { press: "accept", askAgain: false } }, "accept"),
  ]).toEqual([false, true, true, true]);
});

// witness: packages/client-runtime/src/zerops/work/changePress.ts |   if (sent.elsewhere || sent.settling) return true; →   if (sent.elsewhere) return true;
it("WSA-PRESSSETTLING: While a press is asked again, or the change's record is read again after one, every act holds; breaks: Accept drawn enabled while its record is read again after it moved, pressed, and nothing sent", () => {
  expect([
    changePressUnderWay({ ...nothingSent, settling: true }, "accept"),
    changePressUnderWay(nothingSent, "accept"),
  ]).toEqual([true, false]);
});

// witness: packages/client-runtime/src/zerops/work/changePress.ts |       return { line: CHANGE_PRESS_WORDS.notSent(outcome.reason), failed: true }; →       return { line: CHANGE_PRESS_WORDS.refused(outcome.reason), failed: true };
it("WSA-PRESSNOTSENT: A press answered in the tab because HQ was out of reach is said as not sent, never as HQ's refusal; breaks: the card says HQ refused a request HQ never received", () => {
  expect(
    changePressSaid({ kind: "not-sent", reason: "HQ is not reachable. Try again shortly." }),
  ).toEqual({
    line: "Not sent: HQ is not reachable. Try again shortly.",
    failed: true,
  });
});

// witness: packages/client-runtime/src/zerops/work/changePress.ts |       return { line: CHANGE_PRESS_WORDS.moved, failed: false }; →       return { line: CHANGE_PRESS_WORDS.moved, failed: true };
it("WSA-PRESSSAID: A press the change moved under is never said as failed; a refusal and an unconfirmed press are; breaks: a press nothing came of because the change moved reported as HQ could not complete the request", () => {
  expect(
    [
      changePressSaid({ kind: "moved" }),
      changePressSaid({ kind: "refused", reason: "revision_conflict" }),
      changePressSaid({ kind: "unanswered", reason: undefined }),
    ].map(({ failed }) => failed),
  ).toEqual([false, true, true]);
});
