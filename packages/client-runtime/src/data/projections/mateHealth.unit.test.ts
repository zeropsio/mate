import { expect, it } from "vite-plus/test";

import { EnvironmentId, type MateHealth } from "@t3tools/contracts";

import { mateSummaryKeyOf } from "../families/hqMate.ts";
import { mateHealthFamily } from "../families/mateHealth.ts";
import { scopeOf } from "../families/spec.ts";
import { emptyAccount, linkKeys, type AccountState, type StreamKey } from "../model.ts";
import { reduceAccount, type AccountInput, type Row } from "../reducer.ts";
import { readsOfState } from "../store.ts";
import type { StreamEvent } from "../streamMachine.ts";
import { mateHealth } from "./mateHealth.ts";

const ORG = "org";
const PROJECT = "ada";
const RELAYED = scopeOf(mateHealthFamily, ORG);
const health: MateHealth = {
  source: { environmentId: EnvironmentId.make("env"), epoch: 1, incarnation: "run", revision: 7 },
  sampledAt: "2026-12-08T00:00:00.000Z",
  evidence: {
    status: "strained",
    severity: "critical",
    resources: ["disk"],
    memory: null,
    io: null,
    disk: { free: 0, total: 1024 },
    unavailable: [],
  },
};
const stream = (key: StreamKey, event: StreamEvent): AccountInput => ({
  kind: "stream",
  key,
  now: 0,
  event,
});
/** HQ's summary of the Mate on one navigation delivery, read as the HQ adapter reads it. */
const relayed = (revision: number, healthState: "live" | "stored"): AccountInput => ({
  kind: "delivery",
  via: "hq-stream",
  scopes: [{ scope: RELAYED, generation: 1 }],
  reset: revision === 1,
  rows: [
    {
      family: "mateHealth",
      id: PROJECT,
      revision: { kind: "hq", incarnation: "scope", revision },
      value: mateHealthFamily.hq!.decode(
        {
          identity: {},
          main: null,
          threads: null,
          conversations: null,
          crew: null,
          logins: null,
          presence: { online: true, since: "2026-12-08T00:00:00.000Z", overview: "live" },
          health,
          healthState,
          attention: null,
          attentionState: "none",
        },
        mateSummaryKeyOf(PROJECT),
      ),
    } as Row,
  ],
  removals: [],
});
const apply = (state: AccountState, inputs: ReadonlyArray<AccountInput>) =>
  inputs.reduce((next, input) => reduceAccount(next, input).state, state);
const read = (state: AccountState) =>
  mateHealth.derive(readsOfState(state), { orgId: ORG, projectId: PROJECT });

// witness: packages/client-runtime/src/data/families/mateHealth.ts | live: summary.healthState === "live" → live: summary.healthState !== "none"
it("PJ229: A Mate's health is of now while HQ relays it live, and the same sample HQ then only stored is no longer of now; breaks: a strain warning speaks for a Mate HQ no longer hears", () => {
  const live = apply(emptyAccount, [
    stream(linkKeys.hq(ORG), { kind: "demand", demanded: true }),
    stream(linkKeys.hq(ORG), { kind: "handshake" }),
    stream(linkKeys.hq(ORG), { kind: "baseline-committed" }),
    stream(RELAYED, { kind: "demand", demanded: true }),
    stream(RELAYED, { kind: "attempt" }),
    stream(RELAYED, { kind: "handshake" }),
    relayed(1, "live"),
  ]);
  expect(read(live)).toEqual({ health, live: true });
  expect(read(apply(live, [relayed(2, "stored")]))).toEqual({ health, live: false });
});
