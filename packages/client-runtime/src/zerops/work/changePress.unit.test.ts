import { expect, it } from "vite-plus/test";

import {
  changePressAwaited,
  changePressOutcomeStands,
  changePressResolved,
  changePressSaid,
  changePressShown,
  changePressState,
  changePressUnderWay,
  type ChangePressesSent,
  type ChangePressRead,
  mergeAttemptOutcome,
} from "./changePress.ts";
import { changePressRecord } from "../../data/projections/hqChangeMetadata.ts";
import { KIT_CHANGE } from "../../data/projections/work/__fixtures__/changeSheet.ts";

const settled: ChangePressRead = { kind: "read", refreshing: false, unavailable: false };
const idle = { connected: true, hqAway: false, underWay: false, offered: true };
const kindOf = (
  read: ChangePressRead,
  ask: Partial<typeof idle> & { readonly drawnByWork?: boolean } = {},
) => {
  const state = changePressState(read, { ...idle, ...ask });
  return state.kind === "held" ? state.cause : state.kind;
};

// witness: packages/client-runtime/src/zerops/work/changePress.ts |       if (offered) return READY; →       return READY;
it("WSA-PRESSREADY: An act HQ writes can be pressed only when the change's record is read, answering and still offers it, with no press of it on its way; otherwise it stands held with its cause; breaks: a press enabled while its record is missing, so it opens the sheet or does nothing", () => {
  expect([
    kindOf(settled),
    kindOf(settled, { offered: false }),
    kindOf({ kind: "reading" }),
    kindOf({ kind: "read", refreshing: false, unavailable: true }),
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
    kindOf({ kind: "read", refreshing: false, unavailable: true }, { underWay: true }),
    kindOf({ kind: "reading" }, { underWay: true }),
  ]).toEqual(["on-its-way", "on-its-way", "on-its-way"]);
});

// witness: packages/client-runtime/src/zerops/work/changePress.ts |       return drawnByWork ? AWAITS_RECORD : held("not-offered", CHANGE_PRESS_WORDS.notOffered); →       return held("not-offered", CHANGE_PRESS_WORDS.notOffered);
it("WSA-PRESSAWAITSRECORD: A press drawn from the change's Work can be pressed while HQ's record of the change is still read or lags behind Work, and awaits that record; drawn from the record itself it stands held; breaks: Accept right after a hand-over drawn dead while the record catches up, pressed, and nothing happens", () => {
  expect([
    kindOf({ kind: "reading" }, { drawnByWork: true }),
    kindOf(settled, { offered: false, drawnByWork: true }),
    kindOf(settled, { offered: false }),
    kindOf(settled, { offered: false, drawnByWork: true, hqAway: true }),
  ]).toEqual(["awaits-record", "awaits-record", "not-offered", "hq-away"]);
});

// witness: packages/client-runtime/src/zerops/work/changePress.ts |         : heldAwaited("not-offered", CHANGE_PRESS_WORDS.notOffered); →         : { kind: "wait" };
it("WSA-PRESSAWAITED: A press awaiting the record goes the moment the record is read and offers it, and once a read asked after the press has ended it goes or says why, never left waiting; breaks: a press made on a lagging record left on its way for good", () => {
  const awaited = (read: ChangePressRead, offered: boolean, asked?: "answered" | "unanswered") => {
    const state = changePressAwaited(read, { offered, asked, judging: "judged" });
    return state.kind === "held" ? state.cause : state.kind;
  };
  expect([
    awaited({ kind: "reading" }, false),
    awaited(settled, true),
    awaited(settled, false),
    awaited({ ...settled, refreshing: true }, true),
    awaited(settled, false, "answered"),
    awaited(settled, true, "answered"),
    awaited(settled, false, "unanswered"),
  ]).toEqual(["wait", "send", "wait", "wait", "not-offered", "send", "not-answering"]);
});

// witness: packages/client-runtime/src/zerops/work/changePress.ts |       if (judging === "judging") return WAIT; →       if (judging === "judging") return heldAwaited("not-offered", CHANGE_PRESS_WORDS.notOffered);
it("WSA-PRESSJUDGED: A press made while HQ compares the change with a main that just moved waits for that, past the fresh read, and goes once HQ offers it; compared for too long, it says so until HQ offers it; breaks: Accept and merge pressed the second another change merged is dropped, its why gone before anyone reads it, and nothing happens", () => {
  const awaited = (offered: boolean, judging: "judged" | "judging" | "overdue") => {
    const state = changePressAwaited(settled, { offered, asked: "answered", judging });
    return state.kind === "held" ? state.cause : state.kind;
  };
  expect([
    awaited(false, "judging"),
    awaited(true, "judged"),
    awaited(false, "judged"),
    awaited(false, "overdue"),
  ]).toEqual(["wait", "send", "not-offered", "judging"]);
  const overdue = { kind: "held", cause: "judging", why: "Still compared" } as const;
  expect([
    changePressOutcomeStands(overdue, changePressState(settled, idle), false),
    changePressOutcomeStands(overdue, changePressState(settled, idle), true),
  ]).toEqual([true, false]);
});

// witness: packages/client-runtime/src/zerops/work/changePress.ts |       return { line: outcome.why, failed: false }; →       return { line: outcome.why, failed: true };
it("WSA-PRESSHELDSAYS: A held press, pressed, says why it did not go, never as a failure; breaks: Accept pressed while HQ's link is away reported as HQ refusing it", () => {
  expect(changePressSaid({ kind: "held", cause: "hq-away", why: "Reconnecting…" })).toEqual({
    line: "Reconnecting…",
    failed: false,
  });
});

// witness: packages/client-runtime/src/zerops/work/changePress.ts |   return hold.kind === "held"; →   return true;
it('WSA-PRESSHELDSTANDS: A held press\'s why is said while its hold lasts, and one HQ no longer offers until HQ offers the act again; breaks: "Reconnecting…" left under Accept after HQ came back, or "This is no longer offered" left beside a Merge the card offers', () => {
  const away = changePressState(settled, { ...idle, hqAway: true });
  const back = changePressState(settled, idle);
  const said = { kind: "held", cause: "hq-away", why: "Reconnecting…" } as const;
  const gone = { kind: "held", cause: "not-offered", why: "No longer offered" } as const;
  expect([
    changePressOutcomeStands(said, away, true),
    changePressOutcomeStands(said, back, true),
    changePressOutcomeStands(gone, back, false),
    changePressOutcomeStands(gone, back, true),
    changePressOutcomeStands({ kind: "moved" }, back, true),
  ]).toEqual([true, false, true, false, true]);
});

// witness: packages/client-runtime/src/zerops/work/changePress.ts | !read.unavailable && !offered; → !read.unavailable && offered;
it('WSA-PRESSRESOLVED: A press whose answer was lost is over once the record read since no longer offers it, and stands unconfirmed while the record offers it, is read again or HQ is silent; breaks: "It may not have gone through" left beside Accepted after HQ took the Accept', () => {
  expect([
    changePressResolved(settled, false),
    changePressResolved({ kind: "gone" }, false),
    changePressResolved(settled, true),
    changePressResolved({ ...settled, refreshing: true }, false),
    changePressResolved({ ...settled, unavailable: true }, false),
    changePressResolved({ kind: "reading" }, false),
  ]).toEqual([true, true, false, false, false, false]);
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

// witness: packages/client-runtime/src/zerops/work/changePress.ts |       return { what: CHANGE_PRESS_WORDS.notSent, reason: CHANGE_PRESS_WORDS.pressAgain }; →       return { what: CHANGE_PRESS_WORDS.refused, reason: CHANGE_PRESS_WORDS.pressAgain };
it("WSA-PRESSNOTSENT: A press answered in the tab because HQ was out of reach is said as not sent, never as HQ's refusal; breaks: the card says HQ refused a request HQ never received", () => {
  expect(changePressSaid({ kind: "not-sent" })).toEqual({
    line: "It didn't go through. Nothing changed. Press it again.",
    failed: true,
  });
});

// witness: packages/client-runtime/src/zerops/work/changePress.ts |       if (act.unsent === true) return { kind: "not-sent" }; →       if (act.unsent === true) return { kind: "refused", reason: act.reason ?? undefined };
it("WSA-MERGEUNSENT: A Merge whose attempt never reached HQ is not sent and may be pressed again, and one HQ refused is refused; breaks: a Merge HQ was not answering said as HQ refusing it", () => {
  const notAnswering = "No answer right now.";
  expect([
    mergeAttemptOutcome({
      stage: "failed",
      code: null,
      reason: notAnswering,
      unsent: true,
    }),
    mergeAttemptOutcome({ stage: "failed", code: "conflict", reason: "Main moved." }),
    mergeAttemptOutcome({ stage: "working" }),
  ]).toEqual([{ kind: "not-sent" }, { kind: "refused", reason: "Main moved." }, undefined]);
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

// witness: packages/client-runtime/src/data/projections/hqChangeMetadata.ts |   if (listed === undefined || (read.kind !== "reading" && read.kind !== "unavailable")) return read; →   return read;
it("WSA-PRESSLISTED: A press acts on the change as the application's detail lists it while its review is still read or went unanswered, and on HQ's own answer once read, gone or refused; breaks: a Merge pressed as the card opens waits on the review's read and says Couldn't read it: No answer came in time, never sent", () => {
  const listed = changePressRecord({ kind: "reading" }, KIT_CHANGE);
  expect(listed).toMatchObject({
    kind: "read",
    detail: { change: KIT_CHANGE, review: { files: null, commits: null } },
    refreshing: false,
    unavailable: false,
  });
  expect(
    changePressRecord({ kind: "unavailable", reason: "No answer came in time." }, KIT_CHANGE).kind,
  ).toBe("read");
  expect(
    changePressAwaited(listed as ChangePressRead, {
      offered: true,
      asked: undefined,
      judging: "judged",
    }).kind,
  ).toBe("send");
  for (const read of [{ kind: "gone" }, { kind: "refused", reason: "no" }] as const)
    expect(changePressRecord(read, KIT_CHANGE)).toBe(read);
  expect(changePressRecord({ kind: "reading" }, undefined)).toEqual({ kind: "reading" });
});

// witness: packages/client-runtime/src/zerops/work/changePress.ts | offers === undefined || → offers !== undefined &&
it("WSA-ROWPRESS: A row HQ asks the reader by draws its press while the change is still read and wherever HQ offers it, and not once HQ offers it no more; breaks: the tasks panel lists a Draft that waits for the reader and nothing to press", () => {
  expect(changePressShown(undefined, "accept")).toBe(true);
  expect(changePressShown([{ press: "send-back" }, { press: "accept" }], "accept")).toBe(true);
  expect(changePressShown([{ press: "send-back" }], "accept")).toBe(false);
});
