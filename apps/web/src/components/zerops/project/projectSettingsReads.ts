import {
  addresses,
  appEnvironments,
  listedProject,
  type Projection,
} from "@t3tools/client-runtime/data";
import { isMateKind } from "@t3tools/shared/zeropsRoles";

import { sameValue } from "~/lib/sameValue";
import {
  operationNeedsReader,
  placeSettingsRead,
  type PlaceSettingsRead,
} from "./projectSettings.logic";

export interface SettingsPlace extends PlaceSettingsRead {
  readonly id: string;
  readonly projectId?: string;
}

export interface SettingsReads {
  readonly places: ReadonlyArray<SettingsPlace>;
  readonly hiddenPlaces?: boolean;
  readonly placeOperation?: boolean;
  readonly mateOperations?: ReadonlyArray<string>;
  readonly projectOperation?: string | undefined;
}

/** Place marks and address counts from the same account reads as the place detail. */
export const projectSettingsReads: Projection<
  { readonly orgId: string; readonly appId: string },
  SettingsReads
> = {
  name: "projectSettingsReads",
  keyOf: ({ orgId, appId }) => `${orgId}/${appId}`,
  derive: (read, key) => {
    const app = read.fact("hqApp", key.appId);
    if (app.kind !== "known") return { places: [] };
    const operation = operationNeedsReader(app.value.operation) ? app.value.operation : undefined;
    const placeOperation =
      operation?.kind === "environment" ||
      operation?.kind === "deploy_key" ||
      operation?.kind === "put_live" ||
      operation?.kind === "production_removal";
    const aboutProduction =
      operation?.kind === "put_live" || operation?.kind === "production_removal";
    const places = (appEnvironments.derive(read, key).environments ?? []).flatMap((environment) => {
      const targetOperation =
        environment.tier === "production" && aboutProduction ? operation : environment.operation;
      if (environment.target.kind === "git") {
        return [{ id: environment.id, ...placeSettingsRead({ operation: targetOperation }) }];
      }
      const { projectId } = environment.target;
      const place = { orgId: key.orgId, projectId };
      if (listedProject.derive(read, place) === null) return [];
      return [
        {
          id: environment.id,
          projectId,
          ...placeSettingsRead({
            addresses: addresses.derive(read, place),
            keyHeld: environment.keyHeld,
            keyInvalid: environment.keyInvalid,
            operation: targetOperation,
          }),
        },
      ];
    });
    const mateOperations = app.value.projectIds?.filter((projectId) => {
      const placement = read.fact("placement", projectId);
      return (
        placement.kind === "known" &&
        isMateKind(placement.value.kind ?? "unknown") &&
        operationNeedsReader(placement.value.operation)
      );
    });
    return {
      places,
      hiddenPlaces: (app.value.hiddenEnvironments?.length ?? 0) > 0,
      placeOperation,
      mateOperations: mateOperations ?? [],
      projectOperation: placeOperation ? undefined : operation?.kind,
    };
  },
  equals: sameValue,
};
