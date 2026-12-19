import { expect, it } from "vite-plus/test";

import { servicesNotRunning } from "./projectServices.ts";

// witness: packages/client-runtime/src/zerops/projectServices.ts | isSystem !== true && → true &&
it("ZV-SERVICESDOWN: A Mate's project marks the services Zerops says failed or stopped, by name, never a system one, an undeployed one or an unread listing; breaks: the Mate's chip warns of a stopped system service, or of a project nobody read", () => {
  expect(
    servicesNotRunning([
      { name: "zcp", status: "ACTIVE" },
      { name: "pool", status: "STOPPED" },
      { name: "appdev", status: "FAILED" },
      { name: "appstage", status: "READY_TO_DEPLOY" },
      { name: "core", status: "STOPPED", isSystem: true },
    ]),
  ).toEqual(["pool", "appdev"]);
  expect(servicesNotRunning([{ name: "zcp", status: "ACTIVE" }])).toEqual([]);
  expect(servicesNotRunning(undefined)).toBeUndefined();
});
