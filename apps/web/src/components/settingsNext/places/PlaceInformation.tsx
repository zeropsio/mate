import {
  settingsAccess,
  type PlaceAddresses,
  type SettingsAccessRead,
} from "@t3tools/client-runtime/data";
import { serviceDashboardUrl } from "@t3tools/client-runtime/zerops/gui";
import { Atom } from "effect/reactivity";
import { useEffect, useMemo, type ReactElement } from "react";

import { Row } from "~/components/ui/row";
import { Text } from "~/components/ui/text";
import { useProjectVault } from "~/components/zerops/vault/VaultPanelContainer";
import { useAccountDataOptional, useProjection } from "~/zerops/accountData";
import { useSettingsReadHost } from "~/zerops/accountSettingsReads";
import { usePlaceAddresses } from "~/zerops/usePlaceAddresses";
import { useProjectCapabilities } from "~/zerops/usePlatformCapabilities";

import { ResourceMeters, ResourceMetersWaiting, ResourceRow } from "../ResourceMeters";
import { PlacePageLink } from "../SettingsSubPage";
import { useValues } from "../values/useValues";
import { vaultCount, type ValuesPanelKind } from "../values/values.logic";
import { ValuesRow } from "../values/ValuesVault";
import { PlaceAddressRows } from "./PlaceAddressRows";
import { gitRepositoryReach, type PlaceResources, type SettingsPlaceRow } from "./places.logic";
import { usePlaceResources } from "./usePlaceResources";

export interface PlaceInformationProps {
  readonly groupId: string;
  readonly place: SettingsPlaceRow;
}

const UNREAD_ACCESS = Atom.make<SettingsAccessRead>({ projects: {}, stages: {} });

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
  const read = useProjection(settingsAccess, key, UNREAD_ACCESS);
  const host = useSettingsReadHost("access");
  useEffect(() => host?.demand(key), [host, key]);
  return <PlaceInformationRows {...props} gitAccess={read.stages[stageId]} />;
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
  // the place's key in their URL (`placeKey`).
  const { read: opens } = useProjectCapabilities(projectId);
  const vault = useProjectVault(opens ? projectId : null);
  const values = useValues(opens ? { orgId, projectId } : null, vault);
  const resources = usePlaceResources(opens ? projectId : undefined);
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
  gitAccess,
  addresses,
  addressesLink,
  onRetryAddresses,
  vault,
  resources,
}: PlaceInformationProps & {
  readonly gitAccess?: SettingsAccessRead["stages"][string];
  readonly addresses?: PlaceAddresses | undefined;
  readonly addressesLink?: ((domain?: string) => ReactElement) | undefined;
  readonly onRetryAddresses?: (() => void) | undefined;
  readonly vault?:
    | {
        readonly kind: ValuesPanelKind;
        readonly line: string;
        readonly link: ReactElement;
      }
    | undefined;
  /** Its services' CPU, RAM and Disk, where its project is read (`placeResources`). */
  readonly resources?: PlaceResources | undefined;
}) {
  const git = place.git;
  const gitPlace = git?.kind === "target";
  return (
    <>
      {git === undefined ? null : git.links.length === 0 ? (
        <Row
          holdLine
          line={git.checkFailed === true ? <Text variant="error">CI failed</Text> : undefined}
          size="sm"
          title={<BranchName branch={git.branch} />}
        />
      ) : (
        git.links.map(({ repo, href }) => (
          <Row
            externalHref={href}
            holdLine
            key={repo}
            line={
              git.checkFailed === true ? (
                <Text variant="error">CI failed</Text>
              ) : gitPlace ? (
                gitRepositoryReach(gitAccess, repo)
              ) : undefined
            }
            size="sm"
            title={
              gitPlace ? (
                repo
              ) : (
                <BranchName branch={git.branch} repo={git.links.length === 1 ? undefined : repo} />
              )
            }
          />
        ))
      )}
      {gitPlace ? null : (
        <PlaceAddressRows
          addressesLink={addressesLink}
          onRetry={onRetryAddresses}
          place={place}
          read={addresses}
        />
      )}
      {vault === undefined ? null : (
        <ValuesRow line={vault.line} render={vault.link} verb={vault.kind} />
      )}
      {resources === undefined ? null : <PlaceResourceRows resources={resources} />}
    </>
  );
}

/** Each service's resources in the rows and words of a Mate's Computer row, ↗ to it on Zerops. */
export function PlaceResourceRows({ resources }: { readonly resources: PlaceResources }) {
  return resources.services.map((service) => (
    <ResourceRow
      data-place-resources={service.serviceId}
      externalHref={serviceDashboardUrl(service.serviceId)}
      key={service.serviceId}
      title={service.hostname}
    >
      {"usage" in service ? (
        <ResourceMeters live usage={service.usage} />
      ) : (
        <ResourceMetersWaiting label={`Reading ${service.hostname}`} />
      )}
    </ResourceRow>
  ));
}

function BranchName({
  branch,
  repo,
}: {
  readonly branch: string;
  readonly repo?: string | undefined;
}) {
  return (
    <>
      {branch} <Text variant="remark">{repo ?? "branch"}</Text>
    </>
  );
}
