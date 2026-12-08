import { Link } from "@tanstack/react-router";
import type { ComponentProps, ReactNode } from "react";

import { Text } from "~/components/ui/text";
import { Crumbs, type Crumb } from "~/components/zerops/system";

import { mateSettingsLocation } from "./mates/mates.logic";
import {
  devMateLocation,
  placeLocation,
  repositoryLocation,
  type MateSubPage,
  type PlaceSubPageId,
  type RepositoryQuery,
  type SettingsSearch,
} from "./settingsNext.logic";

type AnchorProps = Omit<ComponentProps<typeof Link>, "from" | "params" | "search" | "to">;

/** A row's way to a place's page, or to one of its sub-pages; a row renders it as its anchor. */
export function PlacePageLink({
  groupId,
  place,
  sub,
  domain,
  intent,
  ...anchor
}: AnchorProps & {
  readonly groupId: string;
  readonly place: string;
  readonly sub?: PlaceSubPageId;
  readonly domain?: SettingsSearch["domain"];
  readonly intent?: SettingsSearch["intent"];
}) {
  if (sub === undefined)
    return (
      <Link
        {...anchor}
        params={{ groupId }}
        search={{ tab: "places", place }}
        to="/group/$groupId/settings"
      />
    );
  const addresses = {
    ...(domain === undefined ? {} : { domain }),
    ...(intent === undefined ? {} : { intent }),
  };
  return <Link {...anchor} {...placeLocation(groupId, place, sub, addresses)} />;
}

/** A Mate's block in Places › Dev, where its services live. */
export function DevMateLink({
  groupId,
  mateProjectId,
  ...anchor
}: AnchorProps & {
  readonly groupId: string;
  readonly mateProjectId: string;
}) {
  return <Link {...anchor} {...devMateLocation(groupId, mateProjectId)} />;
}

/** A row's way to one of a Mate's pages; a row renders it as its anchor. */
export function MatePageLink({
  groupId,
  mate,
  sub,
  ...anchor
}: AnchorProps & {
  readonly groupId: string;
  readonly mate: string;
  readonly sub: MateSubPage;
}) {
  return <Link {...anchor} {...mateSettingsLocation(groupId, mate, sub)} />;
}

/** A row's way to a repository's page in our Git under the Code tab; a row renders it as its anchor. */
export function RepositoryPageLink({
  groupId,
  repo,
  query,
  ...anchor
}: AnchorProps & {
  readonly groupId: string;
  readonly repo: string;
  readonly query?: RepositoryQuery;
}) {
  return <Link {...anchor} {...repositoryLocation(groupId, repo, query)} />;
}

/**
 * A page in the column below a tab's first level (rule A, design system §7): the project's head
 * and tabs stay above it and its trail leads back to the page it opened from.
 */
export function SettingsSubPage({
  trail,
  line,
  children,
}: {
  readonly trail: ReadonlyArray<Crumb>;
  readonly line?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <div className="grid min-w-0 gap-4" data-settings-sub-page="">
      <div className="grid min-w-0 gap-1">
        <Crumbs trail={trail} />
        {line === undefined ? null : <Text variant="meta">{line}</Text>}
      </div>
      {children}
    </div>
  );
}
