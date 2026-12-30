import { expect, it } from "vite-plus/test";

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
