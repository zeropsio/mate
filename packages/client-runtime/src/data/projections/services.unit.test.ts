import { expect, it } from "vite-plus/test";
import { liveZerops, ORG, projectValue } from "../__fixtures__/account.ts";
import { detailScopeOf } from "../demand.ts";
import { ROUTE_PROJECT } from "../families/project.ts";
import { emptyAccount, type AccountState } from "../model.ts";
import { reduceAccount, type AccountInput } from "../reducer.ts";
import { readsOfState } from "../store.ts";
import { projectServices } from "./services.ts";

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
