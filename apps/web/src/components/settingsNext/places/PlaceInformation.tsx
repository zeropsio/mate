import {
  settingsAccess,
  type PlaceAddresses,
  type PlaceSpendRead,
  type SettingsAccessRead,
} from "@t3tools/client-runtime/data";
import { serviceDashboardUrl } from "@t3tools/client-runtime/zerops/gui";
import { formatUsd } from "@t3tools/shared/usageFormat";
import { Atom } from "effect/reactivity";
import { useEffect, useMemo, type ReactElement, type ReactNode } from "react";

import { Row } from "~/components/ui/row";
import { SectionHeader } from "~/components/ui/section";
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
import { PlaceBandColumns } from "./PlaceBandColumns";
import {
  gitRepositoryReach,
  placeGitRows,
  type PlaceResources,
  type SettingsPlaceRow,
} from "./places.logic";
import { usePlaceResources } from "./usePlaceResources";
import { usePlaceServiceSpend } from "./usePlaceServiceSpend";

export interface PlaceInformationProps {
  readonly groupId: string;
  readonly place: SettingsPlaceRow;
  /** The place's standing row (what runs there), first in its band. */
  readonly standing: ReactNode;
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
  const spend = usePlaceServiceSpend(opens ? projectId : undefined);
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
  gitAccess,
  addresses,
  addressesLink,
  onRetryAddresses,
  vault,
  resources,
  spend,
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
  /** What each of its services cost over the last 30 days (`placeSpend`). */
  readonly spend?: PlaceSpendRead | undefined;
}) {
  const git = place.git;
  return (
    <PlaceBandColumns
      end={
        resources === undefined ? undefined : (
          <PlaceResourceRows resources={resources} spend={spend} />
        )
      }
      start={
        <>
          {standing}
          {git?.kind !== "target" ? (
            <PlaceAddressRows
              addressesLink={addressesLink}
              onRetry={onRetryAddresses}
              place={place}
              read={addresses}
            />
          ) : (
            placeGitRows(git).map(({ key, branch, label, href, reachOf }) => {
              const row = {
                holdLine: true,
                line:
                  git.checkFailed === true ? (
                    <Text variant="error">CI failed</Text>
                  ) : reachOf === undefined ? undefined : (
                    gitRepositoryReach(gitAccess, reachOf)
                  ),
                size: "sm",
                title: (
                  <>
                    {branch} <Text variant="remark">{label}</Text>
                  </>
                ),
              } as const;
              return href === undefined ? (
                <Row key={key} {...row} />
              ) : (
                <Row externalHref={href} key={key} {...row} />
              );
            })
          )}
          {vault === undefined ? null : (
            <ValuesRow line={vault.line} render={vault.link} verb={vault.kind} />
          )}
        </>
      }
    />
  );
}

/**
 * Each service's resources in the rows and words of a Mate's Computer row, ↗ to it on Zerops, ending
 * with what billing says it cost over the last 30 days. Where billing refused, failed or is still
 * read, no service names a cost and the list's head names no period: never a zero.
 */
export function PlaceResourceRows({
  resources,
  spend,
}: {
  readonly resources: PlaceResources;
  readonly spend?: PlaceSpendRead | undefined;
}) {
  const costs =
    spend?.kind === "read"
      ? new Map(spend.services.map(({ serviceId, usd }) => [serviceId, usd]))
      : undefined;
  return (
    <>
      <SectionHeader
        action={
          costs === undefined ? undefined : (
            // Over the rows' costs, which stand before each row's arrow.
            <Text className="me-7" variant="label">
              Last 30 days
            </Text>
          )
        }
        className="mx-3 mt-1"
        count={resources.services.length}
        level={3}
        size="panel"
        title="Services"
      />
      {resources.services.map((service) => {
        const usd = costs?.get(service.serviceId);
        return (
          <ResourceRow
            data-place-resources={service.serviceId}
            externalHref={serviceDashboardUrl(service.serviceId)}
            key={service.serviceId}
            meta={
              usd === undefined ? undefined : (
                <span className="text-foreground tabular-nums" data-place-service-spend="">
                  {formatUsd(usd)}
                </span>
              )
            }
            title={service.hostname}
          >
            {"usage" in service ? (
              <ResourceMeters live usage={service.usage} />
            ) : (
              <ResourceMetersWaiting label={`Reading ${service.hostname}`} />
            )}
          </ResourceRow>
        );
      })}
    </>
  );
}
