/**
 * A place's tiles (`placeSitesOf`): Production's or a Stage's parts, each a tile that opens it, the
 * front door first, as a change's card draws its own (`ChangeSiteTiles`). They stand where the
 * place is named: its row on the project page, its own page's header, the overview card's line
 * (`front`: the front door alone). A running place nothing reaches from outside offers the one way
 * to change that, *Add an address*, on its page's Domains and addresses.
 */
import { placeSitesOf } from "@t3tools/client-runtime/data/projections/work";
import type { ChangeSites } from "@t3tools/client-runtime/zerops/changeSites";
import { Atom } from "effect/reactivity";
import { PlusIcon } from "lucide-react";
import { useMemo } from "react";

import { useAccountOrgId, useProjection } from "~/zerops/accountData";

import { Button } from "../../ui/button";
import { PlacePageLink } from "../../settingsNext/SettingsSubPage";
import { ChangeSiteTiles } from "../addresses/ChangeSiteTiles";

const NO_SITES = Atom.make<ChangeSites | undefined>(undefined);

/** A place's tiles, read while it is drawn; none while unread. */
function usePlaceSites(groupId: string, environmentId: string): ChangeSites | undefined {
  const orgId = useAccountOrgId();
  const key = useMemo(
    () => (orgId === null ? null : { orgId, appId: groupId, environmentId }),
    [environmentId, groupId, orgId],
  );
  return useProjection(placeSitesOf, key, NO_SITES);
}

export const PLACE_TILES_WORDS = { add: "Add an address" } as const;

/**
 * Props: `groupId`; `environmentId` (the place's HQ environment, which every surface naming a
 * place holds, and its page's key); `front` (the front door alone); `addressable` (it runs, so no
 * tile means nobody reaches it: *Add an address* stands in the tiles' seat, opening its page's
 * Domains and addresses).
 */
export function PlaceTiles({
  groupId,
  environmentId,
  front = false,
  addressable = false,
}: {
  readonly groupId: string;
  readonly environmentId: string;
  readonly front?: boolean;
  readonly addressable?: boolean;
}) {
  const sites = usePlaceSites(groupId, environmentId);
  if (sites === undefined || sites.changed.length === 0)
    return addressable && !front ? (
      <Button
        render={<PlacePageLink groupId={groupId} place={environmentId} sub="addresses" />}
        size="sm"
        variant="ghost"
      >
        <PlusIcon aria-hidden="true" />
        {PLACE_TILES_WORDS.add}
      </Button>
    ) : null;
  return (
    <ChangeSiteTiles
      parts={front ? sites.changed.slice(0, 1) : sites.changed}
      place={sites.place}
    />
  );
}
