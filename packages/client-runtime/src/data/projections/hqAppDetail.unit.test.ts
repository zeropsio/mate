import { expect, it } from "vite-plus/test";

import { hqAppDetailScope } from "../families/hqAppDetail.ts";
import { emptyAccount, linkKeys, type AccountState, type ScopeKey } from "../model.ts";
import { reduceAccount, type AccountInput, type Row } from "../reducer.ts";
import { readsOfState } from "../store.ts";
import type { StreamEvent } from "../streamMachine.ts";
import { hqAppDetail } from "./hqAppDetail.ts";

const ORG = "org";
const SCOPE = hqAppDetailScope(ORG, "shop");
const SHA = "a".repeat(40);
const revision = { kind: "hq", incarnation: "i", revision: 1 } as const;
const repo = {
  role: "project" as const,
  name: "api",
  mainHead: SHA,
  updatedAt: "2026-10-06T00:00:00Z",
  main: { branch: "main", head: SHA, movedAt: null, movedBy: null },
};
const tier = {
  state: "present",
  importYaml: "services:\n  - hostname: api\n",
  mainHead: SHA,
} as const;
const stream = (
  key: ScopeKey | ReturnType<typeof linkKeys.hq>,
  event: StreamEvent,
): AccountInput => ({ kind: "stream", key, now: 0, event });
const apply = (state: AccountState, inputs: ReadonlyArray<AccountInput>) =>
  inputs.reduce((next, input) => reduceAccount(next, input).state, state);
const row = (key: string, value: Row["value"]): Row =>
  ({ family: "hqAppDetail", id: `shop/${key}`, revision, value }) as Row;
const deliver = (rows: ReadonlyArray<Row>, reset = false): AccountInput => ({
  kind: "delivery",
  via: "hq-stream",
  scopes: [{ scope: SCOPE, generation: 1 }],
  reset,
  rows,
  removals: [],
});

// witness: packages/client-runtime/src/data/projections/hqAppDetail.ts | value?.kind === "releases" → value !== undefined
it("PJ44: An application record read under another record's key is not known", () => {
  const read = apply(emptyAccount, [
    stream(linkKeys.hq(ORG), { kind: "demand", demanded: true }),
    stream(linkKeys.hq(ORG), { kind: "handshake" }),
    stream(linkKeys.hq(ORG), { kind: "baseline-committed" }),
    stream(SCOPE, { kind: "demand", demanded: true }),
    stream(SCOPE, { kind: "attempt" }),
    stream(SCOPE, { kind: "handshake" }),
    deliver(
      [
        row("repos", { kind: "repos", value: [repo] }),
        row("recipe:stage", { kind: "recipe", value: tier }),
      ],
      true,
    ),
    deliver([
      row("releases", { kind: "releases", value: [] }),
      row("changes", { kind: "changes", value: [], unread: 0 }),
      row("recipe:production", { kind: "recipe", value: { state: "absent" } }),
    ]),
    { kind: "hq-ready", scopes: [{ scope: SCOPE, generation: 1 }] },
    stream(SCOPE, { kind: "baseline-committed" }),
  ]);
  const crossed = apply(read, [
    deliver([
      {
        ...row("releases", { kind: "repos", value: [repo] }),
        revision: { ...revision, revision: 2 },
      },
    ]),
  ]);
  expect(hqAppDetail.derive(readsOfState(crossed), { orgId: ORG, appId: "shop" }).releases).toBe(
    undefined,
  );
});

// witness: packages/client-runtime/src/data/projections/hqAppDetail.ts | message: denied ? APP_DENIED_WORDS : message, → message,
it('PJ369: An application HQ refuses to the reader reads as denied in words, never HQ\'s reason code; breaks: a Board the reader may not open shows "no-access" in red and nothing else', () => {
  const read = apply(emptyAccount, [
    stream(linkKeys.hq(ORG), { kind: "demand", demanded: true }),
    stream(linkKeys.hq(ORG), { kind: "handshake" }),
    stream(linkKeys.hq(ORG), { kind: "baseline-committed" }),
    stream(SCOPE, { kind: "demand", demanded: true }),
    stream(SCOPE, { kind: "attempt" }),
    stream(SCOPE, {
      kind: "fault",
      fault: { outcome: "definitive-refusal", message: "no-access", code: "forbidden" },
      jitter: 0,
    }),
  ]);
  const failure = hqAppDetail.derive(readsOfState(read), { orgId: ORG, appId: "shop" }).failure;
  expect(failure?.kind).toBe("denied");
  expect(failure?.message).not.toBe("no-access");
});

// witness: packages/client-runtime/src/data/projections/hqAppDetail.ts | stream.phase === "refused" ? failureOf → stream.phase !== "idle" ? failureOf
it("PJ-APPREADRETRY: An application read HQ fails for a while and is tried again is reconnecting, never a failure; breaks: a Board opened while HQ is slow shows HQ's bare code in red over an empty page", () => {
  const read = apply(emptyAccount, [
    stream(linkKeys.hq(ORG), { kind: "demand", demanded: true }),
    stream(linkKeys.hq(ORG), { kind: "handshake" }),
    stream(linkKeys.hq(ORG), { kind: "baseline-committed" }),
    stream(SCOPE, { kind: "demand", demanded: true }),
    stream(SCOPE, { kind: "attempt" }),
    stream(SCOPE, {
      kind: "fault",
      fault: { outcome: "transient", message: "unavailable", code: "unavailable" },
      jitter: 0,
    }),
  ]);
  const detail = hqAppDetail.derive(readsOfState(read), { orgId: ORG, appId: "shop" });
  expect(detail.failure).toBe(null);
  expect(detail.reconnecting).toBe(true);
});

// witness: packages/client-runtime/src/data/projections/hqAppDetail.ts | else recipesUnread[tier] = value.state; → else recipes[tier] = { state: "absent" };
it("PJ-UNREAD-TIER: An unread tier is no missing tier: one HQ has not read, cannot read or finds too large is absent from the recipes as if nothing was said, with why beside them; breaks: for seconds after every merge the project loses its Stage tier and a main preview says a setup is missing", () => {
  const tiers = (said: ReadonlyArray<readonly [string, Row["value"]]>) =>
    hqAppDetail.derive(
      readsOfState(
        apply(emptyAccount, [
          stream(linkKeys.hq(ORG), { kind: "demand", demanded: true }),
          stream(linkKeys.hq(ORG), { kind: "handshake" }),
          stream(linkKeys.hq(ORG), { kind: "baseline-committed" }),
          stream(SCOPE, { kind: "demand", demanded: true }),
          stream(SCOPE, { kind: "attempt" }),
          stream(SCOPE, { kind: "handshake" }),
          deliver(
            said.map(([key, value]) => row(key, value)),
            true,
          ),
          { kind: "hq-ready", scopes: [{ scope: SCOPE, generation: 1 }] },
          stream(SCOPE, { kind: "baseline-committed" }),
        ]),
      ),
      { orgId: ORG, appId: "shop" },
    );
  const unread = tiers([
    ["recipe:mate", { kind: "recipe", value: { state: "pending" } }],
    ["recipe:stage", { kind: "recipe", value: { state: "unreadable" } }],
    ["recipe:production", { kind: "recipe", value: { state: "too_large" } }],
  ]);
  expect(unread.recipes).toEqual(tiers([]).recipes);
  expect(unread.recipesUnread).toEqual({
    mate: "pending",
    stage: "unreadable",
    production: "too_large",
  });
});
