import type { HqNewProjectAccess, HqNewProjectKind } from "@t3tools/contracts";

import type { LinkKey, ScopeKey } from "../model.ts";
import type { FamilySpec } from "./spec.ts";

export interface NewProjectAccessKey {
  readonly orgId: string;
  readonly appId: string;
  /** What the project about to be made is to its app. */
  readonly kind: HqNewProjectKind;
}

export const newProjectAccessId = ({ orgId, appId, kind }: NewProjectAccessKey): string =>
  JSON.stringify([orgId, appId, kind]);
export const newProjectAccessScope = (key: NewProjectAccessKey): ScopeKey =>
  `hq:${key.orgId}:new-project-access:${newProjectAccessId(key)}`;
export const newProjectAccessLink = (key: NewProjectAccessKey): LinkKey =>
  `hq:new-project-access-${encodeURIComponent(newProjectAccessId(key))}`;

declare module "../model.ts" {
  interface FamilyValues {
    readonly hqNewProjectAccess: HqNewProjectAccess["access"];
  }
}

/** Forgotten as its dialog closes: held on, it could still show whoever was taken off since. */
export const hqNewProjectAccessFamily: FamilySpec<"hqNewProjectAccess"> = {
  family: "hqNewProjectAccess",
  authority: "hq",
  scope: {
    source: "hq",
    suffix: "new-project-access",
    leaving: "removed",
    demand: "detail",
    mode: "once",
  },
};
