/**
 * What is reached from a place wherever it is named, in one order at the end of its line: on the
 * project page's rows **Manage domains** ("Domains" on a phone) and **Vault**, each the quiet way
 * to its own page, then the one button that opens its app (`OpenApp`). A place that runs with no
 * address to open is offered its first one where Manage domains stands. A Mate's row has its Vault
 * and its app's button, never domains.
 *
 * On the overview's card (`look="line"`) the room is a card's: the Vault is its icon and opens the
 * page's one vault drawer, and the app's list ends with Manage domains. The line's box is named
 * `@container/place` by whoever draws it, so a wide one says the Vault's word. On a phone's row the
 * doors are words without icons, on a line of their own under the row's words (`PageRow.below`).
 */
import { CHANGE_SITES_WORDS } from "@t3tools/client-runtime/zerops/changeSites";
import { KeyRound, PlusIcon, SignpostIcon } from "lucide-react";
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
  /** Manage domains on a phone's row, where one line holds every door. */
  domainsShort: "Domains",
  vault: "Vault",
  add: "Add an address",
} as const;

/** A door's word: there where the line is wide enough, always on a row. */
const WORD: Record<Look, string> = {
  line: "hidden text-line @xl/place:inline",
  row: "text-line",
};
/** A door's icon: none on a phone's row, where the doors are words. */
const ICON: Record<Look, string | undefined> = {
  line: undefined,
  row: "max-sm:hidden",
};
/** Its row's height is the line's: the buttons' extra height overhangs it. */
const BOX: Record<Look, string> = {
  line: "-my-1 flex shrink-0 items-center gap-1",
  // Under a phone's row its first word stands on the words' edge, its app's button on the arrows'.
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
      {place === undefined && vault === undefined ? null : (
        <span className="flex items-center">
          {place === undefined || look === "line" ? null : (
            <DomainsDoor name={name} place={place} />
          )}
          {vault === undefined ? null : (
            <span className={cn("flex", vaultHidden && "invisible max-sm:hidden")}>
              <Vault look={look} name={name} tight={tight} vault={vault} />
            </span>
          )}
        </span>
      )}
      <span className="flex max-sm:ms-auto">
        {opens ??
          (place === undefined ? null : (
            <PlaceOpens
              environmentId={place.environmentId}
              groupId={place.groupId}
              // On a card nothing stands in a column under it: with nothing to open, no room is kept.
              keeps={look === "row"}
              manage={look === "line"}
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
        <KeyRound aria-hidden="true" className={ICON[look]} />
        <span className={WORD[look]}>{PLACE_DOOR_WORDS.vault}</span>
      </TooltipTrigger>
      <TooltipPopup side="top">{label}</TooltipPopup>
    </Tooltip>
  );
}

/**
 * The way to a place's domains, always in one spot however many they are. With no address to open,
 * a place that runs is offered its first one here; any other has no such door.
 */
function DomainsDoor({ name, place }: { readonly name: string; readonly place: PlaceSitesDoor }) {
  const sites = usePlaceSites(place.groupId, place.environmentId);
  const none = sites === undefined || sites.changed.length === 0;
  if (none && place.addressable !== true) return null;
  const label = `${none ? PLACE_DOOR_WORDS.add : CHANGE_SITES_WORDS.addressesHome} · ${name}`;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label={label}
            data-zerops-place-door="domains"
            render={
              <PlacePageLink groupId={place.groupId} place={place.environmentId} sub="addresses" />
            }
            size="sm"
            variant="ghost"
          />
        }
      >
        {none ? (
          <PlusIcon aria-hidden="true" className={ICON.row} />
        ) : (
          <SignpostIcon aria-hidden="true" className={ICON.row} />
        )}
        {none ? (
          PLACE_DOOR_WORDS.add
        ) : (
          <>
            <span className="max-sm:hidden">{CHANGE_SITES_WORDS.manage}</span>
            <span className="hidden max-sm:inline">{PLACE_DOOR_WORDS.domainsShort}</span>
          </>
        )}
      </TooltipTrigger>
      <TooltipPopup side="top">{label}</TooltipPopup>
    </Tooltip>
  );
}
