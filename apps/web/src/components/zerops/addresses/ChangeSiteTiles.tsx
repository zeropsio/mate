import {
  CHANGE_SITES_WORDS,
  type ChangePart,
  type ChangeSites,
} from "@t3tools/client-runtime/zerops/changeSites";

import { Button } from "~/components/ui/button";
import { Dot } from "~/components/ui/dot";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { RealName } from "~/components/ui/real-name";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

import { ADDRESS_LINK_WORDS, AddressLink, AddressTile } from "./AddressLink";

const TONE = {
  running: "success",
  asleep: "neutral",
  busy: "info",
  failed: "danger",
  unknown: "neutral",
} as const;

/** What a part's tile shows: its state as the kit's dot (hollow asleep, breathing busy), its name. */
function PartFace({ part }: { readonly part: ChangePart }) {
  return (
    <>
      {part.mark === "asleep" ? (
        <Dot hollow tone={TONE[part.mark]} />
      ) : (
        <Dot pulse={part.mark === "busy"} tone={TONE[part.mark]} />
      )}
      <span className="truncate font-medium text-body">{part.name}</span>
    </>
  );
}

/**
 * One part as a tile: it opens the part beside the chat (waking it where it sleeps), then Copy and
 * ↗ (`AddressLink`'s part form). Its tooltip says what opening does, how the part stands and its
 * host. A part with no address yet is a tile with nothing to press.
 */
function SiteTile({ part }: { readonly part: ChangePart }) {
  const { address } = part;
  const words = part.words === undefined ? null : <span>{part.words}</span>;
  if (address === undefined) {
    return (
      <Tooltip>
        <TooltipTrigger render={<span className="flex min-w-0" />}>
          <AddressTile data-change-site={part.name} data-mark={part.mark}>
            <PartFace part={part} />
          </AddressTile>
        </TooltipTrigger>
        {words === null ? null : <TooltipPopup>{words}</TooltipPopup>}
      </Tooltip>
    );
  }
  const opens = part.mark === "asleep" ? CHANGE_SITES_WORDS.wakeAndOpen : ADDRESS_LINK_WORDS.beside;
  return (
    <AddressLink
      address={address}
      data-change-site={part.name}
      data-mark={part.mark}
      host={address.host}
      part={{
        name: part.name,
        opens,
        face: <PartFace part={part} />,
        tip: (
          <span className="grid gap-0.5">
            <span>{opens}</span>
            {words}
            {/* In the tooltip's own ink: the mono face already sets it apart. */}
            <RealName>{address.host}</RealName>
          </span>
        ),
      }}
    />
  );
}

/**
 * Where a change runs (`changeSites`), as its card and its sheet draw it, right under its path: a
 * tile per part it changed, wrapping as they come, then one press for the parts it leaves as on
 * main, which lists them. The long generated hosts stay in the tooltips; the path's lit stop says
 * which copy it is, so no word does.
 */
export function ChangeSiteTiles({ sites }: { readonly sites: ChangeSites }) {
  return (
    <div
      className="flex min-w-0 flex-wrap items-center gap-2"
      data-change-sites={sites.changed.length + sites.unchanged.length}
    >
      {sites.changed.map((part) => (
        <SiteTile key={part.key} part={part} />
      ))}
      {sites.unchanged.length === 0 ? null : (
        <Popover>
          <PopoverTrigger render={<Button size="xs" variant="ghost-muted" />}>
            {CHANGE_SITES_WORDS.unchanged(sites.unchanged.length)}
          </PopoverTrigger>
          <PopoverPopup align="start" padding="compact">
            <div className="grid gap-1" data-change-sites-unchanged="">
              {sites.unchanged.map((part) => (
                <SiteTile key={part.key} part={part} />
              ))}
            </div>
          </PopoverPopup>
        </Popover>
      )}
    </div>
  );
}
