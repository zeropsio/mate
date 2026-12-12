import { expect, it } from "vite-plus/test";

import { changePressSaid, changePressState, type ChangePressRead } from "./changePress.ts";

const settled: ChangePressRead = { kind: "read", refreshing: false, unavailable: false };
const idle = { connected: true, hqAway: false, underWay: false, offered: true };
const kindOf = (read: ChangePressRead, ask: Partial<typeof idle> = {}) => {
  const state = changePressState(read, { ...idle, ...ask });
  return state.kind === "held" ? state.cause : state.kind;
};

// witness: packages/client-runtime/src/zerops/work/changePress.ts |       return offered ? READY : held("not-offered", CHANGE_PRESS_WORDS.notOffered); →       return READY;
it("WSA-PRESSREADY: An act HQ writes can be pressed only when the change's record is read, settled, answering and still offers it, with no press of it on its way; otherwise it stands held with its cause; breaks: a press enabled while its record is missing, so it opens the sheet or does nothing", () => {
  expect([
    kindOf(settled),
    kindOf(settled, { offered: false }),
    kindOf({ kind: "reading" }),
    kindOf({ kind: "read", refreshing: true, unavailable: false }),
    kindOf({ kind: "read", refreshing: false, unavailable: true }),
    kindOf({ kind: "gone" }),
    kindOf({ kind: "unavailable", reason: "timeout" }),
    kindOf({ kind: "refused", reason: "forbidden" }),
    kindOf(settled, { connected: false }),
  ]).toEqual([
    "ready",
    "not-offered",
    "reading",
    "reconnecting",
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
    kindOf({ kind: "read", refreshing: true, unavailable: false }, { underWay: true }),
    kindOf({ kind: "reading" }, { underWay: true }),
  ]).toEqual(["on-its-way", "on-its-way", "on-its-way"]);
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

// witness: packages/client-runtime/src/zerops/work/changePress.ts |       return { line: CHANGE_PRESS_WORDS.accepted, failed: false }; →       return { line: CHANGE_PRESS_WORDS.accepted, failed: true };
it("WSA-PRESSSAID: A press HQ accepted, or one the change moved under, is never said as failed; a refusal and an unconfirmed press are; breaks: an Accept that went through reported as HQ could not complete the request", () => {
  expect(
    [
      changePressSaid({ kind: "accepted" }),
      changePressSaid({ kind: "moved" }),
      changePressSaid({ kind: "refused", reason: "revision_conflict" }),
      changePressSaid({ kind: "unanswered", reason: undefined }),
    ].map(({ failed }) => failed),
  ).toEqual([false, false, true, true]);
});
