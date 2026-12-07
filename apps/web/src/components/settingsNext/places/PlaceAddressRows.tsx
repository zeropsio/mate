import type { AddressDomain, PlaceAddresses } from "@t3tools/client-runtime/data";
import { offered, type AppAddress } from "@t3tools/client-runtime/zerops/appAddresses";
import { ChevronRightIcon } from "lucide-react";

import { Button } from "~/components/ui/button";
import { Dot } from "~/components/ui/dot";
import { Failure } from "~/components/ui/failure";
import { Loading } from "~/components/ui/loading";
import { Row } from "~/components/ui/row";
import { AddressHostRow } from "~/components/zerops/addresses/AddressesSheetBits";
import { domainFaceWords } from "~/components/zerops/addresses/addresses.logic";
import { placeAddressSummary, type SettingsPlaceRow } from "./places.logic";

interface AddressRow {
  readonly key: string;
  readonly service: string | undefined;
  readonly host: string;
  readonly url: string;
  readonly open: boolean;
  readonly face?: string;
  readonly domain?: AddressDomain;
}

function platformRows(read: PlaceAddresses): ReadonlyArray<AddressRow> {
  return [
    ...read.domains.map((domain) => ({
      key: domain.domainName,
      service: [...new Set(domain.targets.map(({ serviceName }) => serviceName))].join(", "),
      host: domain.domainName,
      url: domain.url,
      open: domain.face === "live",
      domain,
    })),
    ...read.zerops.flatMap(({ serviceName, hosts }) =>
      hosts.map(({ host, url }) => ({
        key: url,
        service: serviceName,
        host,
        url,
        open: true,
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
  onRetry,
  onOpen,
}: {
  readonly place: SettingsPlaceRow;
  readonly read?: PlaceAddresses | undefined;
  readonly onRetry?: (() => void) | undefined;
  readonly onOpen?: ((domain?: string) => void) | undefined;
}) {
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
  return (
    <div className="min-w-0 p-1.5" data-settings-addresses="">
      {rows.map(({ domain, face, host, key, open, service, url }) => {
        const standing =
          domain === undefined || domain.face === "live" ? undefined : domainFaceWords(domain.face);
        return (
          <AddressHostRow
            host={host}
            key={key}
            line={
              standing === undefined ? (
                open ? (
                  service
                ) : (
                  face || service
                )
              ) : (
                <span className="inline-flex items-center gap-1.5">
                  <Dot size="sm" tone={standing.tone === "fail" ? "danger" : "warning"} />
                  {standing.word}
                </span>
              )
            }
            onOpen={onOpen !== undefined && standing !== undefined ? () => onOpen(host) : undefined}
            url={open ? url : undefined}
          />
        );
      })}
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
      {read === undefined || onOpen === undefined ? null : (
        <Row
          holdLine
          data-settings-domains-and-ports=""
          line={placeAddressSummary(place.kind, read)}
          meta={<ChevronRightIcon aria-hidden="true" className="size-4" />}
          pressable
          render={<button aria-haspopup="dialog" onClick={() => onOpen()} type="button" />}
          size="sm"
          title="Domains and ports"
        />
      )}
    </div>
  );
}
