import { expect, it } from "vite-plus/test";

import { placedServicesGone } from "./placedServices.ts";
import { changePlacement } from "./work/index.ts";

const environment = {
  id: "stage",
  tier: "stage",
  target: { kind: "zerops", projectId: "stage-project" },
  sources: ["main"],
  jobs: [
    {
      id: "1",
      kind: "deploy",
      service: "web",
      sha: "a".repeat(40),
      ref: "main",
      state: "live",
      appVersionId: "v1",
    },
  ],
};

// witness: packages/client-runtime/src/data/projections/work/index.ts | environments: placed.environments && withStageServices(read, orgId, placed.environments), → environments: placed.environments,
it("PJ-PLACEDSERVICES: A change's placement carries what Zerops says each Stage service runs, and nothing where it is not read; breaks: a change reads on Stage from HQ's record while Zerops runs another version", () => {
  const placed = (runs: unknown) =>
    changePlacement.derive(
      {
        derived: ({ name }: { readonly name: string }) =>
          name === "projectServices"
            ? { services: [{ id: "web-id", name: "web" }] }
            : name === "serviceRuns"
              ? runs
              : { environments: [environment], unread: [] },
      } as unknown as Parameters<typeof changePlacement.derive>[0],
      { orgId: "org", appId: "app" },
    ).environments?.[0]?.services;
  expect(placed({ activeId: "v0", source: "GUI", name: "main bbbbbbb" })).toMatchObject([
    { hostname: "web", activeVersionId: "v0", appVersionName: "main bbbbbbb" },
  ]);
  expect(placed({ activeId: "v0", source: "NONE", name: null })?.[0]?.activeVersionId).toBeNull();
  expect(placed("reading")?.[0]?.activeVersionId).toBeUndefined();
});

// witness: packages/client-runtime/src/data/projections/placedServices.ts | if (target.kind !== "zerops") return []; → if (target.kind !== "zerops" || jobs.length > 0) return [];
// witness: packages/client-runtime/src/data/projections/placedServices.ts | if (services === undefined || live !== true) return []; → if (services === undefined) return [];
it("PJ-SERVICESGONE: A service HQ deployed is gone from a Stage or Production only where its project's own listing, whole and live, no longer has it; breaks: a listing not read, or kept from before an outage, takes a change off Stage", () => {
  const gone = (services: unknown, live: boolean) =>
    placedServicesGone.derive(
      {
        derived: ({ name }: { readonly name: string }) =>
          name === "projectServices"
            ? { services, live }
            : {
                environments: [
                  environment,
                  { ...environment, id: "production", tier: "production" },
                  { ...environment, id: "elsewhere", target: { kind: "github" } },
                ],
                unread: [],
              },
      } as unknown as Parameters<typeof placedServicesGone.derive>[0],
      { orgId: "org", appId: "app" },
    );
  const other = [{ id: "db-id", name: "db" }];
  expect(gone(other, true)).toEqual({ stage: ["web"], production: ["web"] });
  expect([gone(undefined, true), gone(other, false), gone([{ name: "web" }], true)]).toEqual([
    {},
    {},
    {},
  ]);
});
