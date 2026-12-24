/**
 * An application's public links (`@t3tools/shared/hqArtifacts`), read while a screen demands them,
 * and this account's latest write to each link, by what it is of (`linkSubject`).
 */
import type { HqArtifact } from "@t3tools/shared/hqArtifacts";
import type { LinkKey, ScopeKey } from "../model.ts";
import type { FamilySpec } from "./spec.ts";

export interface AppLinksKey {
  readonly orgId: string;
  readonly appId: string;
}
export const appLinksId = (key: AppLinksKey): string => JSON.stringify([key.orgId, key.appId]);
export const appLinksScope = (key: AppLinksKey): ScopeKey =>
  `hq:${key.orgId}:artifacts:${appLinksId(key)}`;
/** The link the list is read on: its fault is the read's own. */
export const appLinksLink = (key: AppLinksKey): LinkKey =>
  `hq:artifacts-${encodeURIComponent(appLinksId(key))}`;
export const appLinkRequestsScope = (key: AppLinksKey): ScopeKey =>
  `hq:${key.orgId}:artifact-requests:${appLinksId(key)}`;

/**
 * What a write to a link is recorded under: what the link is of where its maker said (a page's
 * `source`), so a page's first publish and every later press on its link share one record; else
 * the link's own id.
 */
export const linkSubject = (link: Pick<HqArtifact, "id" | "source">): string =>
  link.source ?? link.id;

declare module "../model.ts" {
  interface FamilyValues {
    readonly hqAppArtifacts: ReadonlyArray<HqArtifact>;
    /**
     * This account's latest write to each of the application's links, by `linkSubject`: where it
     * stands is its operation's record.
     */
    readonly hqArtifactRequests: Readonly<Record<string, string>>;
  }
}

export const hqAppArtifactsFamily: FamilySpec<"hqAppArtifacts"> = {
  family: "hqAppArtifacts",
  authority: "hq",
  // The list a page let go stays for its return, drawn at once while it is read again (each demand
  // reads it: `makeSettingsReads`). Public links, at most `ARTIFACTS_PER_APP` of them.
  scope: {
    source: "hq",
    suffix: "artifacts",
    leaving: "removed",
    demand: "detail",
    mode: "once",
    released: "kept",
  },
};

export const hqArtifactRequestsFamily: FamilySpec<"hqArtifactRequests"> = {
  family: "hqArtifactRequests",
  authority: "hq",
  scope: {
    source: "hq",
    suffix: "artifact-requests",
    leaving: "removed",
    demand: "detail",
    mode: "once",
  },
};
