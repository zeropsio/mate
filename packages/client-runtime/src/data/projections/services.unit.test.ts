import { expect, it } from "vite-plus/test";
import {
  liveScopes,
  liveZerops,
  ORG,
  projectValue,
  zeropsVersion,
} from "../__fixtures__/account.ts";
import { detailScopeOf } from "../demand.ts";
import { ROUTE_PROJECT } from "../families/project.ts";
import { servicesScope } from "../families/service.ts";
import { emptyAccount, linkKeys, type AccountState } from "../model.ts";
import { reduceAccount, type AccountInput } from "../reducer.ts";
import { readsOfState } from "../store.ts";
import { projectContainers, projectServices } from "./services.ts";

const apply = (inputs: ReadonlyArray<AccountInput>): AccountState =>
  inputs.reduce((current, input) => reduceAccount(current, input).state, emptyAccount);

// witness: packages/client-runtime/src/data/projections/services.ts | if (!(complete && servicesListingCovers(read, orgId, projectId)) && !readAhead) → if (!complete && !readAhead)
it("PJ371: A project known only by its own row, which the organization's services were read whole without, has its services unknown, never none; breaks: a birth's new project reads as having no services, so its Mate's screen waits for the platform's socket to list it", () => {
  const scope = detailScopeOf(ORG, { family: "project", listing: ROUTE_PROJECT, ownerId: "p2" });
  const state = apply([
    ...liveZerops({
      running: [],
      projects: [{ id: "p1" }],
      services: [{ id: "s1", projectId: "p1" }],
    }),
    { kind: "stream", key: scope, now: 0, event: { kind: "demand", demanded: true } },
    { kind: "baseline-begin", scope, generation: 0 },
    {
      kind: "baseline-commit",
      scope,
      generation: 0,
      via: "zerops-read",
      members: ["p2"],
      rows: [
        {
          family: "project",
          id: "p2",
          value: projectValue({ id: "p2" }),
          revision: { kind: "zerops", version: null },
        },
      ],
    },
  ]);
  const read = readsOfState(state);
  expect(read.fact("project", "p2").kind).toBe("known");
  expect(projectServices.derive(read, { orgId: ORG, projectId: "p2" }).services).toBeUndefined();
});

// witness: packages/client-runtime/src/data/projections/services.ts | (complete && servicesListingCovers(read, key.orgId, key.projectId)) || projectListingCovers(read, key.orgId, key.projectId) → projectListingCovers(read, key.orgId, key.projectId)
it("PJ-CONTAINERS: A project's Mate container is read from the organization's listing, which names containers alone, while the project's own listing is unread; its other services stay unknown, never none; breaks: the sidebar lists no Mate until every project's services are read, or a project reads as running only its Mate", () => {
  const state = apply([
    ...liveZerops({ running: [], projects: [{ id: "p1" }] }),
    ...liveScopes(linkKeys.zerops(ORG), [
      {
        scope: servicesScope(ORG),
        via: "zerops-realtime",
        members: ["zcp1"],
        rows: [
          {
            family: "service",
            id: "zcp1",
            value: { id: "zcp1", projectId: "p1", name: "zcp", base: "zcp@1", status: "ACTIVE" },
            revision: zeropsVersion(1),
          },
        ],
      },
    ]),
  ]);
  const read = readsOfState(state);
  const key = { orgId: ORG, projectId: "p1" };
  expect(projectContainers.derive(read, key).services?.map(({ id }) => id)).toEqual(["zcp1"]);
  expect(projectServices.derive(read, key).services).toBeUndefined();
});
