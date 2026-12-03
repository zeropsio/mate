/** Sites and Vault on an overview place line or at the foot of a Mate card. */
import { ChevronDownIcon, GlobeIcon, KeyRound } from "lucide-react";
import type { ReactNode } from "react";

import { useProjectSitesOfGroup } from "~/components/zerops/projectPartsShown";

import { Button } from "../../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { MateSites, PlaceSites } from "../SidebarProjectSites";
import type { MateSitesDoor, PlaceSitesDoor } from "./placeDoors.logic";

type Look = "line" | "card";

/** The line shows words when there is room. The card's foot always has room. */
const WORD: Record<Look, string> = {
  line: "hidden text-line @xl/place:inline",
  card: "text-line",
};
/** What only a worded door carries: the mark that it opens a list under it. */
const MARK: Record<Look, string> = {
  line: "hidden size-3 shrink-0 opacity-70 @xl/place:inline",
  card: "size-3 shrink-0 opacity-70",
};
/** On a line its row's height is the line's: the buttons' extra height overhangs it. */
const BOX: Record<Look, string> = {
  line: "-my-1 flex shrink-0 items-center",
  card: "flex items-center justify-center gap-1",
};

export function PlaceDoors({
  name,
  sites,
  vault,
  look = "line",
}: {
  readonly name: string;
  readonly sites?: PlaceSitesDoor | MateSitesDoor | undefined;
  readonly vault?: { readonly onOpen: () => void } | undefined;
  readonly look?: Look;
}) {
  const drawn = useProjectSitesOfGroup(sites?.groupId);
  const sitesDoor =
    sites === undefined || drawn === undefined ? null : (
      <Door label={`Sites · ${name}`}>
        {(button) => {
          const said = (
            <>
              <GlobeIcon aria-hidden="true" />
              <span className={WORD[look]}>Sites</span>
              <ChevronDownIcon aria-hidden="true" className={MARK[look]} />
            </>
          );
          return "mateProjectId" in sites ? (
            <MateSites
              mateProjectId={sites.mateProjectId}
              name={name}
              sites={drawn}
              trigger={button}
            >
              {said}
            </MateSites>
          ) : (
            <PlaceSites name={name} place={sites} sites={drawn} trigger={button}>
              {said}
            </PlaceSites>
          );
        }}
      </Door>
    );
  const vaultDoor =
    vault === undefined ? null : (
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              aria-haspopup="dialog"
              aria-label={`Vault · ${name}`}
              data-zerops-place-door="vault"
              onClick={vault.onOpen}
              size="sm"
              variant="ghost"
            />
          }
        >
          <KeyRound aria-hidden="true" />
          <span className={WORD[look]}>Vault</span>
        </TooltipTrigger>
        <TooltipPopup side="top">{`Vault · ${name}`}</TooltipPopup>
      </Tooltip>
    );
  if (sitesDoor === null && vaultDoor === null) return null;
  return (
    <span className={BOX[look]} data-zerops-place-doors="">
      {sitesDoor}
      {vaultDoor}
    </span>
  );
}

/**
 * Whether a place line's Sites door is drawn (`PlaceDoors` with `sites`): the line then leaves its
 * address to the door. Where the menu has not drawn the project there is no door, and the line
 * keeps its address: it is the only way there.
 */
export function usePlaceSitesDrawn(groupId: string): boolean {
  return useProjectSitesOfGroup(groupId) !== undefined;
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
