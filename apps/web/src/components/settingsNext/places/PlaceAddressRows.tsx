import type { AddressDomain, PlaceAddresses, PlaceIps } from "@t3tools/client-runtime/data";
import { offered, type AppAddress } from "@t3tools/client-runtime/zerops/appAddresses";
import { ArrowUpRightIcon, ChevronRightIcon } from "lucide-react";

import { Button, InlineButton } from "~/components/ui/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "~/components/ui/collapsible";
import { CopyButton } from "~/components/ui/copy-button";
import { Failure } from "~/components/ui/failure";
import { Loading } from "~/components/ui/loading";
import { Row } from "~/components/ui/row";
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

function platformRows(read: PlaceAddresses, zeropsOnly: boolean): ReadonlyArray<AddressRow> {
  return [
    ...read.domains.map((domain) => ({
      key: domain.domainName,
      service: [...new Set(domain.targets.map(({ serviceName }) => serviceName))].join(", "),
      host: domain.domainName,
      url: domain.url,
      open: domain.face === "live",
      face: domain.face === "live" ? "Your domain" : domainFaceWords(domain.face).word,
      domain,
    })),
    ...read.zerops.flatMap(({ serviceName, hosts }) =>
      hosts.map(({ host, url }) => ({
        key: url,
        service: serviceName,
        host,
        url,
        open: true,
        face: zeropsOnly ? undefined : "Zerops address",
      })),
    ),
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
  place,
  read,
  domain,
  onRetry,
  onAdd,
}: {
  readonly place: SettingsPlaceRow;
  readonly read?: PlaceAddresses | undefined;
  readonly domain?: string | undefined;
  readonly onRetry?: (() => void) | undefined;
  readonly onAdd?: (() => void) | undefined;
}) {
  const known = read?.state === "ready" || read === undefined;
  const zeropsOnly =
    read?.state === "ready" && read.domains.length === 0 && read.zerops.some(({ on }) => on);
  const held = heldRows(place.addresses);
  const platform = read === undefined ? [] : platformRows(read, zeropsOnly);
  const extras = held.filter(({ host }) => !platform.some((row) => row.host === host));
  const rows = [
    ...platform.map((row) => {
      const previous = held.find(({ url }) => url === row.url);
      return previous === undefined ? row : { ...row, open: row.open && previous.open };
    }),
    ...extras,
  ].sort((a, b) => Number(b.service === "web") - Number(a.service === "web"));
  const line =
    known && rows.length === 0
      ? "No public addresses yet"
      : zeropsOnly
        ? "On a Zerops address only"
        : undefined;
  return (
    <div className="min-w-0 p-1.5" data-settings-addresses="">
      <Row
        control={
          onAdd === undefined ? undefined : (
            <Button onClick={onAdd} size="sm" variant="secondary">
              Add a domain
            </Button>
          )
        }
        controlStays
        line={line === undefined ? undefined : <Text variant="remark">{line}</Text>}
        lineWraps
        size="sm"
        title={
          <Text variant="heading">
            Addresses
            {known && rows.length > 1 ? <Text variant="remark"> · {rows.length}</Text> : null}
          </Text>
        }
      />
      {rows.length > 0 ? (
        <div className="min-w-0">
          {rows.map((entry) => (
            <PlaceAddress
              entry={entry}
              ips={read?.ips}
              key={`${entry.key}/${domain === entry.host}`}
              open={domain === entry.host}
            />
          ))}
        </div>
      ) : null}
      {read?.state === "failed" ? (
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
      ) : null}
    </div>
  );
}

function PlaceAddress({
  entry,
  open,
  ips,
}: {
  readonly entry: AddressRow;
  readonly open: boolean;
  readonly ips: PlaceIps | undefined;
}) {
  const { host, url, domain, service, face } = entry;
  const needsDns = domain?.face === "dns" || domain?.face === "elsewhere";
  const records = needsDns && ips !== undefined ? recordsOf([domain], ips) : undefined;
  const name = (
    <Text title={host} truncate variant="heading">
      {host}
    </Text>
  );
  const address = (
    <Row
      control={<CopyButton label={host} value={url} />}
      controlStays
      line={
        face === undefined ? (
          service === undefined ? undefined : (
            <Text className="sm:hidden" variant="remark">
              {service}
            </Text>
          )
        ) : (
          <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 break-words">
            {service === undefined ? null : <Text variant="remark">{service} ·</Text>}
            {records === undefined ? (
              <Text variant="remark">{face}</Text>
            ) : (
              <CollapsibleTrigger
                aria-label={`DNS records for ${host}`}
                render={<InlineButton tone="plain" />}
              >
                <Text variant="remark">{face}</Text>
                <ChevronRightIcon aria-hidden="true" />
              </CollapsibleTrigger>
            )}
          </span>
        )
      }
      lineWraps
      size="sm"
      title={
        <span className="inline-flex max-w-full items-center gap-1.5">
          {entry.open ? (
            <InlineButton
              className="min-w-0 shrink"
              render={<a href={url} rel="noreferrer" target="_blank" />}
              tone="plain"
            >
              {name}
              <ArrowUpRightIcon aria-hidden="true" />
            </InlineButton>
          ) : (
            name
          )}
          {face === undefined && service !== undefined ? (
            <Text className="hidden sm:inline" truncate variant="remark">
              · {service}
            </Text>
          ) : null}
        </span>
      }
    />
  );
  if (records === undefined || domain === undefined) return address;
  return (
    <Collapsible defaultOpen={open}>
      {address}
      <CollapsiblePanel>
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 px-3 pb-3">
          <Text variant="note">
            Add these records at your domain's registrar. Mate checks them by itself.
          </Text>
          <DnsRecords {...records} found={recordsFound([domain], records.records)} />
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
}
