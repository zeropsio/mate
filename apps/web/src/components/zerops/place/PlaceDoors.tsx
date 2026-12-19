/**
 * The doors at the end of a place's line, wherever it is named: **Vault** (the page's one vault
 * drawer), on Production's and a Stage's line on an overview card and the project page, and at the
 * foot of a Mate's card on its project's page (a Mate's workspace is a place too), where
 * **Main preview** stands before it: the Mate's own running copy of everything merged, explained
 * in its pop (`MateMainPreview`). A place's own addresses are its tiles (`PlaceTiles`), never
 * a door.
 *
 * On a line (`look="line"`) the Vault is quiet and says its word where the line has the room, its
 * icon alone where it has not: the line's box is named `@container/place` by whoever draws it. At
 * a card's foot (`look="card"`) the doors are quiet and always worded: the narrowest card holds
 * both words.
 */
import { ChevronDownIcon, GlobeIcon, KeyRound } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "../../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { MateSites } from "./SitesPopovers";

type Look = "line" | "card";

/** A Mate whose main preview a door opens, by its Zerops project. */
export interface MateSitesDoor {
  readonly groupId: string;
  readonly mateProjectId: string;
}

export const PLACE_DOOR_WORDS = { main: "Main preview", vault: "Vault" } as const;

/** A door's word: there where the line is wide enough, always at a card's foot. */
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
 * address); `vault` (opens the page's drawer on this place; `open` where the caller knows it);
 * `look` (default `line`). Draws nothing where the place has neither.
 */
export function PlaceDoors({
  name,
  sites,
  vault,
  look = "line",
}: {
  readonly name: string;
  readonly sites?: MateSitesDoor | undefined;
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
  if (mainDoor === null && vaultDoor === null) return null;
  return (
    <span className={BOX[look]} data-zerops-place-doors="">
      {mainDoor}
      {vaultDoor}
    </span>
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
            <Button aria-label={label} data-zerops-place-door="main" size="sm" variant="ghost" />
          }
        />,
      )}
      <TooltipPopup side="top">{label}</TooltipPopup>
    </Tooltip>
  );
}
