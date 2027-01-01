/**
 * Environments missing their final setup, from the account's project and HQ navigation facts.
 * Unread environments make no claim of missing setup. An application whose environment operation
 * stands open finishes it itself; a birth HQ holds is its Mate's own.
 *
 * @module data/projections/environmentSetup
 */
import { type HqOfferState, hqOffer } from "@t3tools/shared/hqOffers";

import { pressRight, pressWhy, projectPress } from "../../zerops/hq/projectPress.ts";
import {
  halfMadeGroupEnvironments,
  type HalfMadeGroupEnvironment,
} from "../../zerops/groupEnvironments.ts";
import { placementsOf } from "../../zerops/hq/placement.ts";
import { registryFromHq } from "../../zerops/hq/registry.ts";
import type { Projection } from "../store.ts";
import { appEnvironments } from "./appEnvironments.ts";
import { sameValue } from "./equal.ts";
import { hqNavigation } from "./hqNavigation.ts";
import {
  deployKeyOperation,
  operationOpen,
  placeCreations,
  type PlaceOperationsOf,
} from "./placeOperations.ts";

/**
 * Whether the application sets an environment up and that stands open, running or waiting for its
 * maker: one of its places' own creations (`application.places`), or its deploy key.
 */
function openEnvironmentOperation(app: PlaceOperationsOf): boolean {
  return (
    placeCreations(app).some(({ operation }) => operationOpen(operation)) ||
    operationOpen(deployKeyOperation(app))
  );
}

/** Whether Finish is the reader's, and HQ's sentence while something holds it. */
export interface FinishOffer {
  readonly finish: boolean;
  readonly held?: string;
}

/**
 * Finish asks for the act it starts: a new key where HQ holds the place, else that tier's creation
 * on the project that stands, which the reader must also be able to finish in Zerops (`project`).
 */
export function finishOffer(input: {
  readonly entry: Pick<HalfMadeGroupEnvironment, "tier" | "registered" | "environmentName">;
  readonly app: Parameters<typeof projectPress>[0];
  readonly environment: Parameters<typeof projectPress>[0];
  readonly project: HqOfferState;
}): FinishOffer {
  const { entry } = input;
  const keyed = entry.registered && entry.environmentName !== undefined;
  const answer = keyed
    ? projectPress(input.environment, "deploy_key")
    : projectPress(input.app, entry.tier === "stage" ? "add_stage" : "create_production");
  if (answer.kind === "absent" || (!keyed && input.project.kind !== "allowed"))
    return { finish: false };
  const held = pressWhy(answer);
  return { finish: true, ...(held === undefined ? {} : { held }) };
}

export const environmentSetup: Projection<
  { readonly orgId: string; readonly projectIds: ReadonlyArray<string> },
  ReadonlyArray<HalfMadeGroupEnvironment & FinishOffer>
> = {
  name: "environmentSetup",
  keyOf: ({ orgId, projectIds }) => `${orgId}/${projectIds.join(",")}`,
  equals: sameValue,
  derive: (read, { orgId, projectIds }) => {
    const navigation = read.derived(hqNavigation, orgId);
    const { structure } = navigation;
    if (structure === null) return [];
    const placement = placementsOf(structure);
    const projects = projectIds.flatMap((projectId) => {
      const project = read.fact("project", projectId);
      return project.kind === "known" ? [{ ...project.value, hq: placement.get(projectId) }] : [];
    });
    const environments = new Map(
      structure.apps.flatMap(({ id }) => {
        const { environments } = read.derived(appEnvironments, { orgId, appId: id });
        return environments === undefined
          ? []
          : [
              [
                id,
                environments.flatMap(({ target, ...environment }) =>
                  target.kind === "zerops" ? [{ ...environment, projectId: target.projectId }] : [],
                ),
              ] as const,
            ];
      }),
    );
    const environmentOf = new Map<string, Parameters<typeof projectPress>[0]>(
      structure.apps.flatMap(({ environments: told }) =>
        (told ?? []).flatMap((environment) =>
          environment.target.kind === "zerops"
            ? [[environment.target.projectId, environment] as const]
            : [],
        ),
      ),
    );
    const projectCan = new Map(
      structure.apps.flatMap(({ projects: placed }) =>
        placed.map((project) => [project.projectId, project.can] as const),
      ),
    );
    const operations = new Map(structure.apps.map((app) => [app.id, app] as const));
    const birthProjects = new Set(
      structure.apps.flatMap(({ births }) =>
        (births ?? []).flatMap(({ projectId }) => (projectId == null ? [] : [projectId])),
      ),
    );
    return halfMadeGroupEnvironments({
      projects,
      registry: registryFromHq(structure),
      environments,
      mayKey: (projectId) =>
        pressRight(projectPress(environmentOf.get(projectId), "deploy_key")) === "yes",
      born: (projectId) => birthProjects.has(projectId),
      operating: (appId) => {
        const app = operations.get(appId);
        return app !== undefined && openEnvironmentOperation(app);
      },
    }).map((entry) => ({
      ...entry,
      ...finishOffer({
        entry,
        app: operations.get(entry.groupId),
        environment: environmentOf.get(entry.projectId),
        project: hqOffer(projectCan.get(entry.projectId), "finish"),
      }),
    }));
  },
};
