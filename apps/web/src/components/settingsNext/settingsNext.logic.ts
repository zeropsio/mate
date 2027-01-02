import { SOURCE_KINDS, type SourceKind } from "~/components/zerops/automation/automationWords";
import { validateGitSearch, type GitSearch } from "~/components/zerops/gitBrowser/gitSearch";

const settingsTabs = [
  "overview",
  "places",
  "mates",
  "automation",
  "access",
  "code",
  "links",
  "settings",
] as const;
export type SettingsTab = (typeof settingsTabs)[number];

/** A Mate's pages in the column below its own: each a list or one thing's page (rule A). */
const mateSubPages = ["agents", "persona", "addresses", "vault", "entries", "settings"] as const;
export type MateSubPage = (typeof mateSubPages)[number];
/** A place's pages in the column below Places. */
export const placeSubPages = ["addresses", "vault", "settings"] as const;
export type PlaceSubPageId = (typeof placeSubPages)[number];

/** A repository's page in our Git, as the Code tab opens it in the column. */
export type RepositoryQuery = Omit<GitSearch, "tab" | "filter" | "appId" | "repo">;

export interface SettingsSearch extends RepositoryQuery {
  readonly tab?: Exclude<SettingsTab, "overview">;
  /** A place under Places, by its key (`placeAnswers`): its Zerops project, else HQ's row id. */
  readonly place?: string;
  readonly mate?: string;
  readonly sub?: MateSubPage | PlaceSubPageId;
  /** On the Automation page: the kind of source whose form stands in the list's place. */
  readonly source?: SourceKind;
  /** On an Addresses page: the domain whose details it opens on. */
  readonly domain?: string | undefined;
  /** On an Addresses page: it opens in the field that adds a domain. */
  readonly intent?: "add-domain" | undefined;
  readonly mirror?: string;
  readonly repo?: string;
  readonly "connect-seen"?: string;
  readonly github?: "requested" | "waiting";
}

/**
 * Overview is the project's canonical address. Detail keys belong to their tab. GitHub's way back
 * (`mirror`) lands on the project's page, which lists its code, or on the Automation page's GitHub
 * issues form where the trip left from there.
 */
export function settingsSearch(raw: Record<string, unknown>, groupId?: string): SettingsSearch {
  const tabSearch = settingsTabSearch(raw);
  if (typeof raw.mirror !== "string" || raw.mirror.length === 0) return tabSearch;
  if (groupId !== undefined && raw.mirror !== groupId) return tabSearch;
  const seen = raw["connect-seen"];
  // The route validates the envelope before its component can check the project id.
  return {
    ...(groupId === undefined || tabSearch.tab === "automation" ? tabSearch : {}),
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
  if (tab === "automation") {
    const source = SOURCE_KINDS.find(({ kind }) => kind === raw.source)?.kind;
    return source === undefined ? { tab } : { tab, source };
  }
  if (tab === "code") {
    if (!filled(raw.repo)) return {};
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

/**
 * A place's own page: `place` is its key (`placeAnswers`) or its HQ environment's id, which the page
 * opens at the place's own key (`placeRowOf`).
 */
export function placePageLocation(groupId: string, place: string) {
  return {
    to: "/group/$groupId/settings",
    params: { groupId },
    search: { tab: "places", place },
  } as const;
}

/** The project's Automation page, on one kind of source's form where one is asked for. */
export function automationLocation(groupId: string, source?: SourceKind) {
  return {
    to: "/group/$groupId/settings",
    params: { groupId },
    search: { tab: "automation", ...(source === undefined ? {} : { source }) },
  } as const;
}

/** The project's Automation page as an in-app path: where the key and the limits are set from the Board. */
export function automationHref(groupId: string): string {
  return `/group/${encodeURIComponent(groupId)}/settings?tab=automation`;
}

/** A repository in our Git under the project, on Changes while it has open changes. */
export function repositoryLocation(groupId: string, repo: string, query: RepositoryQuery = {}) {
  return {
    to: "/group/$groupId/settings",
    params: { groupId },
    search: { ...query, tab: "code", repo },
  } as const;
}
