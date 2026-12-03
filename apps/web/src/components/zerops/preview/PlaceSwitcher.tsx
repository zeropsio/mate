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
import { placeSwitcherView, previewAddressDetails } from "./preview.logic";

type PlaceMate = Pick<ZeropsMateIdentity, "tint" | "shape" | "automated">;

interface PlaceLabel {
  readonly place: AppAddress["place"];
  readonly title: string;
}

interface PlaceChoices {
  readonly groups: ReadonlyArray<PlaceLabel & { readonly rows: ReadonlyArray<AppAddress> }>;
  readonly currentHost?: string | undefined;
  readonly mateOf?: ((projectId: string) => PlaceMate | undefined) | undefined;
  readonly onPlace: (address: AppAddress) => void;
  readonly list?: boolean;
}

const PLACE_COLOR = {
  production: "var(--color-status-ok)",
  stage: "var(--color-status-busy)",
  preview: "var(--zerops-mate-tint-violet)",
  draft: "var(--color-status-attention)",
} as const;

export function PlaceSwitcher({
  addresses,
  currentHost,
  mateOf,
  narrow,
  onPlace,
}: {
  readonly addresses: ReadonlyArray<AppAddress>;
  readonly narrow: boolean;
} & Pick<PlaceChoices, "currentHost" | "mateOf" | "onPlace">) {
  const view = placeSwitcherView(addresses, currentHost, narrow);
  if (view.kind === "empty") return null;
  if (view.kind === "label") {
    return (
      <Text className="inline-flex shrink-0 items-center gap-1.5 px-2" variant="meta">
        <PlaceMark phase={view} />
      </Text>
    );
  }
  if (view.kind === "list") {
    return (
      <Menu>
        <MenuTrigger
          aria-current={view.current === undefined ? undefined : "location"}
          aria-label={view.current === undefined ? "Places" : `${view.current.title}, switch place`}
          render={<Button size="xs" variant="ghost-muted" />}
        >
          {view.current === undefined ? "Places" : <PlaceMark phase={view.current} />}
          <ChevronDownIcon aria-hidden="true" />
        </MenuTrigger>
        <PlaceOptions
          groups={view.places}
          currentHost={currentHost}
          mateOf={mateOf}
          onPlace={onPlace}
          list
        />
      </Menu>
    );
  }

  return (
    <div aria-label="Places" className="flex h-full shrink-0 items-center gap-0.5" role="group">
      {view.places.map((place) => {
        const current = place.selected !== undefined;
        const color = PLACE_COLOR[place.place];
        const label = <PlaceMark phase={place} compact={!current} />;
        const control = {
          "aria-current": current ? "location" : undefined,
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
            data-current={current ? "" : undefined}
            key={place.place}
            style={{ "--place-color": color } as CSSProperties}
          >
            {place.kind === "choice" ? (
              <Button {...control} onClick={current ? undefined : () => onPlace(place.address)}>
                {label}
              </Button>
            ) : (
              <Menu>
                <MenuTrigger render={<Button {...control} />}>
                  {label}
                  <Badge count>{place.rows.length}</Badge>
                  <ChevronDownIcon aria-hidden="true" />
                </MenuTrigger>
                <PlaceOptions
                  groups={[place]}
                  currentHost={currentHost}
                  mateOf={mateOf}
                  onPlace={onPlace}
                />
              </Menu>
            )}
          </div>
        );
      })}
    </div>
  );
}

function PlaceMark({ phase, compact }: { readonly phase: PlaceLabel; readonly compact?: boolean }) {
  return (
    <>
      <Dot size="sm" style={{ color: PLACE_COLOR[phase.place] }} tone="current" />
      <span className={compact ? "@max-6xl/preview:hidden" : undefined}>{phase.title}</span>
    </>
  );
}

function PlaceOptions({ groups, currentHost, mateOf, onPlace, list }: PlaceChoices) {
  return (
    <MenuPopup align="start" width={list ? "md" : "lg"}>
      <MenuRadioGroup value={currentHost ?? ""}>
        {groups.flatMap((group) =>
          group.rows.map((address) => (
            <MenuRadioItem
              key={address.key}
              onClick={currentHost === address.host ? undefined : () => onPlace(address)}
              title={address.host}
              value={address.host}
              variant="check"
            >
              <PlaceMenuLine
                address={address}
                mate={address.mate === undefined ? undefined : mateOf?.(address.mate.projectId)}
                phase={list ? group : undefined}
              />
            </MenuRadioItem>
          )),
        )}
      </MenuRadioGroup>
    </MenuPopup>
  );
}

function PlaceMenuLine({
  address,
  mate,
  phase,
}: {
  readonly address: AppAddress;
  readonly mate: PlaceMate | undefined;
  readonly phase: PlaceLabel | undefined;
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
      {phase !== undefined ? (
        <Text className="inline-flex shrink-0 items-center gap-1.5" variant="label">
          <PlaceMark phase={phase} />
        </Text>
      ) : mate === undefined ? null : (
        <MateFace shape={mate.shape} size={20} state="idle" tint={mate.tint} />
      )}
      <Text title={title} truncate variant={phase === undefined ? "label" : "meta"}>
        {title ?? address.host}
      </Text>
      {address.change === undefined ? null : (
        <Text className="shrink-0" variant="meta">
          #{address.change.number}
        </Text>
      )}
      {whose === undefined || phase !== undefined ? null : (
        <Text className="max-w-28 shrink-0" title={whose} truncate variant="meta">
          {whose}
        </Text>
      )}
    </span>
  );
}
