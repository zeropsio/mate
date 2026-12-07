/**
 * A place's Vault door, the same wherever a place is named — at the end of its line on an overview
 * card, in its own page's header, and at the foot of a Mate's card (a Mate's workspace is a place
 * too). Its addresses are listed where the place stands (the project's Overview, Places) and open
 * as a page there; no door opens a popover of places.
 *
 * On a line (`look="line"`) it is quiet and says its word where the line has the room, its icon
 * alone where it has not: the line's box is named `@container/place` by whoever draws it. In a
 * page's header (`look="page"`) it is the header's own button, always worded. At a card's foot
 * (`look="card"`) it is quiet and always worded.
 */
import { KeyRound } from "lucide-react";

import { Button } from "../../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";

type Look = "line" | "page" | "card";

/** A door's word: there where the line is wide enough, always on a page's header. */
const WORD: Record<Look, string> = {
  line: "hidden text-line @xl/place:inline",
  page: "",
  card: "text-line",
};
const VARIANT = {
  line: "ghost",
  page: "secondary",
  card: "ghost",
} as const;
/** On a line its row's height is the line's: the button's extra height overhangs it. */
const BOX: Record<Look, string> = {
  line: "-my-1 flex shrink-0 items-center",
  page: "flex items-center gap-2",
  card: "flex items-center justify-center gap-1",
};

/**
 * Props: `name` (the place as it is named there: `Production`, or the Mate's name); `vault` (opens
 * the page's drawer on this place; `open` where the caller knows it, for the page's own toggle);
 * `look` (default `line`). Draws nothing where the place has no vault door.
 */
export function PlaceDoors({
  name,
  vault,
  look = "line",
}: {
  readonly name: string;
  readonly vault?: { readonly onOpen: () => void; readonly open?: boolean } | undefined;
  readonly look?: Look;
}) {
  if (vault === undefined) return null;
  return (
    <span className={BOX[look]} data-zerops-place-doors="">
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              aria-expanded={vault.open}
              aria-haspopup="dialog"
              aria-label={`Vault · ${name}`}
              data-zerops-place-door="vault"
              onClick={vault.onOpen}
              size="sm"
              variant={VARIANT[look]}
            />
          }
        >
          <KeyRound aria-hidden="true" />
          <span className={WORD[look]}>Vault</span>
        </TooltipTrigger>
        <TooltipPopup side="top">{`Vault · ${name}`}</TooltipPopup>
      </Tooltip>
    </span>
  );
}
