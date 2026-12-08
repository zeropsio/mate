import type { PlaceAddresses } from "@t3tools/client-runtime/data";
import { ArrowUpRightIcon } from "lucide-react";
import type { ReactElement } from "react";

import { Button, InlineButton } from "~/components/ui/button";
import { Dot } from "~/components/ui/dot";
import { Skeleton } from "~/components/ui/skeleton";
import { Text } from "~/components/ui/text";
import type { FaceTone } from "~/components/zerops/addresses/addresses.logic";

import type { ValuesPanelKind } from "../values/values.logic";
import { placeFirstAddresses, type SettingsPlaceRow } from "./places.logic";

const DOT_TONE: Readonly<Record<FaceTone, "success" | "warning" | "info" | "danger">> = {
  ok: "success",
  warn: "warning",
  busy: "info",
  fail: "danger",
};

/** A place's Vault as its band offers it: how many values, opening its Vault page. */
export interface PlaceVaultDoor {
  readonly kind: ValuesPanelKind;
  readonly line: string;
  readonly link: ReactElement;
}

/**
 * A place's one address on its band, its own domain first, with how far it is where it does not
 * answer yet, then its Addresses page (`All n addresses`) and its Vault on the same line. A live
 * address opens its site while its service answers; a domain still waiting for its records opens
 * them on the Addresses page. The rest of its addresses are one click away on that page.
 */
export function PlaceAddressLine({
  place,
  read,
  onRetry,
  addressesLink,
  vault,
}: {
  readonly place: SettingsPlaceRow;
  readonly read?: PlaceAddresses | undefined;
  readonly onRetry?: (() => void) | undefined;
  /** The link to the place's Addresses page, on one domain's details when it names one. */
  readonly addressesLink?: ((domain?: string) => ReactElement) | undefined;
  readonly vault?: PlaceVaultDoor | undefined;
}) {
  const { shown, more } = placeFirstAddresses(place, read, addressesLink !== undefined);
  const [first] = shown;
  const count = shown.length + more;
  const failed = read?.state === "failed";
  const reading = read?.state === "reading" && first === undefined;
  if (first === undefined && !failed && !reading && addressesLink === undefined && !vault)
    return null;
  return (
    <div
      className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 px-2.5 py-1"
      data-settings-addresses=""
    >
      <span
        className="flex min-w-0 flex-1 basis-60 items-center gap-2 text-body"
        data-place-address=""
      >
        {failed ? (
          <>
            <Text truncate variant="error">
              Couldn't read {place.title}'s addresses
            </Text>
            {onRetry === undefined ? null : (
              <InlineButton onClick={onRetry}>Try again</InlineButton>
            )}
          </>
        ) : reading ? (
          <Skeleton aria-label="Reading addresses" className="h-3 w-48" />
        ) : first === undefined ? null : (
          <AddressHost addressesLink={addressesLink} address={first} />
        )}
      </span>
      <span className="flex shrink-0 items-center gap-0.5">
        {addressesLink === undefined ? null : (
          <Button data-place-addresses="" render={addressesLink()} size="xs" variant="ghost-muted">
            {count > 1 ? `All ${count} addresses` : "Addresses"}
          </Button>
        )}
        {vault === undefined ? null : vault.kind === "pending" ? (
          <Text className="px-2" variant="meta">
            Vault · {vault.line}
          </Text>
        ) : (
          <Button data-place-vault="" render={vault.link} size="xs" variant="ghost-muted">
            Vault · {vault.line}
          </Button>
        )}
      </span>
    </div>
  );
}

function AddressHost({
  address: { host, face, door },
  addressesLink,
}: {
  readonly address: ReturnType<typeof placeFirstAddresses>["shown"][number];
  readonly addressesLink: ((domain?: string) => ReactElement) | undefined;
}) {
  const state =
    face === undefined ? null : (
      <Text className="flex shrink-0 items-center gap-1.5" variant="meta">
        <Dot size="sm" tone={DOT_TONE[face.tone]} />
        {face.word}
      </Text>
    );
  if (door?.kind === "site")
    return (
      <InlineButton
        className="min-w-0"
        render={<a href={door.url} rel="noopener noreferrer" target="_blank" />}
        tone="plain"
      >
        <span className="truncate">{host}</span>
        <ArrowUpRightIcon aria-hidden="true" className="text-muted-foreground" />
      </InlineButton>
    );
  if (door?.kind === "dns" && addressesLink !== undefined)
    return (
      <>
        <InlineButton className="min-w-0" render={addressesLink(door.host)} tone="plain">
          <span className="truncate">{host}</span>
        </InlineButton>
        {state}
      </>
    );
  return (
    <>
      <span className="min-w-0 truncate text-body text-foreground">{host}</span>
      {state}
    </>
  );
}
