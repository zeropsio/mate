import { expect, it } from "vite-plus/test";

import { accountOf } from "../__fixtures__/operations.ts";
import { readsOfState } from "../store.ts";
import { PROJECT_PORTS_LISTING } from "../families/publicPortRouting.ts";
import { addressesOfPlace } from "./place/applicationPlaces.ts";
import { placeWritesOf, writesOfPlace } from "./place/placeWrites.ts";

const KEY = { orgId: "org", projectId: "p1" };
const ADD = {
  kind: "add-domain",
  ...KEY,
  domains: ["shop.com", "www.shop.com"],
  serviceId: "s1",
  port: 3000,
} as const;

// witness: packages/client-runtime/src/data/projections/place/placeWrites.ts | if (record.dismissed === true) continue; → if (record.dismissed === undefined) continue;
it("PJ-INFLIGHT: An address write the store records holds its control and shows on the place at once; one that stopped says why until let go of, and a lost answer is not offered again; breaks: a page left and opened again forgets a write under way, or a dismissed failure comes back", () => {
  const store = accountOf([]);
  const view = () => placeWritesOf(readsOfState(store.state()), KEY);

  store.dispatch({ kind: "operation-recorded", requestId: "add-1", intent: ADD, sentAt: 1 });
  expect(view().busy).toEqual({ "add-domain": "add-domain" });
  expect(view().place.domains.map(({ domainName, face }) => [domainName, face])).toEqual([
    ["shop.com", "adding"],
    ["www.shop.com", "adding"],
  ]);

  const reason = "Zerops did not answer.";
  store.dispatch({ kind: "operation-unsent", requestId: "add-1", reason });
  expect(view().busy).toEqual({});
  expect(view().place.domains).toEqual([]);
  expect(view().stops).toMatchObject([
    { control: "add-domain", requestId: "add-1", end: { stage: "unsent", reason } },
  ]);

  store.dispatch({ kind: "operation-dismissed", requestId: "add-1" });
  expect(view().stops).toEqual([]);

  const ipv4 = { kind: "request-ipv4", ...KEY } as const;
  store.dispatch({ kind: "operation-recorded", requestId: "ip-1", intent: ipv4, sentAt: 2 });
  store.dispatch({ kind: "operation-uncertain", requestId: "ip-1" });
  store.dispatch({ kind: "operation-lookup-failed", requestId: "ip-1" });
  expect(view().unsure).toEqual(["request-ipv4"]);
  store.dispatch({ kind: "operation-dismissed", requestId: "ip-1" });
  expect(view().unsure).toEqual(["request-ipv4"]);

  // Another project's writes are not this place's.
  store.dispatch({
    kind: "operation-recorded",
    requestId: "add-other",
    intent: { ...ADD, projectId: "p2" },
    sentAt: 3,
  });
  store.dispatch({ kind: "operation-recorded", requestId: "add-2", intent: ADD, sentAt: 4 });
  expect(view().busy).toEqual({ "add-domain": "add-domain" });
  expect(view().stops).toEqual([]);
});

// witness: packages/client-runtime/src/data/projections/place/placeWrites.ts | { family: "publicPortRouting", listing: PROJECT_PORTS_LISTING, ownerId: key.projectId }, → // no ports
it("PJ-WRITESHOLD: The Addresses page's answer holds what its place is read from and the project's open ports, which no other page asks for; breaks: the page opened by its link alone, nothing else drawn beside it, reads forever", () => {
  const reads = readsOfState(accountOf([]).state());
  const held = addressesOfPlace.demand?.(reads, KEY) ?? [];
  expect(held.length).toBeGreaterThan(0);
  expect(writesOfPlace.demand?.(reads, KEY)).toEqual([
    ...held,
    { family: "publicPortRouting", listing: PROJECT_PORTS_LISTING, ownerId: KEY.projectId },
  ]);
});
