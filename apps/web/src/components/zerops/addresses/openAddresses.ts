/**
 * Where a place's addresses open (rule A, design system §7): a page in its project's Settings,
 * a Mate's workspace under Mates › that Mate, Production or a Stage under Places › that place.
 * Every door that names a place's addresses (a project card's menu, a stop's menu, a domain card in
 * a conversation, a place's page) navigates there.
 */
import { useAtomValue } from "@effect/atom-react";
import { useNavigate } from "@tanstack/react-router";
import { shownHqListNavigationAtom, type MenuGroup } from "@t3tools/client-runtime/data";
import { useCallback } from "react";

import { mateSettingsOf } from "~/components/settingsNext/mates/mates.logic";
import { placeLocation, type SettingsSearch } from "~/components/settingsNext/settingsNext.logic";

import { menuTreeAtom } from "~/zerops/menuRows";

export interface AddressesTarget extends Pick<SettingsSearch, "domain" | "intent"> {
  readonly projectId: string;
  /** The application the place is in, when the door knows it. */
  readonly groupId?: string | undefined;
}

/** The Addresses page of a Zerops project, `null` while no read application lists it. */
export function addressesLocation(
  groups: ReadonlyArray<MenuGroup>,
  apps:
    | ReadonlyArray<{
        readonly id: string;
        readonly projects: ReadonlyArray<{ readonly projectId: string }>;
      }>
    | undefined,
  { projectId, groupId, domain, intent }: AddressesTarget,
) {
  const addresses = {
    ...(domain === undefined ? {} : { domain }),
    ...(intent === undefined ? {} : { intent }),
  };
  for (const group of groups) {
    if (groupId !== undefined && group.id !== groupId) continue;
    const mate = mateSettingsOf([group], group.id, projectId);
    if (mate !== null)
      return { ...mate, search: { ...mate.search, sub: "addresses" as const, ...addresses } };
  }
  const app =
    groupId ??
    apps?.find((each) => each.projects.some((project) => project.projectId === projectId))?.id;
  return app === undefined ? null : placeLocation(app, projectId, "addresses", addresses);
}

/** Opens a place's Addresses page; a place no application lists yet has none to open. */
export function useOpenAddresses(): (target: AddressesTarget) => void {
  const navigate = useNavigate();
  const groups = useAtomValue(menuTreeAtom, (tree) => tree.groups);
  const apps = useAtomValue(shownHqListNavigationAtom, (navigation) => navigation.structure?.apps);
  return useCallback(
    (target) => {
      const location = addressesLocation(groups, apps, target);
      if (location !== null) void navigate(location);
    },
    [apps, groups, navigate],
  );
}
