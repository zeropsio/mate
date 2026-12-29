import { expect, it } from "vite-plus/test";

import { leaseStateOf } from "./leaseState.ts";

const parked = { state: "parked" };
const held = { state: "held", unverified: false };
const unconfirmed = { state: "held", unverified: true };

// witness: apps/server/src/zerops/lease/leaseState.ts | case "parked": → case "asleep":
it("LB-STATE: A copy's state is the word of zcp's file, and a word that says nothing of it keeps what was known; breaks: a woken Draft stays asleep, or a copy zcp could not reach loses the address it had", () => {
  for (const { told, last, want } of [
    { told: "parked", last: held, want: { state: "parked" } },
    { told: "parked", last: undefined, want: { state: "parked" } },
    { told: "starting", last: parked, want: { state: "held" } },
    { told: "running", last: unconfirmed, want: { state: "held" } },
    { told: "running", last: undefined, want: { state: "held" } },
    { told: "stopped", last: parked, want: { state: "held" } },
    { told: "failed", last: parked, want: { state: "held" } },
    { told: "gone", last: held, want: held },
    { told: "gone", last: undefined, want: unconfirmed },
    { told: "unknown", last: parked, want: parked },
    { told: "unknown", last: undefined, want: unconfirmed },
    { told: undefined, last: parked, want: parked },
    { told: undefined, last: undefined, want: { state: "held" } },
    { told: "a-later-word", last: held, want: held },
    { told: "a-later-word", last: undefined, want: unconfirmed },
  ]) {
    expect(leaseStateOf(told, last), `told ${told}, last ${last?.state}`).toEqual(want);
  }
});
