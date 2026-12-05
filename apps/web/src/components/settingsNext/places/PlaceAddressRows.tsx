import { Link } from "@tanstack/react-router";
import type { AddressDomain, PlaceAddresses, PlaceIps } from "@t3tools/client-runtime/data";
import { offered, type AppAddress } from "@t3tools/client-runtime/zerops/appAddresses";
import { ArrowUpRightIcon, ChevronRightIcon } from "lucide-react";

import { Button, InlineButton } from "~/components/ui/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "~/components/ui/collapsible";
import { CopyButton } from "~/components/ui/copy-button";
import { EmptyState } from "~/components/ui/empty";
import { Failure } from "~/components/ui/failure";
import { List } from "~/components/ui/list";
import { Loading } from "~/components/ui/loading";
import { Row } from "~/components/ui/row";
import { Section } from "~/components/ui/section";
import { Text } from "~/components/ui/text";
import { DnsRecords } from "~/components/zerops/addresses/DnsRecords";
import {
  domainFaceWords,
  recordsFound,
  recordsOf,
} from "~/components/zerops/addresses/addresses.logic";
import type { SettingsPlaceRow } from "./places.logic";

interface AddressRow {
  readonly key: string;
  readonly service: string | undefined;
  readonly host: string;
  readonly url: string;
  readonly open: boolean;
  readonly face: string | undefined;
  readonly domain?: AddressDomain;
}

function platformRows(read: PlaceAddresses): ReadonlyArray<AddressRow> {
  const subdomains: Array<AddressRow> = read.zerops.flatMap(({ serviceName, hosts }) =>
    hosts.map(({ host, url }) => ({
      key: url,
      service: serviceName,
      host,
      url,
      open: true,
      face: "Zerops address",
    })),
  );
  return [
    ...subdomains,
    ...read.domains.map((domain) => ({
      key: domain.domainName,
      service: [...new Set(domain.targets.map(({ serviceName }) => serviceName))].join(", "),
      host: domain.domainName,
      url: domain.url,
      open: domain.face === "live",
      face: domainFaceWords(domain.face).word,
      domain,
    })),
  ];
}

function heldRows(addresses: ReadonlyArray<AppAddress>): ReadonlyArray<AddressRow> {
  return addresses.map((address) => ({
    key: address.key,
    service: address.part,
    host: address.host,
    url: address.url,
    open: offered(address),
    face: address.line.join(" · "),
  }));
}

export function PlaceAddressRows({
  groupId,
  place,
  read,
  detail = false,
  domain,
  onRetry,
  onAdd,
}: {
  readonly groupId: string;
  readonly place: SettingsPlaceRow;
  readonly read?: PlaceAddresses | undefined;
  readonly detail?: boolean;
  readonly domain?: string | undefined;
  readonly onRetry?: (() => void) | undefined;
  readonly onAdd?: (() => void) | undefined;
}) {
  const known = read?.state === "ready" || read === undefined;
  const held = heldRows(place.addresses);
  const platform = read === undefined ? [] : platformRows(read);
  const extras = held.filter(({ host }) => !platform.some((row) => row.host === host));
  const rows = [
    ...platform.map((row) => {
      const previous = held.find(({ url }) => url === row.url);
      return previous === undefined ? row : { ...row, open: row.open && previous.open };
    }),
    ...extras,
  ].sort((a, b) => Number(b.service === "web") - Number(a.service === "web"));
  const places =
    rows.length > 0 ? (
      <List>
        {rows.map((entry) => (
          <PlaceAddress
            key={`${entry.key}/${domain === entry.host}`}
            detail={detail}
            entry={entry}
            groupId={groupId}
            ips={read?.ips}
            open={domain === entry.host}
            placeId={place.id}
          />
        ))}
      </List>
    ) : null;
  const status =
    read?.state === "failed" ? (
      <Failure
        action={
          onRetry === undefined ? undefined : (
            <Button onClick={onRetry} size="sm" variant="secondary">
              Try again
            </Button>
          )
        }
        cause={`Couldn't read ${place.title}'s addresses`}
        size="line"
      />
    ) : rows.length === 0 && read?.state === "reading" ? (
      <Loading label="Reading addresses" shape="rows" />
    ) : rows.length === 0 && detail ? (
      <EmptyState size="row">No public addresses.</EmptyState>
    ) : null;
  const add =
    onAdd === undefined ? undefined : (
      <Button onClick={onAdd} size="sm" variant="secondary">
        Add a domain
      </Button>
    );

  return detail ? (
    <Section
      action={add}
      count={known ? rows.length : undefined}
      level={3}
      size="panel"
      title="Addresses"
    >
      {places}
      {status}
    </Section>
  ) : (
    <>
      {places}
      {status}
      {add === undefined ? null : (
        <Row control={add} lineWraps line="On a Zerops address only" size="sm" title="Domain" />
      )}
    </>
  );
}

function PlaceAddress({
  groupId,
  placeId,
  entry,
  detail,
  open,
  ips,
}: {
  readonly groupId: string;
  readonly placeId: string | undefined;
  readonly entry: AddressRow;
  readonly detail: boolean;
  readonly open: boolean;
  readonly ips: PlaceIps | undefined;
}) {
  const { host, url, domain } = entry;
  const needsDns = domain?.face === "dns" || domain?.face === "elsewhere";
  const records = detail && needsDns && ips !== undefined ? recordsOf([domain], ips) : undefined;
  const address = (
    <Row
      control={<CopyButton label={host} value={url} />}
      controlStays
      line={
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          {entry.service === undefined ? null : <span>{entry.service}</span>}
          {records !== undefined ? (
            <CollapsibleTrigger
              render={<InlineButton tone="plain" />}
              aria-label={`DNS records for ${host}`}
            >
              {entry.face}
              <ChevronRightIcon aria-hidden="true" />
            </CollapsibleTrigger>
          ) : !detail && needsDns && placeId !== undefined ? (
            <InlineButton
              render={
                <Link
                  params={{ groupId }}
                  search={{ setup: "places", place: placeId, domain: host }}
                  to="/group/$groupId/settings"
                />
              }
              tone="plain"
            >
              {entry.face}
              <ChevronRightIcon aria-hidden="true" />
            </InlineButton>
          ) : (
            entry.face
          )}
        </span>
      }
      lineWraps
      size="sm"
      title={
        entry.open ? (
          <InlineButton render={<a href={url} rel="noreferrer" target="_blank" />} tone="plain">
            <span className="min-w-0 break-all text-start">{host}</span>
            <ArrowUpRightIcon aria-hidden="true" />
          </InlineButton>
        ) : (
          <span className="break-all">{host}</span>
        )
      }
    />
  );
  if (records === undefined || domain === undefined) return address;
  return (
    <Collapsible defaultOpen={open}>
      {address}
      <CollapsiblePanel>
        <div className="grid gap-2 px-3 pb-3">
          <Text variant="note">
            Add these records at your domain's registrar. Mate checks them by itself.
          </Text>
          <DnsRecords {...records} found={recordsFound([domain], records.records)} />
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
}
