import { expect, it } from "vite-plus/test";

import { liveZerops, ORG } from "../__fixtures__/account.ts";
import { detailScopeOf } from "../demand.ts";
import { activeScope } from "../families/version.ts";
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

// witness: packages/client-runtime/src/data/projections/stopRuns.ts | source.kind === "awaited" || source.kind === "not-listed"; → source.kind === "not-listed";
it("PJ286: A drawn stop holds its project's active versions, the read by id of each version its services run that they answered without, and, opened, its process history; breaks: a stop running a version the active versions do not list reads as waiting for as long as it is drawn", () => {
  const state = apply(
    emptyAccount,
    liveZerops({
      running: [],
      projects: [{ id: "p1" }],
      active: [{ id: "v1", serviceId: "api" }],
      services: [
        { id: "api", projectId: "p1", activeAppVersion: { id: "v1", name: null, source: "GIT" } },
        { id: "web", projectId: "p1", activeAppVersion: { id: "v7" } },
      ],
    }),
  );
  const scopes = (detail: boolean) =>
    (stopRuns.demand?.(readsOfState(state), { orgId: ORG, project, detail }) ?? []).map((demand) =>
      detailScopeOf(ORG, demand),
    );
  expect({ summary: scopes(false), detail: scopes(true) }).toEqual({
    summary: [
      activeScope(ORG, "p1"),
      detailScopeOf(ORG, { family: "version", listing: "version", ownerId: "v7" }),
    ],
    detail: [
      activeScope(ORG, "p1"),
      detailScopeOf(ORG, { family: "version", listing: "version", ownerId: "v7" }),
      detailScopeOf(ORG, { family: "process", listing: "history", ownerId: "p1" }),
    ],
  });
});
