import { placeAddresses } from "@t3tools/client-runtime/zerops/groupFlow";
import { mateCopiesRead } from "@t3tools/client-runtime/zerops/serviceMap";
import type { EnvironmentId } from "@t3tools/contracts";
import { useMemo } from "react";

import { useInventoryRead } from "~/zerops/inventoryContext";
import { useAppAddresses } from "~/zerops/useAppAddresses";
import {
  useEnvironmentProjectRef,
  useZeropsMateCopies,
  useZeropsTopology,
} from "~/zerops/useZeropsFeeds";
import { addressTime, panelAddress } from "./browserSites.logic";
import { environmentTitle } from "./place/place.logic";
import { mateSitesRows, readsLeases, type SitesMateFacts } from "./SidebarProjectSites.logic";
import { useApplicationPlaces } from "./system/useApplicationPlaces";

function sitesOf(mate: SitesMateFacts, includeTools = false) {
  const rows = mateSitesRows(mate);
  const sites = (rows?.services ?? []).flatMap((site) =>
    site.kind === "running-version" ? [] : [site],
  );
  return { sites, tools: includeTools ? placeAddresses(rows?.links ?? []) : undefined };
}

export const addressReaders = {
  readsLeases,
  sitesOf,
  stageTitle: (name: string) => environmentTitle("stage", name),
  addressTime,
};

const conversationReaders = {
  ...addressReaders,
  sitesOf: (mate: SitesMateFacts) => sitesOf(mate, true),
};

export function useConversationAddresses(environmentId: EnvironmentId | null) {
  const projectId = useEnvironmentProjectRef(environmentId)?.projectId;
  const project = useInventoryRead()?.projects.find(({ id }) => id === projectId);
  const groupId = project?.hq?.appId ?? "";
  const topology = useZeropsTopology(environmentId);
  const copies = useZeropsMateCopies(environmentId);
  const placement = project?.hq?.kind;
  const conversation = useMemo(
    () => ({
      projectId,
      topology: placement === "stage" || placement === "production" ? undefined : topology,
      copies: copies === undefined ? undefined : mateCopiesRead(copies),
    }),
    [copies, placement, projectId, topology],
  );
  const application = useApplicationPlaces(groupId);
  const { addresses, read } = useAppAddresses(
    groupId,
    application,
    conversationReaders,
    conversation,
  );
  return useMemo(
    () => ({ addresses: addresses.map(panelAddress), known: read !== "reading" }),
    [addresses, read],
  );
}
