import { expect, it } from "vite-plus/test";

import { servicesNotRunning } from "./projectServices.ts";

// witness: packages/client-runtime/src/zerops/projectServices.ts | isSystem !== true && → true &&
it("ZV-SERVICESDOWN: A Mate's project marks the services Zerops says failed or stopped, by name, never a system one, an undeployed one or an unread listing; breaks: the Mate's chip warns of a stopped system service, or of a project nobody read", () => {
  expect(
    servicesNotRunning([
      { name: "zcp", status: "ACTIVE" },
      { name: "api", status: "STOPPED", base: "nodejs@22" },
      { name: "appdev", status: "FAILED" },
      { name: "appstage", status: "READY_TO_DEPLOY" },
      { name: "core", status: "STOPPED", isSystem: true },
    ]),
  ).toEqual(["api", "appdev"]);
  expect(servicesNotRunning([{ name: "zcp", status: "ACTIVE" }])).toEqual([]);
  expect(servicesNotRunning(undefined)).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/projectServices.ts | !poolAsleep(status, isPoolServiceType(base ?? "")) → true
it("ZV-POOLASLEEPUP: A Mate's project never marks a dev pool asleep as down, as its run's report words it asleep; a pool that failed is still down; breaks: the Mate's chip warns every hour a webpool goes to sleep", () => {
  expect(
    servicesNotRunning([
      { name: "webpool", status: "STOPPED", base: "swarm@1" },
      { name: "vmpool", status: "SERVICE_STOPPED", base: "ubuntu/swarm-vm@1" },
      { name: "brokenpool", status: "FAILED", base: "swarm@1" },
      { name: "api", status: "STOPPED", base: "nodejs@22" },
    ]),
  ).toEqual(["brokenpool", "api"]);
});
