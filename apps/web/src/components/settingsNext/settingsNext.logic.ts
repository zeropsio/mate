import type { ProjectRepositories } from "@t3tools/client-runtime/data/projections/project";
import { hqOffer, type HqOffers } from "@t3tools/shared/hqOffers";
import { RECIPE_REPO } from "@t3tools/shared/hqRecipe";

import { repoState } from "@t3tools/client-runtime/zerops/repoState";
import type { PlaceLine } from "../zerops/projects/projectCard.logic";

export const settingsTabs = ["overview", "places", "mates", "access", "code"] as const;
export type SettingsTab = (typeof settingsTabs)[number];

export interface SettingsSearch {
  readonly tab?: Exclude<SettingsTab, "overview">;
  readonly place?: string;
  readonly domain?: string;
  readonly mate?: string;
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

function settingsTabSearch(raw: Record<string, unknown>): SettingsSearch {
  const tab = settingsTabs.find((id) => id === raw.tab);
  if (tab === undefined || tab === "overview") return {};
  if (tab === "mates" && typeof raw.mate === "string" && raw.mate !== "") {
    return { tab, mate: raw.mate };
  }
  if (tab !== "places" || typeof raw.place !== "string" || raw.place === "") return { tab };
  return typeof raw.domain === "string" && raw.domain !== ""
    ? { tab, place: raw.place, domain: raw.domain }
    : { tab, place: raw.place };
}

/** A place's own page: its row opened on the Places tab. */
export function placePageLocation(groupId: string, place: string) {
  return {
    to: "/group/$groupId/settings",
    params: { groupId },
    search: { tab: "places", place },
  } as const;
}

const PROJECT_MENU = [
  { id: "rename", verb: "rename_app" },
  { id: "delete", verb: "delete_app" },
] as const;

export function projectPageHeader(viewer: {
  readonly app?: HqOffers | undefined;
  readonly org?: HqOffers | undefined;
}) {
  const menu = PROJECT_MENU.filter(({ verb }) => hqOffer(viewer.org, verb).kind === "allowed").map(
    ({ id }) => id,
  );
  return {
    readOnlyTag:
      menu.length === 0 &&
      ["structure", "comment_change", "add_mate"].every(
        (verb) => hqOffer(viewer.app, verb).kind === "refused",
      ),
    menu,
  };
}

export function projectTabMarks(facts: {
  readonly places: ReadonlyArray<Pick<PlaceLine, "trouble">>;
  readonly openAccess: number;
  readonly repos?: ProjectRepositories["shown"];
  readonly now: number;
}) {
  const codeStopped = facts.repos?.some((repo) => {
    if (repo.name === RECIPE_REPO) return false;
    const state = repoState(repo, { apps: null, orgName: undefined, now: facts.now });
    return state.tone === "bad" || state.fix === "reconnect" || state.fix === "how-to-fix";
  });
  return {
    ...(facts.places.some(({ trouble }) => trouble) ? { places: "danger" as const } : {}),
    ...(facts.openAccess > 0 ? { access: facts.openAccess } : {}),
    ...(codeStopped ? { code: "danger" as const } : {}),
  };
}
