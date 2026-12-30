/**
 * What Production's or a Stage's app opens (`placeSitesOf`), and the one button that opens it
 * (`OpenApp`) wherever the place is named: its row, its page's top, the overview.
 */
import { placeSitesOf } from "@t3tools/client-runtime/data/projections/work";
import type { ChangeSites } from "@t3tools/client-runtime/zerops/changeSites";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";

import { useAccountOrgId, useProjection } from "~/zerops/accountData";

import { OpenApp, OpenAppSeat, type OpenAppSize } from "../addresses/OpenApp";

const NO_SITES = Atom.make<ChangeSites | undefined>(undefined);

/** A place's parts, by its HQ environment, read while something of it is drawn; none while unread. */
export function usePlaceSites(groupId: string, environmentId: string): ChangeSites | undefined {
  const orgId = useAccountOrgId();
  const key = useMemo(
    () => (orgId === null ? null : { orgId, appId: groupId, environmentId }),
    [environmentId, groupId, orgId],
  );
  return useProjection(placeSitesOf, key, NO_SITES);
}

/** A place's app, opened; its room alone while it is unread, so nothing beside it moves as it is. */
export function PlaceOpens({
  groupId,
  environmentId,
  manage = false,
  keeps = false,
  size = "row",
}: {
  readonly groupId: string;
  readonly environmentId: string;
  /** Its list ends with the way to the place's domains, where nothing beside it leads there. */
  readonly manage?: boolean;
  /** It stands in a column of them: with nothing to open its room stays. */
  readonly keeps?: boolean;
  readonly size?: OpenAppSize;
}) {
  const sites = usePlaceSites(groupId, environmentId);
  if (sites === undefined || (keeps && sites.changed.length === 0))
    return <OpenAppSeat size={size} />;
  return (
    <OpenApp
      manage={manage ? { groupId, environmentId } : undefined}
      parts={sites.changed}
      place={sites.place}
      size={size}
    />
  );
}
