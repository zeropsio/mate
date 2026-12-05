import { Link } from "@tanstack/react-router";
import { zeropsProjectUrl } from "@t3tools/client-runtime/zerops/gui";
import { ArrowUpRightIcon, ChevronRightIcon } from "lucide-react";
import { useMemo } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { List } from "~/components/ui/list";
import { Row } from "~/components/ui/row";
import { Section } from "~/components/ui/section";
import { accessBreakdown } from "~/components/zerops/place/place.logic";
import { usePlaceServiceMap } from "~/components/zerops/place/usePlaceServiceMap";
import { usePlaceAccessPeople } from "~/components/zerops/projects/ProjectPeople";
import { ProjectVaultPanel, useProjectVault } from "~/components/zerops/vault/VaultPanelContainer";
import { vaultOverview } from "~/components/zerops/vault/vaultOverview.logic";
import { vaultGroups } from "~/components/zerops/vault/vaultGroups.logic";
import { useAccountDataOptional } from "~/zerops/accountData";
import { useAddressesSheet } from "~/zerops/addressesSheet";
import { usePlaceAddresses } from "~/zerops/ownDomain";
import { useProjectRoleOffers } from "~/zerops/usePlatformCapabilities";

import { ValuesDoor, ValuesVault } from "../values/ValuesVault";
import { PlaceAddressRows } from "./PlaceAddressRows";
import type { SettingsPlaceRow } from "./places.logic";

export function PlaceInformation({
  groupId,
  place,
  detail = false,
  domain,
}: {
  readonly groupId: string;
  readonly place: SettingsPlaceRow;
  readonly detail?: boolean;
  readonly domain?: string | undefined;
}) {
  const account = useAccountDataOptional();
  const orgId = account?.orgId ?? undefined;
  const projectId = place.projectId;
  const read = usePlaceAddresses(projectId);
  const { manageAddresses } = useProjectRoleOffers(projectId);
  if (place.hidden) return null;
  const canAddDomain =
    orgId !== undefined &&
    projectId !== undefined &&
    manageAddresses &&
    read.state === "ready" &&
    read.webTargets.length > 0 &&
    (detail || (read.domains.length === 0 && read.zerops.some(({ on }) => on)));
  const addresses = (
    <PlaceAddressRows
      detail={detail}
      domain={domain}
      groupId={groupId}
      onAdd={
        canAddDomain
          ? () =>
              useAddressesSheet.getState().open({ orgId, projectId, groupId, intent: "add-domain" })
          : undefined
      }
      onRetry={account?.retry}
      place={place}
      read={projectId === undefined ? undefined : read}
    />
  );
  const values =
    orgId === undefined || projectId === undefined ? null : (
      <PlaceValues name={place.title} orgId={orgId} projectId={projectId} />
    );

  return detail ? (
    <div className="grid min-w-0 gap-4">
      {addresses}
      {values === null ? null : (
        <Card size="rows" variant="flat">
          {values}
        </Card>
      )}
      {projectId === undefined ? null : (
        <>
          <PlaceServices projectId={projectId} />
          <PlaceAccess
            groupId={groupId}
            kind={place.kind}
            name={place.title}
            projectId={projectId}
          />
        </>
      )}
    </div>
  ) : (
    <>
      {addresses}
      {values}
    </>
  );
}

function PlaceValues({
  name,
  orgId,
  projectId,
}: {
  readonly name: string;
  readonly orgId: string;
  readonly projectId: string;
}) {
  const view = useProjectVault(projectId);
  const { overview, names } = useMemo(
    () => ({
      overview: vaultOverview(view),
      names: [
        ...new Set(
          vaultGroups(view, { kind: "everything" }, "").flatMap(({ entries }) =>
            entries.map(({ value }) => value.key),
          ),
        ),
      ],
    }),
    [view],
  );
  const line =
    overview.state === "reading"
      ? "Reading values"
      : overview.state === "unreadable"
        ? "Couldn't read values"
        : [
            names.length === 0 ? "No values" : `${names.length} · ${names.join(", ")}`,
            ...overview.needs.map(({ text }) => text),
          ].join(" · ");
  return (
    <ValuesDoor line={line} name={name} title="Values">
      <ProjectVaultPanel
        actor="environment"
        body={ValuesVault}
        project={{ orgId, projectId }}
        who={{ kind: "environment", name }}
      />
    </ValuesDoor>
  );
}

function PlaceServices({ projectId }: { readonly projectId: string }) {
  const { rows } = usePlaceServiceMap(projectId);
  return (
    <Section
      action={
        <Button
          render={<a href={zeropsProjectUrl(projectId)} rel="noreferrer" target="_blank" />}
          size="sm"
          variant="secondary"
        >
          Open in Platform
          <ArrowUpRightIcon aria-hidden="true" />
        </Button>
      }
      count={rows === undefined ? undefined : `${rows.length} services`}
      level={3}
      size="panel"
      title="What runs"
    >
      {rows === undefined || rows.length === 0 ? null : (
        <Card size="rows" variant="flat">
          <List>
            {rows.map((row) => {
              const containers = row.metrics.find(({ id }) => id === "containers");
              const line = [
                row.typeShort ?? row.typeLabel,
                containers?.value === undefined
                  ? undefined
                  : `${containers.value} ${containers.label}`,
              ]
                .filter(Boolean)
                .join(" · ");
              return (
                <Row
                  key={row.service.serviceId}
                  line={line}
                  meta={row.statusLabel}
                  size="sm"
                  title={row.title}
                />
              );
            })}
          </List>
        </Card>
      )}
    </Section>
  );
}

function PlaceAccess({
  groupId,
  projectId,
  kind,
  name,
}: {
  readonly groupId: string;
  readonly projectId: string;
  readonly kind: SettingsPlaceRow["kind"];
  readonly name: string;
}) {
  const { summary } = usePlaceAccessPeople({ projectId, kind, name });
  const access = summary === null ? undefined : accessBreakdown(summary.people);
  return (
    <Card size="rows" variant="flat">
      <Row
        control={
          <Button
            render={
              <Link
                params={{ groupId }}
                search={{ setup: "access" }}
                to="/group/$groupId/settings"
              />
            }
            size="sm"
            variant="secondary"
          >
            Access
            <ChevronRightIcon aria-hidden="true" />
          </Button>
        }
        line={
          access === undefined
            ? undefined
            : [access.count, access.split].filter(Boolean).join(" · ")
        }
        lineWraps
        size="sm"
        title="Who can access this place"
      />
    </Card>
  );
}
