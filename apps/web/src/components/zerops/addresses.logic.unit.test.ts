import { expect, it } from "vite-plus/test";

import { zeropsSwitch } from "./addresses/addresses.logic";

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
