import { accountReadsAtom, makeAccountStore } from "@t3tools/client-runtime/data";
import {
  fixtureOrganization,
  liveProjects,
  liveServices,
  membershipInputs,
  ORG,
} from "@t3tools/client-runtime/data/fixtures";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";
import { allCandidateListingAtom, candidateHoldingAtom } from "~/zerops/useZeropsCandidates";

// witness: apps/web/src/zerops/useZeropsCandidates.ts | return connection === undefined ? candidate : { ...candidate, connection }; → return { ...candidate, ...(connection === undefined ? {} : { connection }), ...get(candidateHoldingAtom(candidate.project.id)) };
it("CDS-HOLDING: One project's services answer changes what that project holds and leaves the listing and every other project's holding as they were; breaks: each of an overview's answers redraws every row and the menu.", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  for (const input of membershipInputs("OWNER")) store.dispatch(input);
  for (const input of liveProjects(ORG, [
    { id: "p1", name: "Shop" },
    { id: "p2", name: "Blog" },
  ]))
    store.dispatch(input);
  registry.set(accountReadsAtom, {
    data: store.data,
    organization: fixtureOrganization(ORG),
    demandDetail: () => () => {},
    renewHeld: () => {},
  });
  const watched = [
    registry.subscribe(allCandidateListingAtom, () => {}),
    registry.subscribe(candidateHoldingAtom("p1"), () => {}),
    registry.subscribe(candidateHoldingAtom("p2"), () => {}),
  ];
  for (const input of liveServices(ORG, [{ id: "s1", projectId: "p1", name: "web" }]))
    store.dispatch(input);
  const listing = registry.get(allCandidateListingAtom);
  const shop = registry.get(candidateHoldingAtom("p1"));
  expect(registry.get(candidateHoldingAtom("p2")).services).toBeUndefined();

  for (const input of liveServices(ORG, [{ id: "s2", projectId: "p2", name: "api" }]))
    store.dispatch(input);

  expect(registry.get(candidateHoldingAtom("p2")).services?.hostnames).toEqual(["api"]);
  expect(registry.get(candidateHoldingAtom("p1"))).toBe(shop);
  expect(registry.get(allCandidateListingAtom)).toBe(listing);
  for (const stop of watched) stop();
  registry.dispose();
});
