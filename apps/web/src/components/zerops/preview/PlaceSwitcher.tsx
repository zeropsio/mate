import type { AppAddress } from "@t3tools/client-runtime/zerops";
import { ChevronDownIcon } from "lucide-react";
import type { CSSProperties } from "react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Dot } from "~/components/ui/dot";
import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "~/components/ui/menu";
import { Text } from "~/components/ui/text";
import type { ZeropsMateIdentity } from "~/zerops/mateIdentities";
import { useHqProjectPerson } from "~/zerops/useZeropsMateOwners";

import { MateFace } from "../primitives";
import { PLACE_COLOR } from "../work/phaseLook";
import { placeSwitcherView, previewAddressDetails } from "./preview.logic";

type PlaceMate = Pick<ZeropsMateIdentity, "tint" | "shape" | "automated">;

export function PlaceSwitcher({
  addresses,
  currentHost,
  mateOf,
  onPlace,
}: {
  readonly addresses: ReadonlyArray<AppAddress>;
  readonly currentHost?: string | undefined;
  readonly mateOf?: ((projectId: string) => PlaceMate | undefined) | undefined;
  readonly onPlace: (address: AppAddress) => void;
}) {
  const places = placeSwitcherView(addresses, currentHost);
  if (places.length === 0) return null;

  return (
    <div aria-label="Places" className="flex h-full shrink-0 items-center gap-0.5" role="group">
      {places.map((place) => {
        const color = PLACE_COLOR[place.place];
        const label = (
          <>
            <Dot size="sm" style={{ color }} tone="current" />
            <span className={place.current ? undefined : "@max-6xl/preview:hidden"}>
              {place.title}
            </span>
          </>
        );
        if (place.kind === "label") {
          return (
            <Text
              className="inline-flex items-center gap-1.5 px-2"
              key={place.place}
              variant="meta"
            >
              {label}
            </Text>
          );
        }

        const control = {
          "aria-current": place.current ? "location" : undefined,
          "aria-label":
            place.kind === "menu" ? `${place.title}, ${place.rows.length} places` : place.title,
          "data-preview-place": place.place,
          size: "xs",
          title: place.title,
          variant: "ghost-muted",
        } as const;
        return (
          <div
            className="relative flex h-full items-center data-current:after:absolute data-current:after:inset-x-2 data-current:after:bottom-0 data-current:after:h-0.5 data-current:after:bg-(--place-color)"
            data-current={place.current ? "" : undefined}
            key={place.place}
            style={{ "--place-color": color } as CSSProperties}
          >
            {place.kind === "choice" ? (
              <Button
                {...control}
                onClick={place.current ? undefined : () => onPlace(place.address)}
              >
                {label}
              </Button>
            ) : (
              <Menu>
                <MenuTrigger render={<Button {...control} />}>
                  {label}
                  <Badge count>{place.rows.length}</Badge>
                  <ChevronDownIcon aria-hidden="true" />
                </MenuTrigger>
                <MenuPopup align="start" width="lg">
                  <MenuRadioGroup value={place.selected?.host ?? ""}>
                    {place.rows.map((address) => (
                      <MenuRadioItem
                        key={address.key}
                        onClick={
                          place.selected?.host === address.host ? undefined : () => onPlace(address)
                        }
                        title={address.host}
                        value={address.host}
                        variant="check"
                      >
                        <PlaceMenuLine
                          address={address}
                          mate={
                            address.mate === undefined
                              ? undefined
                              : mateOf?.(address.mate.projectId)
                          }
                        />
                      </MenuRadioItem>
                    ))}
                  </MenuRadioGroup>
                </MenuPopup>
              </Menu>
            )}
          </div>
        );
      })}
    </div>
  );
}

function PlaceMenuLine({
  address,
  mate,
}: {
  readonly address: AppAddress;
  readonly mate: PlaceMate | undefined;
}) {
  const person = useHqProjectPerson(address.mate?.projectId ?? "");
  const { title } = previewAddressDetails(address);
  const whose = person?.mine
    ? "yours"
    : mate?.automated
      ? "automated"
      : person?.owner === null || person?.owner === undefined
        ? address.mate?.name
        : `${person.owner.called}’s ${address.mate?.name}`;
  return (
    <span className="flex min-w-0 items-center gap-2">
      {mate === undefined ? null : (
        <MateFace shape={mate.shape} size={20} state="idle" tint={mate.tint} />
      )}
      <Text title={title} truncate variant="label">
        {title ?? address.host}
      </Text>
      {address.change === undefined ? null : (
        <Text className="shrink-0" variant="meta">
          #{address.change.number}
        </Text>
      )}
      {whose === undefined ? null : (
        <Text className="max-w-28 shrink-0" title={whose} truncate variant="meta">
          {whose}
        </Text>
      )}
    </span>
  );
}
