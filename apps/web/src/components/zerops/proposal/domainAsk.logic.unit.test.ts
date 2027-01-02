import type { PlaceAddresses } from "@t3tools/client-runtime/data/projections/place";
import type { ZeropsProposal } from "@t3tools/client-runtime/zerops/model";
import { expect, it } from "vite-plus/test";

import { domainAlreadyThere } from "./proposal.logic";

const ASK = {
  id: "p-1",
  kind: "domain.add",
  projectId: "p-production",
  serviceId: "s-web",
  params: { domains: ["shop.example", "www.shop.example"], port: 3000 },
} as unknown as Extract<ZeropsProposal, { kind: "domain.add" }>;

const place = (
  routingDomains: ReadonlyArray<string>,
  target: { readonly serviceId: string; readonly port: number; readonly path: string },
  state: PlaceAddresses["state"] = "ready",
) =>
  ({
    state,
    domains: routingDomains.map((domainName) => ({
      domainName,
      routingDomains,
      targets: [target],
    })),
  }) as unknown as PlaceAddresses;

// witness: apps/web/src/components/zerops/proposal/proposal.logic.ts | domains.every((name) => each.routingDomains.includes(name)) → domains.some((name) => each.routingDomains.includes(name))
it("RA-DOMAINTHERE: a domain card adds nothing only where one routing holds every named domain at its service's port; breaks: a person who asks for the DNS records again is told to add the domain, or a missing www. is never added", () => {
  const web = { serviceId: "s-web", port: 3000, path: "/" };
  const both = ["shop.example", "www.shop.example"];
  expect(domainAlreadyThere(place(both, web), ASK)).toBe(true);
  expect(domainAlreadyThere(place(["shop.example"], web), ASK)).toBe(false);
  expect(domainAlreadyThere(place(both, { ...web, port: 8080 }), ASK)).toBe(false);
  expect(domainAlreadyThere(place(both, { ...web, serviceId: "s-api" }), ASK)).toBe(false);
  expect(domainAlreadyThere(place(both, web, "reading"), ASK)).toBe(false);
});
