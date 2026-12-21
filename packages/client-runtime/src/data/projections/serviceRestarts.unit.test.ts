import { expect, it } from "vite-plus/test";

import type { ActivityProcess } from "../../zerops/activity/dto.ts";
import { serviceRestartsRead } from "./serviceRestarts.ts";

const app = { serviceId: "s-app", hostname: "app" };
const api = { serviceId: "s-api", hostname: "api" };
const restart = (
  id: string,
  serviceId: string,
  status: ActivityProcess["status"],
  created: string,
  failReason?: string,
): ActivityProcess =>
  ({
    id,
    projectId: "p",
    serviceStackIds: [serviceId],
    status,
    actionName: "stack.restart",
    created,
    ...(failReason === undefined ? {} : { failReason }),
  }) as ActivityProcess;

// witness: packages/client-runtime/src/data/projections/serviceRestarts.ts | !before.has(process.id) && → true &&
it("PJ-SRREAD: each service's restart Zerops lists after the start says how HQ's restarts ended", () => {
  const before = new Set(["old"]);
  const old = restart("old", "s-app", "FINISHED", "2026-12-21T10:00:00Z");
  // The restart listed at the start is not this change's: app's restart is still to come.
  expect(serviceRestartsRead([old], before, [app], false).running).toBe(true);
  expect(
    serviceRestartsRead(
      [old, restart("n1", "s-app", "RUNNING", "2026-12-21T10:05:00Z")],
      before,
      [app, api],
      false,
    ).running,
  ).toBe(true);
  // app restarted, api's failed: it and every one after it are left, with Zerops' words.
  expect(
    serviceRestartsRead(
      [
        old,
        restart("n1", "s-app", "FINISHED", "2026-12-21T10:05:00Z"),
        restart("n2", "s-api", "FAILED", "2026-12-21T10:06:00Z", "init command failed"),
      ],
      before,
      [app, api],
      false,
    ),
  ).toEqual({
    restarted: [app],
    failed: { hostname: "api", reason: "init command failed", left: [api] },
    running: false,
  });
  // None listed for api: waiting while HQ runs, not restarted once HQ's restarts are over.
  const onlyApp = [old, restart("n1", "s-app", "FINISHED", "2026-12-21T10:05:00Z")];
  expect(serviceRestartsRead(onlyApp, before, [app, api], false).running).toBe(true);
  expect(serviceRestartsRead(onlyApp, before, [app, api], true)).toEqual({
    restarted: [app],
    failed: { hostname: "api", reason: "HQ ended its restarts before restarting it", left: [api] },
    running: false,
  });
});

// witness: packages/client-runtime/src/data/projections/serviceRestarts.ts | if (restart === undefined && !over) { → if (restart === undefined) {
it("PJ-SRNONE: HQ's restarts over with no restart Zerops lists read as not restarted, never as done", () => {
  expect(serviceRestartsRead([], new Set(), [app], true)).toEqual({
    restarted: [],
    failed: { hostname: "app", reason: "HQ ended its restarts before restarting it", left: [app] },
    running: false,
  });
});
