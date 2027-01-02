/**
 * What is reached from a place wherever it is named, the same two in one order at the end of its
 * line: **Vault**, the quiet way to its own page, then the one button that opens its app
 * (`OpenApp`), whose list of addresses ends with Manage domains. A project page's row that runs with
 * no address to open is offered its first one where that button stands. A Mate's row has its Vault
 * and its app's button, never domains.
 *
 * On the overview's card (`look="line"`) the room is a card's: the Vault is its icon and opens the
 * page's one vault drawer. The line's box is named
 * `@container/place` by whoever draws it, so a wide one says the Vault's word. On a phone's row the
 * doors stand on a line of their own under the row's words (`PageRow.below`).
 */
import { KeyRound, PlusIcon } from "lucide-react";
import type { ReactElement, ReactNode } from "react";

import { useIsMobile } from "~/hooks/useMediaQuery";
import { cn } from "~/lib/utils";

import { PlacePageLink } from "../../settingsNext/SettingsSubPage";
import { Button } from "../../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { PlaceOpens, usePlaceSites } from "./PlaceSites";

type Look = "line" | "row";

/** Production or a Stage, by its HQ environment (its page's key), once something is deployed there. */
export interface PlaceSitesDoor {
  readonly groupId: string;
  readonly environmentId: string;
  /** It runs with no address known: nobody reaches it until it is given one. */
  readonly addressable?: boolean;
}

/** What Vault opens: the page's drawer on this place, or the vault's own page (`link`). */
export type VaultDoor =
  | { readonly onOpen: () => void; readonly open?: boolean }
  | { readonly link: ReactElement };

export const PLACE_DOOR_WORDS = {
  vault: "Vault",
  add: "Add an address",
} as const;

/** A door's word: there where the line is wide enough, always on a row. */
const WORD: Record<Look, string> = {
  line: "hidden text-line @xl/place:inline",
  row: "",
};
/** Its row's height is the line's: the buttons' extra height overhangs it. */
const BOX: Record<Look, string> = {
  line: "-my-1 flex shrink-0 items-center gap-1",
  // Under a phone's row its first sign stands on the words' edge, its app's button on the arrows'.
  row: "-my-1.5 flex shrink-0 items-center gap-2 max-sm:-ms-3.5 max-sm:my-0 max-sm:pe-2.5",
};

/**
 * Props: `name` (the place as it is named there: `Production`, or the Mate's name); `place`
 * (Production's or a Stage's environment: its domains and its app); `vault` (`VaultDoor`);
 * `vaultHidden` (a colleague's Mate: its Vault's room without it, so the column stands);
 * `opens` (the app's button where it is not the place's own: a Mate's); `look` (default `line`).
 */
export function PlaceDoors({
  name,
  place,
  vault,
  vaultHidden = false,
  opens,
  look = "line",
}: {
  readonly name: string;
  readonly place?: PlaceSitesDoor | undefined;
  readonly vault?: VaultDoor | undefined;
  readonly vaultHidden?: boolean;
  readonly opens?: ReactNode;
  readonly look?: Look;
}) {
  const phone = useIsMobile();
  // A card's line on a phone also holds the name and the version.
  const tight = phone && look === "line";
  if (place === undefined && vault === undefined && opens === undefined) return null;
  return (
    <span className={BOX[look]} data-zerops-place-doors="">
      {vault === undefined ? null : (
        <span className={cn("flex", vaultHidden && "invisible max-sm:hidden")}>
          <Vault look={look} name={name} tight={tight} vault={vault} />
        </span>
      )}
      <span className="flex max-sm:ms-auto">
        {opens ??
          (place === undefined ? null : look === "row" ? (
            <RowOpensApp name={name} place={place} />
          ) : (
            // On a card nothing stands in a column under it: with nothing to open, no room is kept.
            <PlaceOpens
              environmentId={place.environmentId}
              groupId={place.groupId}
              manage
              size={tight ? "tight" : "row"}
            />
          ))}
      </span>
    </span>
  );
}

function Vault({
  name,
  vault,
  look,
  tight,
}: {
  readonly name: string;
  readonly vault: VaultDoor;
  readonly look: Look;
  readonly tight: boolean;
}) {
  const size = tight ? "icon-xs" : "sm";
  const label = `${PLACE_DOOR_WORDS.vault} · ${name}`;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          "link" in vault ? (
            <Button
              aria-label={label}
              data-zerops-place-door="vault"
              render={vault.link}
              size={size}
              variant="ghost"
            />
          ) : (
            <Button
              aria-expanded={vault.open}
              aria-haspopup="dialog"
              aria-label={label}
              data-zerops-place-door="vault"
              onClick={vault.onOpen}
              size={size}
              variant="ghost"
            />
          )
        }
      >
        <KeyRound aria-hidden="true" />
        <span className={WORD[look]}>{PLACE_DOOR_WORDS.vault}</span>
      </TooltipTrigger>
      <TooltipPopup side="top">{label}</TooltipPopup>
    </Tooltip>
  );
}

/** A row's place opens its app; one that runs with no address to open is offered its first there. */
function RowOpensApp({ name, place }: { readonly name: string; readonly place: PlaceSitesDoor }) {
  const sites = usePlaceSites(place.groupId, place.environmentId);
  const none = sites === undefined || sites.changed.length === 0;
  if (!none || place.addressable !== true)
    return <PlaceOpens environmentId={place.environmentId} groupId={place.groupId} keeps manage />;
  return (
    <Button
      aria-label={`${PLACE_DOOR_WORDS.add} · ${name}`}
      data-zerops-place-door="address"
      render={<PlacePageLink groupId={place.groupId} place={place.environmentId} sub="addresses" />}
      size="sm"
      variant="secondary"
    >
      <PlusIcon aria-hidden="true" />
      {PLACE_DOOR_WORDS.add}
    </Button>
  );
}
