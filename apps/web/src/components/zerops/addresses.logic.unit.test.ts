import { expect, it } from "vite-plus/test";

import fixtures from "~/design/addresses.fixtures";
import { domainProblem, keepsWorking, zeropsSwitch } from "./addresses/addresses.logic";

// witness: apps/web/src/components/zerops/addresses/addresses.logic.ts | for (const address of place.open) → for (const address of place.addresses)
it("MN-KEEPS: Turning off a Zerops address promises only open domains of that service and other open Zerops addresses.", () => {
  const { place } = fixtures.default;
  const app = place.zerops[0]!.serviceId;
  const api = place.zerops[1]!.serviceId;
  const addresses = place.addresses.map((address) =>
    address.serviceId === app ? { ...address, answers: "stopped" as const, open: false } : address,
  );
  const stopped = { ...place, addresses, open: addresses.filter((address) => address.open) };
  expect(keepsWorking(stopped, app)).toEqual(["api"]);
  expect(keepsWorking(stopped, api)).toEqual([]);
  expect(keepsWorking(place, app)).toEqual(["shop.example", "www.shop.example", "api"]);
});

// witness: apps/web/src/components/zerops/addresses/addresses.logic.ts | !address.closing && services.has(address.serviceId) → services.has(address.serviceId)
it("MN-CLOSING: The confirmation leaves out addresses that another press is already closing.", () => {
  const { place } = fixtures["domain-removing"];
  const app = place.zerops[0]!;
  const api = place.zerops[1]!;
  expect(keepsWorking(place, app.serviceId)).toEqual(["api"]);
  const closing = { ...place, zerops: [app, { ...api, closing: true as const }] };
  expect(keepsWorking(closing, app.serviceId)).toEqual([]);
});

// witness: apps/web/src/components/zerops/addresses/addresses.logic.ts | hosts: checked ? address.hosts : [] → hosts: address.hosts
it("MN511: Every Zerops web service has one Addresses switch and shows each of its published hosts only while the switch is on; breaks: turning off a service leaves links for its ports open on its Addresses page", () => {
  const web = {
    on: true,
    hosts: [
      { port: 3000, host: "web-3000.zerops.app", url: "https://web-3000.zerops.app" },
      { port: 8080, host: "web-8080.zerops.app", url: "https://web-8080.zerops.app" },
    ],
  };
  const api = { on: false, hosts: [] };
  expect(zeropsSwitch(web, undefined, false)).toEqual({
    checked: true,
    hosts: web.hosts,
    turning: undefined,
  });
  expect(zeropsSwitch(web, undefined, true)).toEqual({
    checked: false,
    hosts: [],
    turning: undefined,
  });
  expect(zeropsSwitch(web, "disable-subdomain-access", false)).toEqual({
    checked: false,
    hosts: [],
    turning: "off",
  });
  expect(zeropsSwitch(api, "enable-subdomain-access", false)).toEqual({
    checked: true,
    hosts: [],
    turning: "on",
  });
});

// witness: apps/web/src/components/zerops/addresses/addresses.logic.ts |   const plain = name.startsWith("*.") ? name.slice(2) : name; →   const plain = name.replace(/^(?:\*\.)+/u, "");
it("MN-WILDCARD: A domain is a plain name or one wildcard over one, as the platform takes it; breaks: the domain field sends *.*.shop.com, which zcp and the platform refuse", () => {
  expect(
    ["*.shop.com", "*.*.shop.com", "*.*.*.co.uk"].map((name) =>
      domainProblem(name, [], "Production"),
    ),
  ).toEqual([
    null,
    "Enter a full domain name, like shop.com.",
    "Enter a full domain name, like shop.com.",
  ]);
});
