import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import type { ActivityProcess } from "../../zerops/activity/dto.ts";
import { seedHqNavigation } from "../__fixtures__/hqNavigation.ts";
import { makeAccountStore, readsOfState } from "../store.ts";
import {
  restartsBefore,
  serviceRestartsOf,
  serviceRestartsRead,
  serviceRestartsShown,
} from "./serviceRestarts.ts";

const me = { kind: "known", value: { id: "me" } } as const;
const unknown = { kind: "unknown" } as const;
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
  expect(serviceRestartsRead([old], before, unknown, [app], false).running).toBe(true);
  expect(
    serviceRestartsRead(
      [old, restart("n1", "s-app", "RUNNING", "2026-12-21T10:05:00Z")],
      before,
      unknown,
      [app, api],
      false,
    ).running,
  ).toBe(true);
  // app restarted, api's failed: api is left, with Zerops' words.
  expect(
    serviceRestartsRead(
      [
        old,
        restart("n1", "s-app", "FINISHED", "2026-12-21T10:05:00Z"),
        restart("n2", "s-api", "FAILED", "2026-12-21T10:06:00Z", "init command failed"),
      ],
      before,
      unknown,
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
  expect(serviceRestartsRead(onlyApp, before, unknown, [app, api], false).running).toBe(true);
  expect(serviceRestartsRead(onlyApp, before, unknown, [app, api], true)).toEqual({
    restarted: [app],
    failed: { hostname: "api", reason: "The restarts ended before it was restarted", left: [api] },
    running: false,
  });
});

// witness: packages/client-runtime/src/data/projections/serviceRestarts.ts | restart === undefined ? !over : → restart === undefined ? true :
it("PJ-SRNONE: HQ's restarts over with no restart Zerops lists read as not restarted, never as done", () => {
  expect(serviceRestartsRead([], new Set(), unknown, [app], true)).toEqual({
    restarted: [],
    failed: { hostname: "app", reason: "The restarts ended before it was restarted", left: [app] },
    running: false,
  });
});

// witness: packages/client-runtime/src/data/projections/serviceRestarts.ts | if (history !== "read" && history !== "failed") return null; → if (history === "failed") return null;
it("PJ-SRBEFORE: A save pressed before the project's history is read waits for it; breaks: an earlier change's finished restart is told as this one's", () => {
  const processes = [
    restart("old", "s-app", "FINISHED", "2026-12-21T10:00:00Z"),
    restart("runs", "s-app", "RUNNING", "2026-12-21T10:05:00Z"),
  ];
  expect(restartsBefore({ history: "reading", processes: undefined }, true)).toBeNull();
  expect(restartsBefore({ history: "unread", processes }, false)).toBeNull();
  expect(restartsBefore({ history: "read", processes }, true)).toEqual(new Set(["old", "runs"]));
  // Read after the start, one still running may be this change's own.
  expect(restartsBefore({ history: "read", processes }, false)).toEqual(new Set(["old"]));
});

// witness: packages/client-runtime/src/data/projections/serviceRestarts.ts | (process.startedBy ?? presser.value.id) === presser.value.id) → true)
it("PJ-SRCOLLEAGUE: Another person's restart of a service is not HQ's restart for this person's save; breaks: the vault says a service restarted with the new value, or failed to, by a colleague's own restart", () => {
  const theirs = {
    ...restart("n1", "s-app", "FAILED", "2026-12-21T10:05:00Z"),
    startedBy: "colleague",
  };
  const own = { ...restart("n2", "s-app", "FINISHED", "2026-12-21T10:04:00Z"), startedBy: "me" };
  expect(serviceRestartsRead([theirs], new Set(), me, [app], false).running).toBe(true);
  expect(serviceRestartsRead([theirs, own], new Set(), me, [app], false)).toEqual({
    restarted: [app],
    failed: null,
    running: false,
  });
});

// witness: packages/client-runtime/src/data/projections/serviceRestarts.ts | failed: running || first === undefined ? null → failed: first === undefined ? null
it("PJ-SRSIDEBYSIDE: A restart that failed is told once every other ended, and one that restarted meanwhile is not among those left; breaks: the vault offers to restart again a service that already restarted", () => {
  const failed = restart("n1", "s-app", "FAILED", "2026-12-21T10:05:00Z");
  const other = (status: ActivityProcess["status"]) =>
    serviceRestartsRead(
      [failed, restart("n2", "s-api", status, "2026-12-21T10:05:00Z")],
      new Set(),
      unknown,
      [app, api],
      false,
    );
  expect(other("RUNNING")).toEqual({ restarted: [], failed: null, running: true });
  expect(other("FINISHED")).toMatchObject({
    restarted: [api],
    failed: { hostname: "app", left: [app] },
    running: false,
  });
});

// witness: packages/client-runtime/src/data/projections/serviceRestarts.ts | operation?.kind === SERVICE_RESTARTS && operation.failure === undefined → operation?.kind === SERVICE_RESTARTS
it("PJ-SRFAILEDENDS: Restarts HQ ended failed run no more though their project still shows them; breaks: the vault and Production say services restart until somebody starts the project's next operation", () => {
  const shown = (failure?: object) => {
    const store = makeAccountStore(AtomRegistry.make());
    seedHqNavigation(store, "org", {
      structure: {
        apps: [],
        ungrouped: [
          {
            projectId: "p",
            name: "Project",
            mate: { face: "" },
            operation: {
              id: "op",
              kind: "service_restarts",
              step: "watch-restart",
              ...(failure === undefined ? {} : { failure }),
            },
          },
        ],
      },
    } as unknown as Parameters<typeof seedHqNavigation>[2]);
    const read = readsOfState(store.state());
    const key = { orgId: "org", projectId: "p" };
    return [
      serviceRestartsShown.derive(read, { ...key, id: "op" }),
      serviceRestartsOf.derive(read, key)?.id,
    ];
  };
  expect(shown()).toEqual(["shown", "op"]);
  expect(shown({ code: "restart_failed" })).toEqual(["gone", undefined]);
});
