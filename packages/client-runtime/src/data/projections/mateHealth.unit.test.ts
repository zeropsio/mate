import { expect, it } from "vite-plus/test";

import { EnvironmentId, type MateHealth } from "@t3tools/contracts";

import { hqMateDetailScope } from "../families/hqMateDetail.ts";
import { mateSummaryHealthOf } from "../families/hqNavigation.ts";
import { emptyAccount, linkKeys, type AccountState, type StreamKey } from "../model.ts";
import { reduceAccount, type AccountInput, type Row } from "../reducer.ts";
import { readsOfState } from "../store.ts";
import type { StreamEvent } from "../streamMachine.ts";
import { mateStageOf } from "./mate/index.ts";
import { mateHealth } from "./mateHealth.ts";

const ORG = "org";
const PROJECT = "ada";
const RELAYED = hqMateDetailScope(ORG, PROJECT);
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
/** HQ's summary of the Mate on one delivery of its `mate-detail`, its health read as the family reads it. */
const relayed = (revision: number, healthState: "live" | "stored"): AccountInput => ({
  kind: "delivery",
  via: "hq-stream",
  scopes: [{ scope: RELAYED, generation: 1 }],
  reset: revision === 1,
  rows: [
    {
      family: "hqMateDetail",
      id: PROJECT,
      revision: { kind: "hq", incarnation: "scope", revision },
      value: {
        parts: { everSignedIn: {} },
        inventory: { work: null },
        stage: null,
        health: mateSummaryHealthOf({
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
        }),
      },
    } as Row,
  ],
  removals: [],
});
const apply = (state: AccountState, inputs: ReadonlyArray<AccountInput>) =>
  inputs.reduce((next, input) => reduceAccount(next, input).state, state);
const read = (state: AccountState) =>
  mateHealth.derive(readsOfState(state), { orgId: ORG, projectId: PROJECT });

// witness: packages/client-runtime/src/data/families/hqNavigation.ts |     : { health, live: summary.healthState === "live" }; → : { health, live: summary.healthState !== "none" };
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

// witness: packages/client-runtime/src/data/projections/mateHealth.ts | return detail.kind === "known" && detail.value.health !== null → return false
it("PJ-HEALTHDETAIL: A Mate's health is read from its mate-detail, where wire 9 carries it, navigation saying only whether HQ hears it; breaks: a full disk goes unsaid on the Mate's own route once navigation leaves health out", () => {
  const DETAIL = hqMateDetailScope(ORG, PROJECT);
  const state = apply(emptyAccount, [
    stream(linkKeys.hq(ORG), { kind: "demand", demanded: true }),
    stream(linkKeys.hq(ORG), { kind: "handshake" }),
    stream(linkKeys.hq(ORG), { kind: "baseline-committed" }),
    stream(DETAIL, { kind: "demand", demanded: true }),
    stream(DETAIL, { kind: "attempt" }),
    stream(DETAIL, { kind: "handshake" }),
    {
      kind: "delivery",
      via: "hq-stream",
      scopes: [{ scope: DETAIL, generation: 1 }],
      reset: true,
      rows: [
        {
          family: "hqMateDetail",
          id: PROJECT,
          revision: { kind: "hq", incarnation: "scope", revision: 1 },
          value: {
            parts: { everSignedIn: {} },
            inventory: { work: null },
            health: { health, live: true },
            stage: null,
          },
        } as Row,
      ],
      removals: [],
    },
  ]);
  expect(read(state)).toEqual({ health, live: true });
});

// witness: packages/client-runtime/src/data/projections/mate/index.ts | if (detail.kind !== "known" || detail.value.stage === null) return undefined; → if (true) return undefined;
it("PJ-STAGEDETAIL: A Mate's stage, what its main's previews are held at, is read whole from its mate-detail, where wire 10 carries it; breaks: a held stage's preview reads as following main once navigation leaves its repositories out", () => {
  const DETAIL = hqMateDetailScope(ORG, PROJECT);
  const stage = {
    follows: false,
    may: ["follow"],
    repos: [{ repo: "app", target: "abc123", behind: true }],
  };
  const state = apply(emptyAccount, [
    stream(linkKeys.hq(ORG), { kind: "demand", demanded: true }),
    stream(linkKeys.hq(ORG), { kind: "handshake" }),
    stream(linkKeys.hq(ORG), { kind: "baseline-committed" }),
    stream(DETAIL, { kind: "demand", demanded: true }),
    stream(DETAIL, { kind: "attempt" }),
    stream(DETAIL, { kind: "handshake" }),
    {
      kind: "delivery",
      via: "hq-stream",
      scopes: [{ scope: DETAIL, generation: 1 }],
      reset: true,
      rows: [
        {
          family: "hqMateDetail",
          id: PROJECT,
          revision: { kind: "hq", incarnation: "scope", revision: 1 },
          value: { parts: { everSignedIn: {} }, inventory: { work: null }, health: null, stage },
        } as Row,
      ],
      removals: [],
    },
  ]);
  expect(mateStageOf.derive(readsOfState(state), { projectId: PROJECT })).toEqual({
    follows: false,
    repos: stage.repos,
  });
});
