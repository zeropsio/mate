/**
 * The one order of a project's places. HQ owns which Stages and which Production an application
 * has (its environments, each with its declared `order`); Dev is not an HQ environment, so this
 * directory puts it first.
 */
import type { ProjectionReads } from "../../store.ts";
import { appEnvironments } from "../appEnvironments.ts";
import type { ProjectPlace, ProjectPlacesRead } from "./index.ts";

const UNREAD: ProjectPlacesRead = { read: "unread", places: [] };
const DEV: ProjectPlace = { kind: "dev" };

export function projectPlacesOf(
  read: ProjectionReads,
  key: { readonly orgId: string; readonly appId: string },
): ProjectPlacesRead {
  const { environments, outside } = appEnvironments.derive(read, key);
  if (environments === undefined) return UNREAD;
  const delivered = [...environments].sort((left, right) => left.order - right.order);
  const place = (
    environment: { readonly id: string; readonly name: string },
    kind: "stage" | "production",
  ): ProjectPlace => ({ kind, environmentId: environment.id, name: environment.name });
  return {
    read: "answered",
    places: [
      DEV,
      ...delivered.flatMap((environment) =>
        environment.tier === "stage" ? [place(environment, "stage")] : [],
      ),
      ...delivered.flatMap((environment) =>
        environment.tier === "production" ? [place(environment, "production")] : [],
      ),
      ...(outside === undefined ? [] : [place(outside, "production")]),
    ],
  };
}
