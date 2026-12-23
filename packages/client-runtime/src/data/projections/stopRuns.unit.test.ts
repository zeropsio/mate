import { expect, it } from "vite-plus/test";

import { liveZerops, ORG, zeropsVersion } from "../__fixtures__/account.ts";
import { projectServicesScope } from "../families/service.ts";
import { emptyAccount, type AccountState } from "../model.ts";
import { reduceAccount, type AccountInput } from "../reducer.ts";
import { readsOfState } from "../store.ts";
import { stopRuns } from "./stopRuns.ts";
import type { ProjectRef } from "../../zerops/data/types.ts";

const apply = (state: AccountState, inputs: ReadonlyArray<AccountInput>) =>
  inputs.reduce((current, input) => reduceAccount(current, input).state, state);

const project = {
  kind: "project",
  organization: { kind: "organization", organizationId: ORG },
  projectId: "p1",
} as unknown as ProjectRef;

// witness: packages/client-runtime/src/data/projections/stopRuns.ts | ].map((ownerId) => ({ family: "version", ownerId })); → ].flatMap(() => []);
it("PJ286: A drawn stop holds the read by id of each version its services run whose source no row states, no other version, and, opened, its process history; breaks: a stop running a version only a push named reads as waiting for as long as it is drawn, or every stop asks Zerops' search for its versions", () => {
  const state = apply(
    emptyAccount,
    liveZerops({
      running: [],
      projects: [{ id: "p1" }],
      services: [
        { id: "api", projectId: "p1", activeAppVersion: { id: "v1", name: null, source: "GIT" } },
        { id: "web", projectId: "p1", activeAppVersion: { id: "v7" } },
      ],
    }),
  );
  const reads = (detail: boolean) =>
    stopRuns.demand?.(readsOfState(state), { orgId: ORG, project, detail });
  expect({ summary: reads(false), detail: reads(true) }).toEqual({
    summary: [{ family: "version", ownerId: "v7" }],
    detail: [
      { family: "version", ownerId: "v7" },
      { family: "process", listing: "history", ownerId: "p1" },
    ],
  });
});

// witness: packages/client-runtime/src/zerops/flow/deployment.ts | sourceBefore === "NONE" && → sourceBefore === "GIT" &&
it("PJ-BEFORE: A service whose new version is still being read runs what it ran before where that was nothing, and is being checked where it was a deploy; breaks: a new project's service flickers to Checking while its first version is read", () => {
  const run = (source: string) => {
    const service = (activeAppVersion: { readonly id: string; readonly source?: string }) => ({
      id: "api",
      projectId: "p1",
      name: "api",
      status: "ACTIVE" as const,
      activeAppVersion,
    });
    const state = apply(emptyAccount, [
      ...liveZerops({
        running: [],
        projects: [{ id: "p1" }],
        services: [service({ id: "v1", source })],
      }),
      {
        kind: "rows",
        scope: projectServicesScope(ORG, "p1"),
        generation: 1,
        method: "push",
        via: "zerops-realtime",
        rows: [
          {
            family: "service",
            id: "api",
            value: service({ id: "v2" }),
            revision: zeropsVersion(2),
          },
        ],
      },
    ]);
    const runs = stopRuns.derive(readsOfState(state), { orgId: ORG, project, detail: false });
    const deployment = runs.state === "known" ? runs.value[0]?.deployment : undefined;
    return deployment?.state === "known" ? deployment.value.kind : deployment?.state;
  };
  expect([run("NONE"), run("GIT")]).toEqual(["none", "unread"]);
});
