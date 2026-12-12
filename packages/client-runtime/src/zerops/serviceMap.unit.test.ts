import { expect, it } from "vite-plus/test";

import { serviceStatusTone } from "./serviceMap.ts";
import type { ZeropsTopologyService } from "./topology.ts";

const service = (status: string, transient = false) =>
  ({
    hostname: "app",
    serviceId: "s1",
    type: "nodejs@22",
    status,
    group: "runtimes",
    transient,
  }) as ZeropsTopologyService;

// witness: packages/client-runtime/src/zerops/serviceMap.ts |     return "busy"; →     return "attention";
it("ZV-SERVICETONE: A service's dot says its state in the five meanings: a failed one red, a moving one blue, a running one green, a stopped one grey; breaks: a service coming up wears the amber that means it needs you", () => {
  expect([
    serviceStatusTone(service("SERVICE_ACTION_FAILED")),
    serviceStatusTone(service("ACTIVE", true)),
    serviceStatusTone(service("ACTIVE")),
    serviceStatusTone(service("STOPPED")),
  ]).toEqual(["failed", "busy", "ok", "off"]);
});
