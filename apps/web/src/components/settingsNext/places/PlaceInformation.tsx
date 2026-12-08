import {
  placeReaders,
  placeSpend,
  type PlaceReaders,
  type PlaceResources,
  type PlaceSpendRead,
  type StageReaders,
} from "@t3tools/client-runtime/data/projections/place";
import type { PlaceAddresses } from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { useEffect, useMemo, type ReactElement, type ReactNode } from "react";

import { Row } from "~/components/ui/row";
import { useProjectVault } from "~/components/zerops/vault/VaultPanelContainer";
import { useAccountDataOptional, useProjection } from "~/zerops/accountData";
import { useSettingsReadHost } from "~/zerops/accountSettingsReads";
import { usePlaceAddresses } from "~/zerops/usePlaceAddresses";
import { usePlaceResources } from "~/zerops/usePlaceResources";
import { useProjectCapabilities } from "~/zerops/usePlatformCapabilities";

import { PlacePageLink } from "../SettingsSubPage";
import { useValues } from "../values/useValues";
import { vaultCount } from "../values/values.logic";
import { PlaceAddressLine, type PlaceVaultDoor } from "./PlaceAddressLine";
import { PlaceServiceList } from "./PlaceServiceList";
import {
  gitStageDelivery,
  bandServiceRows,
  type GitStageDelivery,
  type SettingsPlaceRow,
} from "./places.logic";

export interface PlaceInformationProps {
  readonly groupId: string;
  readonly place: SettingsPlaceRow;
  /**
   * The place's standing row (what runs there), first in its band; a Git Stage's says where it
   * delivers.
   */
  readonly standing: (delivery?: GitStageDelivery) => ReactNode;
}

const UNREAD_READERS = Atom.make<PlaceReaders>({ stages: {}, repositories: {} });
const READING_SPEND = Atom.make<PlaceSpendRead>({ kind: "reading" });

export function PlaceInformation(props: PlaceInformationProps) {
  const orgId = useAccountDataOptional()?.orgId;
  const { place } = props;
  if (orgId != null && place.projectId !== undefined)
    return <ZeropsPlaceInformation {...props} orgId={orgId} projectId={place.projectId} />;
  if (orgId != null && place.git?.kind === "target" && place.id !== undefined)
    return <GitPlaceInformation {...props} orgId={orgId} stageId={place.id} />;
  return <PlaceInformationRows {...props} />;
}

function GitPlaceInformation({
  orgId,
  stageId,
  ...props
}: PlaceInformationProps & { readonly orgId: string; readonly stageId: string }) {
  const { groupId } = props;
  const key = useMemo(
    () => ({ orgId, appId: groupId, projectIds: [], stageIds: [stageId] }),
    [orgId, groupId, stageId],
  );
  const read = useProjection(placeReaders, key, UNREAD_READERS);
  const host = useSettingsReadHost("access");
  useEffect(() => host?.demand(key), [host, key]);
  return <PlaceInformationRows {...props} readers={read.stages[stageId]} />;
}

function ZeropsPlaceInformation({
  orgId,
  projectId,
  ...props
}: PlaceInformationProps & { readonly orgId: string; readonly projectId: string }) {
  const { groupId } = props;
  const account = useAccountDataOptional();
  const addresses = usePlaceAddresses(projectId);
  // The place's pages open only where the reader's Zerops role reads its project; the project is
  // the place's key in their URL (`placeAnswers`).
  const { read: opens } = useProjectCapabilities(projectId);
  const vault = useProjectVault(opens ? projectId : null);
  const values = useValues(opens ? { orgId, projectId } : null, vault);
  const resources = usePlaceResources(opens ? projectId : undefined);
  const spend = useProjection(placeSpend, opens ? { orgId, projectId } : null, READING_SPEND);
  return (
    <PlaceInformationRows
      {...props}
      addresses={addresses}
      addressesLink={
        opens
          ? (domain) => (
              <PlacePageLink domain={domain} groupId={groupId} place={projectId} sub="addresses" />
            )
          : undefined
      }
      onRetryAddresses={account?.retry}
      resources={resources}
      spend={spend}
      vault={
        opens
          ? {
              kind: values.kind,
              line: vaultCount(vault),
              link: <PlacePageLink groupId={groupId} place={projectId} sub="vault" />,
            }
          : undefined
      }
    />
  );
}

export function PlaceInformationRows({
  place,
  standing,
  readers,
  addresses,
  addressesLink,
  onRetryAddresses,
  vault,
  resources,
  spend,
}: PlaceInformationProps & {
  /** Who reads each repository a Git Stage delivers to (`placeReaders`). */
  readonly readers?: StageReaders | undefined;
  readonly addresses?: PlaceAddresses | undefined;
  readonly addressesLink?: ((domain?: string) => ReactElement) | undefined;
  readonly onRetryAddresses?: (() => void) | undefined;
  readonly vault?: PlaceVaultDoor | undefined;
  /** Its services' CPU, RAM and Disk, where its project is read (`placeServices`). */
  readonly resources?: PlaceResources | undefined;
  /** What each of its services cost over the last 30 days (`placeSpend`). */
  readonly spend?: PlaceSpendRead | undefined;
}) {
  const git = place.git?.kind === "target" ? place.git : undefined;
  const services = resources === undefined ? undefined : bandServiceRows(resources, spend);
  return (
    <>
      {standing(git === undefined ? undefined : gitStageDelivery(git, readers))}
      {git === undefined ? (
        <PlaceAddressLine
          addressesLink={addressesLink}
          onRetry={onRetryAddresses}
          place={place}
          read={addresses}
          vault={vault}
        />
      ) : (
        <PlaceHostResources />
      )}
      {services === undefined || services.length === 0 ? null : (
        <PlaceServiceList rows={services} />
      )}
    </>
  );
}

/** A Git Stage's resources: its Git host runs what it delivers, so Zerops meters nothing. */
function PlaceHostResources() {
  return (
    <Row
      data-place-resources-host=""
      holdLine
      line="Not on Zerops: its host runs it"
      size="sm"
      title="Resources"
    />
  );
}
