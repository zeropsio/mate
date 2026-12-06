import type { HqAccessOffers, HqGitStageAccess } from "@t3tools/contracts";

import type { LinkKey, ScopeKey } from "../model.ts";
import type { FamilySpec } from "./spec.ts";

export interface AccessOffersKey {
  readonly orgId: string;
  readonly projectId: string;
}

interface ProjectAccessOffers {
  readonly may: Pick<HqAccessOffers["may"], "addMember">;
  readonly members: HqAccessOffers["members"];
}

export interface GitStageAccessKey {
  readonly orgId: string;
  readonly appId: string;
  readonly stageId: string;
}

export const accessOffersId = ({ orgId, projectId }: AccessOffersKey): string =>
  JSON.stringify([orgId, projectId]);
export const accessOffersScope = (key: AccessOffersKey): ScopeKey =>
  `hq:${key.orgId}:access-offers:${accessOffersId(key)}`;
export const accessOffersLink = (key: AccessOffersKey): LinkKey =>
  `hq:access-offers-${encodeURIComponent(accessOffersId(key))}`;

export const gitStageAccessId = ({ orgId, appId, stageId }: GitStageAccessKey): string =>
  JSON.stringify([orgId, appId, stageId]);
export const gitStageAccessScope = (key: GitStageAccessKey): ScopeKey =>
  `hq:${key.orgId}:git-stage-access:${gitStageAccessId(key)}`;
export const gitStageAccessLink = (key: GitStageAccessKey): LinkKey =>
  `hq:git-stage-access-${encodeURIComponent(gitStageAccessId(key))}`;

declare module "../model.ts" {
  interface FamilyValues {
    readonly hqAccessOffers: ProjectAccessOffers;
    readonly hqGitStageAccess: HqGitStageAccess;
  }
}

export const hqAccessOffersFamily: FamilySpec<"hqAccessOffers"> = {
  family: "hqAccessOffers",
  authority: "hq",
  scope: {
    source: "hq",
    suffix: "access-offers",
    leaving: "removed",
    demand: "detail",
    mode: "once",
  },
};

export const hqGitStageAccessFamily: FamilySpec<"hqGitStageAccess"> = {
  family: "hqGitStageAccess",
  authority: "hq",
  scope: {
    source: "hq",
    suffix: "git-stage-access",
    leaving: "removed",
    demand: "detail",
    mode: "once",
  },
};
