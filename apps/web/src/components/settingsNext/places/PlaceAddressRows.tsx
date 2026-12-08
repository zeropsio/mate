import type { PlaceAddresses } from "@t3tools/client-runtime/data";
import { ChevronRightIcon } from "lucide-react";

import { Button } from "~/components/ui/button";
import { Failure } from "~/components/ui/failure";
import { Loading } from "~/components/ui/loading";
import { Row } from "~/components/ui/row";
import { Text } from "~/components/ui/text";

import { placeAddressRows, placeAddressSummary, type SettingsPlaceRow } from "./places.logic";

export function PlaceAddressRows({
  place,
  read,
  onRetry,
  onOpenAddresses,
}: {
  readonly place: SettingsPlaceRow;
  readonly read?: PlaceAddresses | undefined;
  readonly onRetry?: (() => void) | undefined;
  readonly onOpenAddresses?: ((domain?: string) => void) | undefined;
}) {
  const rows = placeAddressRows(
    read?.addresses ?? place.doors ?? [],
    read?.domains ?? [],
    place.answering,
    onOpenAddresses !== undefined,
  );
  const failed = read?.state === "failed";
  const retry =
    onRetry === undefined ? undefined : (
      <Button onClick={onRetry} size="sm" variant="secondary">
        Try again
      </Button>
    );
  return (
    <div className="min-w-0" data-settings-addresses="">
      <div className={failed ? "opacity-65" : undefined}>
        {rows.map(({ key, host, line, door }) => {
          const row = {
            holdLine: true,
            line: line || undefined,
            size: "sm",
            title: host,
          } as const;
          if (door?.kind === "site") return <Row {...row} externalHref={door.url} key={key} />;
          if (door?.kind === "dns")
            return (
              <Row
                {...row}
                key={key}
                meta={<ChevronRightIcon aria-hidden="true" className="size-4" />}
                pressable
                render={
                  <button
                    aria-haspopup="dialog"
                    onClick={() => onOpenAddresses?.(door.host)}
                    type="button"
                  />
                }
              />
            );
          return <Row {...row} key={key} />;
        })}
      </div>
      {failed ? (
        <Row
          control={retry}
          controlStays
          holdLine
          line={
            rows.length === 0 ? undefined : <Text variant="error">Couldn't read the addresses</Text>
          }
          size="sm"
          title={
            rows.length === 0 ? (
              <Failure cause={`Couldn't read ${place.title}'s addresses`} size="line" />
            ) : (
              "Domains and ports"
            )
          }
        />
      ) : read?.state === "reading" && rows.length === 0 ? (
        <Loading className="mx-3 my-2.5" count={2} label="Reading addresses" shape="rows" />
      ) : read !== undefined && onOpenAddresses !== undefined ? (
        <Row
          holdLine
          line={placeAddressSummary(place.kind, read)}
          meta={<ChevronRightIcon aria-hidden="true" className="size-4" />}
          pressable
          render={<button aria-haspopup="dialog" onClick={() => onOpenAddresses()} type="button" />}
          size="sm"
          title="Domains and ports"
        />
      ) : null}
    </div>
  );
}
