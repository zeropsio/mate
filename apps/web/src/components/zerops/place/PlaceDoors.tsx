/**
 * The doors at the end of a place's line, wherever it is named, each the same quiet worded button.
 * Production's and a Stage's: **Sites**, its parts' tiles in its pop (`PlaceSitesPop`), and
 * **Vault**. On the project page's rows (`look="row"`) the row holds its sites itself, under its
 * words (`PlaceSitesLine`), and the door in their place is **Manage domains** ("Domains" on a
 * phone), the way to where they are set; its Vault opens the place's vault page there, as a Mate's
 * row's opens the Mate's. Elsewhere Vault opens the page's one vault drawer.
 *
 * On a line (`look="line"`) the Vault is quiet and says its word where the line has the room, its
 * icon alone where it has not: the line's box is named `@container/place` by whoever draws it. On
 * a row the doors always say their words, and on a phone only their words.
 */
import { ChevronDownIcon, GlobeIcon, KeyRound } from "lucide-react";
import { useState, type ReactElement, type ReactNode } from "react";

import { Button } from "../../ui/button";
import { LeaveDialogContext } from "../gitBrowser/GitBrowserLink";
import { Popover, PopoverPopup, PopoverTrigger } from "../../ui/popover";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { CHANGE_SITES_WORDS } from "@t3tools/client-runtime/zerops/changeSites";
import { PlacePageLink } from "../../settingsNext/SettingsSubPage";
import { PlaceSitesPop, usePlaceSites } from "./PlaceSites";

type Look = "line" | "row";

/** Production or a Stage whose parts a door opens, by its HQ environment (its page's key). */
export interface PlaceSitesDoor {
  readonly groupId: string;
  readonly environmentId: string;
  /** It runs, so no tile means nobody reaches it: its door stays, and its pop adds an address. */
  readonly addressable?: boolean;
}

/** What Vault opens: the page's drawer on this place, or the vault's own page (`link`). */
export type VaultDoor =
  | { readonly onOpen: () => void; readonly open?: boolean }
  | { readonly link: ReactElement };

export const PLACE_DOOR_WORDS = {
  sites: "Sites",
  domains: "Manage domains",
  /** Manage domains on a phone's row, where the name's line holds both doors. */
  domainsShort: "Domains",
  vault: "Vault",
} as const;

/** A door's word: there where the line is wide enough, always on a row. */
const WORD: Record<Look, string> = {
  line: "hidden text-line @xl/place:inline",
  row: "text-line",
};
/** A door's icon: none on a phone's row, where the doors are words on the name's line. */
const ICON: Record<Look, string | undefined> = {
  line: undefined,
  row: "max-sm:hidden",
};
/** Its row's height is the line's: the buttons' extra height overhangs it. */
const BOX: Record<Look, string> = {
  line: "-my-1 flex shrink-0 items-center",
  row: "-my-1.5 flex shrink-0 items-center",
};

/**
 * Props: `name` (the place as it is named there: `Production`, or the Mate's name); `place`
 * (Production's or a Stage's environment: its Sites door, or on a row its Manage domains); `vault`
 * (`VaultDoor`); `look` (default `line`). Draws nothing where the place has neither.
 */
export function PlaceDoors({
  name,
  place,
  vault,
  look = "line",
}: {
  readonly name: string;
  readonly place?: PlaceSitesDoor | undefined;
  readonly vault?: VaultDoor | undefined;
  readonly look?: Look;
}) {
  const label = `${PLACE_DOOR_WORDS.vault} · ${name}`;
  const vaultDoor =
    vault === undefined ? null : (
      <Tooltip>
        <TooltipTrigger
          render={
            "link" in vault ? (
              <Button
                aria-label={label}
                data-zerops-place-door="vault"
                render={vault.link}
                size="sm"
                variant="ghost"
              />
            ) : (
              <Button
                aria-expanded={vault.open}
                aria-haspopup="dialog"
                aria-label={label}
                data-zerops-place-door="vault"
                onClick={vault.onOpen}
                size="sm"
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
  if (place === undefined && vaultDoor === null) return null;
  return (
    <span className={BOX[look]} data-zerops-place-doors="">
      {place === undefined ? null : look === "row" ? (
        <DomainsDoor name={name} place={place} />
      ) : (
        <SitesDoor look={look} name={name} place={place} />
      )}
      {vaultDoor}
    </span>
  );
}

/**
 * A place's Sites door: drawn once its parts are read and one opens, or it runs and could; its
 * pop holds them all.
 */
function SitesDoor({
  name,
  place,
  look,
}: {
  readonly name: string;
  readonly place: PlaceSitesDoor;
  readonly look: Look;
}) {
  const sites = usePlaceSites(place.groupId, place.environmentId);
  const [open, setOpen] = useState(false);
  const leave = () => {
    setOpen(false);
  };
  if ((sites === undefined || sites.changed.length === 0) && place.addressable !== true)
    return null;
  const label = `${PLACE_DOOR_WORDS.sites} · ${name}`;
  return (
    <Door label={label}>
      {(button) => (
        <Popover onOpenChange={setOpen} open={open}>
          <PopoverTrigger render={button}>
            <GlobeIcon aria-hidden="true" />
            <span className={WORD[look]}>{PLACE_DOOR_WORDS.sites}</span>
            <ChevronDownIcon aria-hidden="true" className="size-3 shrink-0 opacity-70" />
          </PopoverTrigger>
          <PopoverPopup
            align="end"
            aria-label={label}
            collisionPadding={8}
            padding="compact"
            side="bottom"
            sideOffset={6}
          >
            {/* A site opened beside the chat from its tiles closes it, so the panel shows. */}
            <LeaveDialogContext value={leave}>
              <PlaceSitesPop
                environmentId={place.environmentId}
                groupId={place.groupId}
                name={name}
                onLeave={leave}
                sites={sites}
              />
            </LeaveDialogContext>
          </PopoverPopup>
        </Popover>
      )}
    </Door>
  );
}

/**
 * The way to a place's Domains and addresses, where its row holds its sites: always in one spot,
 * however many they are. With none its row offers the first address in their place.
 */
function DomainsDoor({ name, place }: { readonly name: string; readonly place: PlaceSitesDoor }) {
  const sites = usePlaceSites(place.groupId, place.environmentId);
  if (sites === undefined || sites.changed.length === 0) return null;
  const label = `${CHANGE_SITES_WORDS.addressesHome} \u00b7 ${name}`;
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
        <GlobeIcon aria-hidden="true" className={ICON.row} />
        <span className="max-sm:hidden">{PLACE_DOOR_WORDS.domains}</span>
        <span className="hidden max-sm:inline">{PLACE_DOOR_WORDS.domainsShort}</span>
      </TooltipTrigger>
      <TooltipPopup side="top">{label}</TooltipPopup>
    </Tooltip>
  );
}

/** A door that opens a popover under it, named in a tooltip: the button is both things' trigger. */
function Door({
  label,
  children,
}: {
  readonly label: string;
  readonly children: (button: React.ReactElement) => ReactNode;
}) {
  return (
    <Tooltip>
      {children(
        <TooltipTrigger
          render={
            <Button aria-label={label} data-zerops-place-door="sites" size="sm" variant="ghost" />
          }
        />,
      )}
      <TooltipPopup side="top">{label}</TooltipPopup>
    </Tooltip>
  );
}
