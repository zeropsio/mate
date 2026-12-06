import {
  accessOffersId,
  accessOffersLink,
  accessOffersScope,
  gitStageAccessId,
  gitStageAccessLink,
  gitStageAccessScope,
} from "../families/hqSettingsAccess.ts";
import type { FamilyValues, LinkKey, ScopeKey } from "../model.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import { sameValue } from "./equal.ts";

export interface SettingsAccessKey {
  readonly orgId: string;
  readonly appId: string;
  readonly projectIds: ReadonlyArray<string>;
  readonly stageIds: ReadonlyArray<string>;
}

type AccessRead<Fields extends object> =
  | { readonly state: "reading" | "withheld" }
  | ({ readonly state: "known" } & Fields)
  | { readonly state: "failed"; readonly words: string };

export interface SettingsAccessRead {
  readonly projects: Readonly<
    Record<string, AccessRead<FamilyValues["hqAccessOffers"]> | undefined>
  >;
  readonly stages: Readonly<
    Record<string, AccessRead<FamilyValues["hqGitStageAccess"]> | undefined>
  >;
}

function accessRead<Family extends "hqAccessOffers" | "hqGitStageAccess">(
  read: ProjectionReads,
  family: Family,
  id: string,
  scope: ScopeKey,
  link: LinkKey,
): AccessRead<FamilyValues[Family]> {
  const fact = read.fact(family, id);
  const fault = read.stream(link).fault ?? read.stream(scope).fault;
  if (fact.kind === "withheld" || fault?.outcome === "authoritative-denial")
    return { state: "withheld" };
  if (fault !== null) return { state: "failed", words: fault.message };
  if (fact.kind === "known") return { state: "known", ...fact.value };
  return { state: "reading" };
}

export const settingsAccess: Projection<SettingsAccessKey, SettingsAccessRead> = {
  name: "settingsAccess",
  keyOf: (key) => JSON.stringify(key),
  derive: (read, { orgId, appId, projectIds, stageIds }) => {
    const offers = (projectId: string) => {
      const key = { orgId, projectId };
      return accessRead(
        read,
        "hqAccessOffers",
        accessOffersId(key),
        accessOffersScope(key),
        accessOffersLink(key),
      );
    };
    return {
      projects: Object.fromEntries(projectIds.map((id) => [id, offers(id)])),
      stages: Object.fromEntries(
        stageIds.map((stageId) => {
          const key = { orgId, appId, stageId };
          return [
            stageId,
            accessRead(
              read,
              "hqGitStageAccess",
              gitStageAccessId(key),
              gitStageAccessScope(key),
              gitStageAccessLink(key),
            ),
          ];
        }),
      ),
    };
  },
  equals: sameValue,
};
