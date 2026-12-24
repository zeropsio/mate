/**
 * The doors at the end of a place's line, wherever it is named, each the same quiet worded button
 * with its pop under it. Production's and a Stage's: **Sites**, its parts' tiles in its pop
 * (`PlaceSitesPop`), and **Vault** (the page's one vault drawer). On the project's page the line
 * holds its sites itself (`PlaceSiteTiles`), and the door in their place is **Domains**, the way to
 * where they are set (the owner, 12-24: "directly available in the project screen"). A Mate's, on its card on its
 * project's page (a Mate's workspace is a place too): **App on main**, the Mate's own running copy
 * of everything merged, explained in its pop (`MateMainPreview`), and its Vault. A card
 * spreads no tiles: however many parts and addresses a place has, its door's pop holds them.
 *
 * On a line (`look="line"`) the Vault is quiet and says its word where the line has the room, its
 * icon alone where it has not: the line's box is named `@container/place` by whoever draws it. At
 * a card (`look="card"`) the doors are quiet and always worded: a narrow card gives them a line of
 * their own.
 */
import { MAIN_PREVIEW_WORDS } from "@t3tools/client-runtime/zerops/mainPreview";
import { ChevronDownIcon, GlobeIcon, KeyRound } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button } from "../../ui/button";
import { LeaveDialogContext } from "../gitBrowser/GitBrowserLink";
import { Popover, PopoverPopup, PopoverTrigger } from "../../ui/popover";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { CHANGE_SITES_WORDS } from "@t3tools/client-runtime/zerops/changeSites";
import { PlacePageLink } from "../../settingsNext/SettingsSubPage";
import { PLACE_SITES_WORDS, PlaceSitesPop, usePlaceSites } from "./PlaceSites";
import { MateSites } from "./SitesPopovers";

type Look = "line" | "card";

/** A Mate whose main preview a door opens, by its Zerops project. */
export interface MateSitesDoor {
  readonly groupId: string;
  readonly mateProjectId: string;
}

/** Production or a Stage whose parts a door opens, by its HQ environment (its page's key). */
export interface PlaceSitesDoor {
  readonly groupId: string;
  readonly environmentId: string;
  /** It runs, so no tile means nobody reaches it: its door stays, and its pop adds an address. */
  readonly addressable?: boolean;
}

export const PLACE_DOOR_WORDS = {
  main: MAIN_PREVIEW_WORDS.door,
  sites: "Sites",
  domains: "Domains",
  vault: "Vault",
} as const;

/** A door's word: there where the line is wide enough, always on a card. */
const WORD: Record<Look, string> = {
  line: "hidden text-line @xl/place:inline",
  card: "text-line",
};
/** On a line its row's height is the line's: the buttons' extra height overhangs it. */
const BOX: Record<Look, string> = {
  line: "-my-1 flex shrink-0 items-center",
  card: "flex items-center justify-center gap-1",
};

/**
 * Props: `name` (the place as it is named there: `Production`, or the Mate's name); `sites` (a
 * Mate's `{ groupId, mateProjectId }`: its main preview's door, none where it serves at no
 * address); `place` (Production's or a Stage's environment: its Sites door); `vault` (opens the page's drawer on this place; `open` where the caller knows it);
 * `look` (default `line`). Draws nothing where the place has neither.
 */
export function PlaceDoors({
  name,
  sites,
  place,
  spread = false,
  vault,
  look = "line",
}: {
  readonly name: string;
  readonly sites?: MateSitesDoor | undefined;
  readonly place?: PlaceSitesDoor | undefined;
  /** The line holds the place's sites itself (`PlaceSiteTiles`): its door is their settings. */
  readonly spread?: boolean;
  readonly vault?: { readonly onOpen: () => void; readonly open?: boolean } | undefined;
  readonly look?: Look;
}) {
  const mainDoor =
    sites === undefined ? null : (
      <Door label={`${PLACE_DOOR_WORDS.main} · ${name}`}>
        {(button) => (
          <MateSites
            groupId={sites.groupId}
            mateProjectId={sites.mateProjectId}
            name={name}
            trigger={button}
          >
            <GlobeIcon aria-hidden="true" />
            <span className={WORD[look]}>{PLACE_DOOR_WORDS.main}</span>
            <ChevronDownIcon aria-hidden="true" className="size-3 shrink-0 opacity-70" />
          </MateSites>
        )}
      </Door>
    );
  const vaultDoor =
    vault === undefined ? null : (
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              aria-expanded={vault.open}
              aria-haspopup="dialog"
              aria-label={`${PLACE_DOOR_WORDS.vault} · ${name}`}
              data-zerops-place-door="vault"
              onClick={vault.onOpen}
              size="sm"
              variant="ghost"
            />
          }
        >
          <KeyRound aria-hidden="true" />
          <span className={WORD[look]}>{PLACE_DOOR_WORDS.vault}</span>
        </TooltipTrigger>
        <TooltipPopup side="top">{`${PLACE_DOOR_WORDS.vault} · ${name}`}</TooltipPopup>
      </Tooltip>
    );
  if (mainDoor === null && place === undefined && vaultDoor === null) return null;
  return (
    <span className={BOX[look]} data-zerops-place-doors="">
      {mainDoor}
      {place === undefined ? null : spread ? (
        <DomainsDoor look={look} name={name} place={place} />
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
    <Door door="sites" label={label}>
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
 * The way to a place's Domains and addresses, beside the sites its line holds: a place that runs with
 * no address to open is offered one there.
 */
function DomainsDoor({
  name,
  place,
  look,
}: {
  readonly name: string;
  readonly place: PlaceSitesDoor;
  readonly look: Look;
}) {
  const sites = usePlaceSites(place.groupId, place.environmentId);
  const none = sites === undefined || sites.changed.length === 0;
  if (none && place.addressable !== true) return null;
  const label = `${none ? PLACE_SITES_WORDS.add : CHANGE_SITES_WORDS.addressesHome} \u00b7 ${name}`;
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
        <GlobeIcon aria-hidden="true" />
        <span className={WORD[look]}>
          {none ? PLACE_SITES_WORDS.add : PLACE_DOOR_WORDS.domains}
        </span>
      </TooltipTrigger>
      <TooltipPopup side="top">{label}</TooltipPopup>
    </Tooltip>
  );
}

/** A door that opens a popover under it, named in a tooltip: the button is both things' trigger. */
function Door({
  door = "main",
  label,
  children,
}: {
  readonly door?: "main" | "sites";
  readonly label: string;
  readonly children: (button: React.ReactElement) => ReactNode;
}) {
  return (
    <Tooltip>
      {children(
        <TooltipTrigger
          render={
            <Button aria-label={label} data-zerops-place-door={door} size="sm" variant="ghost" />
          }
        />,
      )}
      <TooltipPopup side="top">{label}</TooltipPopup>
    </Tooltip>
  );
}
