import { expect, it } from "vite-plus/test";

import { leaseStateOf } from "./leaseState.ts";

const parked = { state: "parked" };
const held = { state: "held" };
const doubtedAt = "2026-10-23T18:00:02Z";
const doubted = { state: "held", unverified: true, unverifiedAt: doubtedAt };
const older = "2026-10-23T18:00:01.900000001Z";
const newer = "2026-10-23T18:00:02.100000001Z";

// witness: apps/server/src/zerops/lease/leaseState.ts | case "parked": → case "asleep":
it("LB-STATE: A copy's state is the word of zcp's file, and a word that says nothing of it keeps what was known; breaks: a woken Draft stays asleep, or a copy zcp could not reach loses the address it had", () => {
  for (const { told, last, want } of [
    { told: "parked", last: { ...held, unverified: false }, want: parked },
    { told: "parked", last: undefined, want: parked },
    { told: "starting", last: parked, want: held },
    { told: "running", last: parked, want: held },
    { told: "running", last: undefined, want: held },
    { told: "stopped", last: parked, want: held },
    { told: "failed", last: parked, want: held },
    { told: "gone", last: held, want: held },
    { told: "gone", last: undefined, want: { ...doubted, unverifiedAt: newer } },
    { told: "unknown", last: parked, want: parked },
    { told: "unknown", last: doubted, want: doubted },
    { told: "unknown", last: undefined, want: { ...doubted, unverifiedAt: newer } },
    { told: undefined, last: parked, want: parked },
    { told: undefined, last: undefined, want: held },
    { told: "a-later-word", last: held, want: held },
    { told: "a-later-word", last: undefined, want: { ...doubted, unverifiedAt: newer } },
  ]) {
    expect(
      leaseStateOf({ state: told, stateAt: newer }, last),
      `told ${told}, last ${last?.state}`,
    ).toEqual(want);
  }
});

// witness: apps/server/src/zerops/lease/leaseState.ts | stampMs(told?.stateAt) <= stampMs(last.unverifiedAt) → false
it("LB-STATEDOUBT: Only a word of zcp's file later than the answer that could not confirm the copy clears that; breaks: a rewrite of the file opens the address of a copy that may no longer be this Mate's", () => {
  const told = (state: string, stateAt: string | undefined, last = {}) =>
    leaseStateOf({ state, stateAt }, { ...doubted, ...last });
  expect(told("running", older)).toEqual(doubted);
  expect(told("running", doubtedAt)).toEqual(doubted);
  expect(told("running", undefined)).toEqual(doubted);
  expect(told("parked", older)).toEqual({ ...doubted, state: "parked" });
  expect(told("running", newer, { state: "parked" })).toEqual(held);
  expect(told("running", newer, { unverifiedAt: undefined }), "said before it had a time").toEqual({
    state: "held",
    unverified: true,
  });
});
