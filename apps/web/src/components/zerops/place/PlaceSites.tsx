/**
 * What a place's **Sites** door opens (`PlaceDoors`): Production's or a Stage's parts as one row
 * of tiles (`ChangeSiteTiles`), the front door first, each part's caret listing its addresses,
 * then one row to its page's Domains and addresses, which lists them all. A place that runs with
 * no address to open says so, and that row adds one. The door stands only where a place answers
 * or could: its pop holds every part, so no row or card ever grows with them.
 */
import { placeSitesOf } from "@t3tools/client-runtime/data/projections/work";
import { CHANGE_SITES_WORDS, type ChangeSites } from "@t3tools/client-runtime/zerops/changeSites";
import { Atom } from "effect/reactivity";
import { ChevronRightIcon, PlusIcon } from "lucide-react";
import { useMemo } from "react";

import { Button } from "~/components/ui/button";
import { Row } from "~/components/ui/row";
import { Separator } from "~/components/ui/separator";
import { Text } from "~/components/ui/text";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";

import { PlacePageLink } from "../../settingsNext/SettingsSubPage";
import { ChangeSiteTiles } from "../addresses/ChangeSiteTiles";

const NO_SITES = Atom.make<ChangeSites | undefined>(undefined);

export const PLACE_SITES_WORDS = {
  /** A place that runs, with no part a tile could open. */
  none: "It runs, with no address to open.",
  add: "Add an address",
} as const;

/** A place's tiles, by its HQ environment, read while its door is drawn; none while unread. */
export function usePlaceSites(groupId: string, environmentId: string): ChangeSites | undefined {
  const orgId = useAccountOrgId();
  const key = useMemo(
    () => (orgId === null ? null : { orgId, appId: groupId, environmentId }),
    [environmentId, groupId, orgId],
  );
  return useProjection(placeSitesOf, key, NO_SITES);
}

/**
 * A place's sites on a line of their own under its row, on the project's page: its parts as tiles
 * on one line, the front door first, as many as stand with their names whole, the rest behind `+N`. A place that runs with no address to open is offered
 * one there; any other with none draws nothing.
 */
export function PlaceSitesLine({
  name,
  groupId,
  environmentId,
  addressable,
}: {
  readonly name: string;
  readonly groupId: string;
  readonly environmentId: string;
  /** It runs, so no tile means nobody reaches it. */
  readonly addressable: boolean;
}) {
  const sites = usePlaceSites(groupId, environmentId);
  if (sites !== undefined && sites.changed.length > 0)
    return <ChangeSiteTiles oneLine parts={sites.changed} place={sites.place} />;
  return addressable ? (
    // Its mark stands on the name's text edge, its ground past it.
    <span className="-ms-2.5 flex">
      <Button
        aria-label={`${PLACE_SITES_WORDS.add} \u00b7 ${name}`}
        data-place-sites-home=""
        render={<PlacePageLink groupId={groupId} place={environmentId} sub="addresses" />}
        size="sm"
        variant="ghost"
      >
        <PlusIcon aria-hidden="true" />
        {PLACE_SITES_WORDS.add}
      </Button>
    </span>
  ) : null;
}

/**
 * Props: `name` (the place as its row names it); `groupId`, `environmentId` (its page's key);
 * `sites` (its tiles; none where nothing opens); `onLeave` (closes the pop as its row navigates).
 */
export function PlaceSitesPop({
  name,
  groupId,
  environmentId,
  sites,
  onLeave,
}: {
  readonly name: string;
  readonly groupId: string;
  readonly environmentId: string;
  readonly sites: ChangeSites | undefined;
  readonly onLeave: () => void;
}) {
  const none = sites === undefined || sites.changed.length === 0;
  return (
    <div className="grid w-96 max-w-full min-w-0 gap-3" data-zerops-surface="place-sites">
      <Text render={<h3 />} truncate variant="heading">
        {name}
      </Text>
      {none ? (
        <Text render={<p />} variant="remark">
          {PLACE_SITES_WORDS.none}
        </Text>
      ) : (
        <ChangeSiteTiles parts={sites.changed} place={sites.place} />
      )}
      <Separator />
      {/* The row's own ground reaches past the words above, as a pressable row's does. */}
      <div className="-mx-3 -my-1">
        <Row
          data-place-sites-home=""
          lead={none ? <PlusIcon aria-hidden="true" /> : undefined}
          meta={<ChevronRightIcon aria-hidden="true" className="size-4" />}
          onClick={onLeave}
          pressable
          render={<PlacePageLink groupId={groupId} place={environmentId} sub="addresses" />}
          size="sm"
          title={none ? PLACE_SITES_WORDS.add : CHANGE_SITES_WORDS.addressesHome}
        />
      </div>
    </div>
  );
}
