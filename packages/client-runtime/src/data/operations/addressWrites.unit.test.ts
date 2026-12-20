import { expect, it } from "vite-plus/test";

import { liveZerops, ORG, zeropsVersion } from "../__fixtures__/account.ts";
import { accountOf, progressOf } from "../__fixtures__/operations.ts";
import { routingsScope, type PublicRoutingValue } from "../families/publicRouting.ts";
import type { ScopeKey } from "../model.ts";
import type { AccountInput } from "../reducer.ts";
import { placeWritesOf } from "../projections/place/placeWrites.ts";
import { readsOfState, type AccountStore } from "../store.ts";
import { holdStandingDemands } from "./standing.ts";

const KEY = { orgId: ORG, projectId: "p1" };
const ADD = {
  kind: "add-domain",
  ...KEY,
  domains: ["shop.com"],
  serviceId: "s1",
  port: 3000,
} as const;
const REMOVE = {
  kind: "remove-domain",
  ...KEY,
  routingId: "rt1",
  domainName: "shop.com",
  keep: [],
  sslEnabled: true,
  locations: [{ path: "/", port: 3000, serviceStackId: "s1" }],
} as const;

const routing = (lastDnsCheckAt?: string): PublicRoutingValue => ({
  projectId: "p1",
  isEditable: true,
  sslEnabled: true,
  domains: [
    {
      domainName: "shop.com",
      dnsCheckStatus: "PENDING",
      sslStatus: "WAITING_FOR_DNS",
      ...(lastDnsCheckAt === undefined ? {} : { lastDnsCheckAt }),
    },
  ],
  locations: [{ path: "/", port: 3000, serviceStackId: "s1" }],
});

const SCOPE: ScopeKey = routingsScope(ORG);
const stream = (event: unknown) => ({ kind: "stream", key: SCOPE, now: 0, event }) as AccountInput;

/** The organization's routings listed, none yet, and live. */
const listedEmpty: ReadonlyArray<AccountInput> = [
  stream({ kind: "demand", demanded: true }),
  stream({ kind: "attempt" }),
  stream({ kind: "handshake" }),
  { kind: "baseline-begin", scope: SCOPE, generation: 1 } as AccountInput,
  {
    kind: "baseline-commit",
    scope: SCOPE,
    generation: 1,
    via: "zerops-realtime",
    members: [],
    rows: [],
  } as AccountInput,
  stream({ kind: "baseline-committed" }),
];

/** Zerops's routings stream pushing a routing, or its removal. */
const pushed = (
  change: { readonly put: PublicRoutingValue } | { readonly removed: true },
  at: number,
): AccountInput =>
  ({
    kind: "delivery",
    via: "zerops-realtime",
    scopes: [{ scope: SCOPE, generation: 1 }],
    reset: false,
    rows:
      "put" in change
        ? [{ family: "publicRouting", id: "rt1", value: change.put, revision: zeropsVersion(at) }]
        : [],
    removals: "put" in change ? [] : [{ family: "publicRouting", id: "rt1" }],
  }) as AccountInput;

const accepted = (store: AccountStore, requestId: string) =>
  store.dispatch({
    kind: "operation-receipt",
    receipt: {
      requestId,
      operationId: requestId,
      executor: "zerops",
      affected: [],
      handles: [],
      acceptance: { kind: "accepted" },
      outcome: { kind: "pending" },
    },
  } as AccountInput);

const view = (store: AccountStore) => placeWritesOf(readsOfState(store.state()), KEY);

// witness: packages/client-runtime/src/data/operations/standing.ts | receipt.outcome.kind === "pending" && → receipt.outcome.kind === "never" &&
it("OP-DOMAINEND: A domain's add the listing showed stays done once its routing is removed, and the removal is done once the listing lacks the routing and said removed until let go of; breaks: removing a domain brings its add back as Adding, or Removing flips back to the row", () => {
  const store = accountOf([
    ...liveZerops({
      running: [],
      projects: [
        { id: "p1", publicZone: "fte8c51d7.prg1-zerops.zone", zeropsSubdomainHost: "7f49" },
      ],
      services: [
        {
          id: "s1",
          projectId: "p1",
          name: "web",
          subdomainAccess: false,
          ports: [{ port: 3000, scheme: "http" }],
        },
      ],
    }),
    ...listedEmpty,
  ]);
  const stop = holdStandingDemands({ store, demandDetail: () => () => {}, revalidate: () => {} });

  store.dispatch({ kind: "operation-recorded", requestId: "add-1", intent: ADD, sentAt: 1 });
  accepted(store, "add-1");
  expect(view(store).busy).toEqual({ "add-domain": "add-domain" });
  store.dispatch(pushed({ put: routing() }, 2));
  expect(progressOf(store, "add-1")).toMatchObject({ stage: "done", outcome: "succeeded" });
  expect(store.state().operations.get("add-1")?.receipt?.outcome.kind).toBe("succeeded");

  store.dispatch({ kind: "operation-recorded", requestId: "rm-1", intent: REMOVE, sentAt: 2 });
  accepted(store, "rm-1");
  expect(view(store).busy).toEqual({ "remove:shop.com": "remove-domain" });
  expect(view(store).place.domains.map(({ face }) => face)).toEqual(["removing"]);

  store.dispatch(pushed({ removed: true }, 3));
  expect(progressOf(store, "add-1")).toMatchObject({ stage: "done", outcome: "succeeded" });
  expect(view(store).busy).toEqual({});
  expect(view(store).place.domains).toEqual([]);
  expect(view(store).removed).toMatchObject([
    { control: "remove:shop.com", domainName: "shop.com" },
  ]);
  stop();
});
