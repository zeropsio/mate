import { expect, it } from "vite-plus/test";

import { EnvironmentId, ThreadId, type MateAttention } from "@t3tools/contracts";

import { hqMatesScope } from "../families/hqMate.ts";
import { placementsScope } from "../families/hqNavigation.ts";
import { mateAttentionFamily } from "../families/mateAttention.ts";
import { scopeOf } from "../families/spec.ts";
import {
  emptyAccount,
  linkKeys,
  type AccountState,
  type ScopeKey,
  type StreamKey,
} from "../model.ts";
import { reduceAccount, type AccountInput, type Row } from "../reducer.ts";
import { readsOfState } from "../store.ts";
import type { StreamEvent } from "../streamMachine.ts";
import { mateAttention, navigationLive } from "./mateAttention.ts";

const ORG = "org";
const PROJECT = "ada";
const MATE = hqMatesScope(ORG);
const RELAYED = scopeOf(mateAttentionFamily, ORG);
const environmentId = EnvironmentId.make("env");
const main = ThreadId.make("main");
const attention: MateAttention = {
  source: { environmentId, epoch: 1, incarnation: "run", revision: 4 },
  mainThreadId: main,
  lastThreadId: main,
  working: 0,
  waiting: 0,
  results: [],
  questions: [],
  truncated: false,
};
/** HQ's summary of the Mate on one delivery of the navigation, as both families hold it. */
const relayed = (revision: number, attentionState: "live" | "stored"): ReadonlyArray<Row> => {
  const hq = { kind: "hq", incarnation: "scope", revision } as const;
  return [
    {
      family: "hqMate",
      id: PROJECT,
      revision: hq,
      value: {
        overview: {},
        presence: {
          online: attentionState === "live",
          since: "2026-12-08T00:00:00.000Z",
          overview: attentionState === "live" ? "live" : "stored",
        },
        attention,
        attentionState,
        unread: [],
      },
    } as Row,
    { family: "mateAttention", id: PROJECT, revision: hq, value: attention } as Row,
  ];
};
const stream = (key: StreamKey, event: StreamEvent): AccountInput => ({
  kind: "stream",
  key,
  now: 0,
  event,
});
const opened = (key: ScopeKey): ReadonlyArray<AccountInput> => [
  stream(key, { kind: "demand", demanded: true }),
  stream(key, { kind: "attempt" }),
  stream(key, { kind: "handshake" }),
];
const deliver = (rows: ReadonlyArray<Row>, reset: boolean): AccountInput => ({
  kind: "delivery",
  via: "hq-stream",
  scopes: [
    { scope: MATE, generation: 1 },
    { scope: RELAYED, generation: 1 },
  ],
  reset,
  rows,
  removals: [],
});
const hqOpen: ReadonlyArray<AccountInput> = [
  stream(linkKeys.hq(ORG), { kind: "demand", demanded: true }),
  stream(linkKeys.hq(ORG), { kind: "handshake" }),
  stream(linkKeys.hq(ORG), { kind: "baseline-committed" }),
  ...opened(MATE),
  ...opened(RELAYED),
];
const apply = (state: AccountState, inputs: ReadonlyArray<AccountInput>) =>
  inputs.reduce((next, input) => reduceAccount(next, input).state, state);
const read = (state: AccountState) =>
  mateAttention.derive(readsOfState(state), { orgId: ORG, projectId: PROJECT });

// witness: packages/client-runtime/src/data/projections/mateAttention.ts | relayed.value.attentionState === "live" && → relayed.value.attentionState !== "none" &&
it("PJ228: A Mate's attention is of now while HQ relays it live, and the same value HQ then only stored is shown but no longer of now; breaks: the menu shows a Mate HQ lost as working or waiting now", () => {
  const live = apply(emptyAccount, [...hqOpen, deliver(relayed(1, "live"), true)]);
  expect(read(live)).toEqual({ attention, live: true, unseen: null });
  const stored = apply(live, [deliver(relayed(2, "stored"), false)]);
  expect(read(stored)).toEqual({ attention, live: false, unseen: null });
});

// witness: packages/client-runtime/src/data/projections/mateAttention.ts | read.phase(placementsScope(orgId)) === "live" → read.phase(placementsScope(orgId)) !== "idle"
it("PJ-NAVIGATIONLIVE: HQ's navigation is of now once HQ said it whole, no longer from the moment its link is away, and again only when it was said whole on the next one; breaks: what a person saw is told on a link that is not there, and never again", () => {
  const PLACED = placementsScope(ORG);
  const live = (state: AccountState) => navigationLive.derive(readsOfState(state), ORG);
  const said = stream(PLACED, { kind: "baseline-committed" });
  const open = apply(emptyAccount, [...hqOpen, ...opened(PLACED)]);
  expect(live(open)).toBe(false);
  const first = apply(open, [said]);
  expect(live(first)).toBe(true);
  const away = apply(first, [stream(PLACED, { kind: "parent-lost" })]);
  expect(live(away)).toBe(false);
  const back = apply(away, opened(PLACED));
  expect(live(back)).toBe(false);
  expect(live(apply(back, [said]))).toBe(true);
});
