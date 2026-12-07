import { expect, it } from "vite-plus/test";

import { EnvironmentId, ThreadId, type MateAttention } from "@t3tools/contracts";

import { hqMateScope } from "../families/hqMate.ts";
import { hqMateAttentionScope } from "../families/mateAttention.ts";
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
import { mateAttention } from "./mateAttention.ts";

const ORG = "org";
const PROJECT = "ada";
const MATE = hqMateScope(ORG, PROJECT);
const RELAYED = hqMateAttentionScope(ORG, PROJECT);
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
/** HQ's record of the Mate at one revision of its attention scope, as both families hold it. */
const relayed = (revision: number, attentionState: "live" | "stored"): ReadonlyArray<Row> => {
  const hq = { kind: "hq", incarnation: "scope", revision } as const;
  return [
    {
      family: "hqMate",
      id: PROJECT,
      revision: hq,
      value: {
        presence: { online: attentionState === "live", since: "2026-12-08T00:00:00.000Z" },
        overview: null,
        attention,
        attentionState,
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

// witness: packages/client-runtime/src/data/families/mateAttention.ts | released: "kept", →
it("PJ89: A Mate's attention HQ relayed stays held after the menu lets its scope go; breaks: its menu row loses its last message until a reload", () => {
  const left = apply(emptyAccount, [
    ...hqOpen,
    deliver(relayed(1, "live"), true),
    { kind: "release", scopes: [RELAYED], now: 0 },
  ]);
  expect(read(left).attention).toEqual(attention);
});

// witness: packages/client-runtime/src/data/projections/mateAttention.ts | relayed.value.attentionState === "live" && → relayed.value.attentionState !== "none" &&
it("PJ228: A Mate's attention is of now while HQ relays it live, and the same value HQ then only stored is shown but no longer of now; breaks: the menu shows a Mate HQ lost as working or waiting now", () => {
  const live = apply(emptyAccount, [...hqOpen, deliver(relayed(1, "live"), true)]);
  expect(read(live)).toEqual({ attention, live: true, unseen: null });
  const stored = apply(live, [deliver(relayed(2, "stored"), false)]);
  expect(read(stored)).toEqual({ attention, live: false, unseen: null });
});
