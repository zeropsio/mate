import { hqOffer, type HqOffers } from "@t3tools/shared/hqOffers";

import { validateGitSearch, type GitSearch } from "~/components/zerops/gitBrowser/gitSearch";

export const settingsTabs = ["overview", "places", "mates", "access", "code", "general"] as const;
export type SettingsTab = (typeof settingsTabs)[number];

/** A Mate's pages in the column below its own: each a list or one thing's page (rule A). */
export const mateSubPages = ["persona", "tools", "addresses", "vault"] as const;
export type MateSubPage = (typeof mateSubPages)[number];
/** A place's pages in the column below Places. */
export const placeSubPages = ["addresses", "vault"] as const;
export type PlaceSubPageId = (typeof placeSubPages)[number];

/** A repository's page in our Git, as the Code tab opens it in the column. */
export type RepositoryQuery = Omit<GitSearch, "tab" | "filter" | "appId" | "repo">;

export interface SettingsSearch extends RepositoryQuery {
  readonly tab?: Exclude<SettingsTab, "overview">;
  /** A place under Places, by its key (`placeAnswers`): its Zerops project, else HQ's row id; or a Mate's own Zerops project, naming its block in Dev (`devMateLocation`). */
  readonly place?: string;
  readonly mate?: string;
  readonly sub?: MateSubPage | PlaceSubPageId;
  /** On an Addresses page: the domain whose details it opens on. */
  readonly domain?: string | undefined;
  /** On an Addresses page: it opens in the field that adds a domain. */
  readonly intent?: "add-domain" | undefined;
  readonly mirror?: string;
  readonly repo?: string;
  readonly "connect-seen"?: string;
  readonly github?: "requested" | "waiting";
}

/** Overview is the project's canonical address. Detail keys belong to their tab. */
export function settingsSearch(raw: Record<string, unknown>, groupId?: string): SettingsSearch {
  const tabSearch = settingsTabSearch(raw);
  if (typeof raw.mirror !== "string" || raw.mirror.length === 0) return tabSearch;
  if (groupId !== undefined && raw.mirror !== groupId) return tabSearch;
  const seen = raw["connect-seen"];
  // The route validates the envelope before its component can check the project id.
  return {
    ...(groupId === undefined ? tabSearch : { tab: "code" }),
    mirror: raw.mirror,
    ...(typeof raw.repo === "string" && raw.repo.length > 0 ? { repo: raw.repo } : {}),
    ...(typeof seen === "string" ? { "connect-seen": seen } : {}),
    ...(raw.github === "requested" || raw.github === "waiting" ? { github: raw.github } : {}),
  };
}

const filled = (value: unknown): value is string => typeof value === "string" && value !== "";

/** An Addresses page keeps its domain or its add-domain intent; no other page has them. */
function addressesKeys(raw: Record<string, unknown>) {
  if (filled(raw.domain)) return { domain: raw.domain };
  return raw.intent === "add-domain" ? { intent: "add-domain" as const } : {};
}

function settingsTabSearch(raw: Record<string, unknown>): SettingsSearch {
  const tab = settingsTabs.find((id) => id === raw.tab);
  if (tab === undefined || tab === "overview") return {};
  if (tab === "mates") {
    if (!filled(raw.mate)) return { tab };
    const sub = mateSubPages.find((id) => id === raw.sub);
    if (sub === undefined) return { tab, mate: raw.mate };
    return { tab, mate: raw.mate, sub, ...(sub === "addresses" ? addressesKeys(raw) : {}) };
  }
  if (tab === "places") {
    if (!filled(raw.place)) return { tab };
    const sub = placeSubPages.find((id) => id === raw.sub);
    if (sub === undefined) return { tab, place: raw.place };
    return { tab, place: raw.place, sub, ...(sub === "addresses" ? addressesKeys(raw) : {}) };
  }
  if (tab === "code" && filled(raw.repo)) {
    // `tab` names a settings tab here, not the Git page's tab.
    const { tab: _settingsTab, ...gitRaw } = raw;
    const { tab: _tab, filter: _filter, appId: _appId, ...query } = validateGitSearch(gitRaw);
    return { ...query, tab, repo: raw.repo };
  }
  return { tab };
}

/** A place's page under Places: its Addresses, opened on a domain or to add one, or its Vault. */
export function placeLocation(
  groupId: string,
  place: string,
  sub: PlaceSubPageId,
  addresses: Pick<SettingsSearch, "domain" | "intent"> = {},
) {
  return {
    to: "/group/$groupId/settings",
    params: { groupId },
    search: { tab: "places", place, sub, ...(sub === "addresses" ? addresses : {}) },
  } as const;
}

/** A Mate's block in Places › Dev, keyed by its own Zerops project as Dev finds it (`devMateOf`). */
export function devMateLocation(groupId: string, mateProjectId: string) {
  return {
    to: "/group/$groupId/settings",
    params: { groupId },
    search: { tab: "places", place: mateProjectId },
  } as const;
}

/** A repository in our Git under the Code tab, on Changes while it has open changes. */
export function repositoryLocation(groupId: string, repo: string, query: RepositoryQuery = {}) {
  return {
    to: "/group/$groupId/settings",
    params: { groupId },
    search: { ...query, tab: "code", repo },
  } as const;
}

/** The project's own actions, which its General tab offers. */
const PROJECT_ACTIONS = [
  { id: "rename", verb: "rename_app" },
  { id: "delete", verb: "delete_app" },
] as const;

/**
 * The page's own actions and its read-only mark: the reader may change nothing on the project,
 * by the application's offers, and HQ's release gate (`projectRelease`) does not let them release.
 */
export function projectPageHeader(viewer: {
  readonly app?: HqOffers | undefined;
  readonly org?: HqOffers | undefined;
  readonly mayRelease?: boolean | undefined;
}) {
  const actions = PROJECT_ACTIONS.filter(
    ({ verb }) => hqOffer(viewer.org, verb).kind === "allowed",
  ).map(({ id }) => id);
  return {
    readOnlyTag:
      actions.length === 0 &&
      viewer.mayRelease !== true &&
      ["structure", "comment_change", "add_mate"].every(
        (verb) => hqOffer(viewer.app, verb).kind === "refused",
      ),
    actions,
  };
}
