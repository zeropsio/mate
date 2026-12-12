/**
 * `place.key` and a Stage's source line, as HQ's environments of an application name them.
 *
 * @module data/projections/place/placeAnswers
 */
import { oneOrMany } from "@t3tools/shared/listWords";
import type { ProjectionReads } from "../../store.ts";
import { appEnvironments } from "../appEnvironments.ts";
import { projectRepositories } from "../project/index.ts";
import type { PlaceAnswer, PlaceAnswersRead } from "./index.ts";

/** A Stage's source line: its branch, and its repositories where it builds from several. */
function sourceLine(branch: string, repositories: ReadonlyArray<{ readonly name: string }>) {
  return oneOrMany(
    repositories.length,
    `${branch} branch`,
    `${branch} branch in ${repositories.map(({ name }) => name).join(", ")}`,
  );
}

/** Each place's key and a Stage's source line; empty until HQ told the environments. */
export function placeAnswersOf(
  read: ProjectionReads,
  key: { readonly orgId: string; readonly appId: string },
): PlaceAnswersRead {
  const { environments, outside } = read.derived(appEnvironments, key);
  const repositories = read.derived(projectRepositories, key).shown ?? [];
  let production: PlaceAnswer | undefined =
    outside === undefined ? undefined : { key: outside.id, source: undefined };
  const stages: Record<string, PlaceAnswer> = {};
  for (const environment of environments ?? []) {
    const zerops = environment.target.kind === "zerops" ? environment.target.projectId : undefined;
    const branch = environment.sources.join(" + ");
    const line: PlaceAnswer = {
      key: zerops ?? environment.id,
      source:
        environment.tier === "stage" && zerops !== undefined && branch !== ""
          ? sourceLine(branch, repositories)
          : undefined,
    };
    if (environment.tier === "production") production = line;
    else stages[environment.id] = line;
  }
  return { production, stages };
}
