import type { HqMateEntry } from "@t3tools/shared/hqStream";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { serviceNotBuiltWords } from "../../zerops/serviceNotBuilt.ts";
import type { ServiceStatus } from "../../zerops/platformStatus.ts";
import { liveZerops, ORG } from "../__fixtures__/account.ts";
import { seedHqNavigation } from "../__fixtures__/hqNavigation.ts";
import { makeAccountStore } from "../store.ts";
import { mateServicesNotBuilt } from "./mate/index.ts";

const failed = (name: string, code: string) => ({
  name,
  serviceId: `m-${name}`,
  processId: `p-${name}`,
  code,
});

const servicesOf = (listed: Readonly<Record<string, ServiceStatus>>, deployed: string[]) => [
  { id: "m-zcp", projectId: "m", name: "zcp", base: "zcp@1" },
  ...Object.entries(listed).map(([name, status]) => ({
    id: `m-${name}`,
    projectId: "m",
    name,
    status,
    activeAppVersion: deployed.includes(name) ? { id: `v-${name}`, status: "ACTIVE" } : null,
  })),
];

// witness: packages/client-runtime/src/zerops/serviceNotBuilt.ts | id === serviceId && activeAppVersion == null && serviceStatusIn(status, NEVER_RAN) → id === serviceId && serviceStatusIn(status, NEVER_RAN)
it("PJ-NOTBUILT: A Mate's mark names the services of its project HQ says did not build that Zerops still lists as never run, and nothing before that list is read, while HQ names none, or to a reader who may not open the Mate; breaks: the red mark stays at a Mate whose worker was built or deleted since, or shows before anything is known", () => {
  const names = (
    said: ReadonlyArray<ReturnType<typeof failed>> | undefined,
    listed: Readonly<Record<string, ServiceStatus>> | null,
    entry: HqMateEntry = "operates",
    deployed: string[] = [],
  ) => {
    const registry = AtomRegistry.make();
    const store = makeAccountStore(registry);
    seedHqNavigation(store, ORG, {
      person: { mine: false, ownerUserId: null, entry },
      structure: {
        apps: [],
        ungrouped: [
          {
            projectId: "m",
            name: "M",
            mate: { face: "", ...(said === undefined ? {} : { failedServices: said }) },
          },
        ],
      },
    });
    for (const input of liveZerops({
      running: [],
      projects: [{ id: "m" }],
      ...(listed === null ? {} : { services: servicesOf(listed, deployed) }),
    }))
      store.dispatch(input);
    const read = registry.get(
      store.data.project(mateServicesNotBuilt, { orgId: ORG, projectId: "m" }),
    );
    registry.dispose();
    return read.map(({ name }) => name);
  };
  const worker = failed("worker", "zeropsYamlSetupNotFound");
  const cron = failed("cron", "buildFailed");
  expect(names([worker], { worker: "READY_TO_DEPLOY", db: "ACTIVE" })).toEqual(["worker"]);
  expect(names([worker, cron], { worker: "READY_TO_DEPLOY", cron: "ACTION_FAILED" })).toEqual([
    "worker",
    "cron",
  ]);
  // Built since and then failed to start.
  expect(names([worker], { worker: "ACTION_FAILED" }, "operates", ["worker"])).toEqual([]);
  // Built since, built and then stopped, deleted since.
  expect(names([worker], { worker: "ACTIVE" })).toEqual([]);
  expect(names([worker], { worker: "STOPPED" })).toEqual([]);
  expect(names([worker, cron], { cron: "READY_TO_DEPLOY" })).toEqual(["cron"]);
  expect(names([worker], null)).toEqual([]);
  // A reader who may not open the Mate.
  expect(names([worker], { worker: "READY_TO_DEPLOY" }, "watches")).toEqual(["worker"]);
  expect(names([worker], { worker: "READY_TO_DEPLOY" }, "read_only")).toEqual([]);
  expect(names([worker], { worker: "READY_TO_DEPLOY" }, "none")).toEqual([]);
  // Waiting for a first deploy is no fault of its own.
  expect(names(undefined, { worker: "READY_TO_DEPLOY" })).toEqual([]);
  expect([worker, cron].map(serviceNotBuiltWords)).toEqual([
    "worker didn’t build: its code has no zerops.yaml setup for it.",
    "cron didn’t build.",
  ]);
});
