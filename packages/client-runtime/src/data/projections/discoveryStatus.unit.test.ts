import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import {
  liveScopes,
  liveZerops,
  ORG,
  serviceValue,
  zeropsVersion,
} from "../__fixtures__/account.ts";
import { seedHqNavigation } from "../__fixtures__/hqNavigation.ts";
import { serviceScope } from "../families/service.ts";
import { linkKeys } from "../model.ts";
import { makeAccountStore, readsOfState } from "../store.ts";
import { discoveryStatus } from "./discoveryStatus.ts";

// witness: packages/client-runtime/src/data/projections/discoveryStatus.ts | return services === undefined && unavailableReason === undefined; → return false;
it("PJ-DISCOVERED: The account knows every Mate once HQ's menu and its projects are read and each Mate whose link is down had its own computer read, HQ's list of computers never asked; breaks: finding Mates never ends, or ends with a computer still unread", () => {
  const store = makeAccountStore(AtomRegistry.make());
  const says = (online: boolean) =>
    seedHqNavigation(store, ORG, {
      structure: {
        apps: [],
        ungrouped: [{ projectId: "m", name: "m", mate: { face: "" } }],
      },
      served: { m: { serviceId: "zcp-m", origin: "https://mate.example.test", state: "online" } },
      mates: {
        m: { presence: { online, since: "2026-12-23T11:00:00Z", overview: "none" } },
      },
    });
  const status = () => discoveryStatus.derive(readsOfState(store.state()), ORG);
  says(true);
  expect(status()).toBe("incomplete");
  for (const input of liveZerops({ running: [], projects: [{ id: "m" }] })) store.dispatch(input);
  expect(status()).toBe("complete");
  says(false);
  expect(status()).toBe("incomplete");
  for (const input of liveScopes(linkKeys.zerops(ORG), [
    {
      scope: serviceScope(ORG, "zcp-m"),
      via: "zerops-realtime",
      members: ["zcp-m"],
      rows: [
        {
          family: "service",
          id: "zcp-m",
          value: serviceValue({ id: "zcp-m", projectId: "m", base: "zcp@1", status: "STOPPED" }),
          revision: zeropsVersion(1),
        },
      ],
    },
  ]))
    store.dispatch(input);
  expect(status()).toBe("complete");
});
