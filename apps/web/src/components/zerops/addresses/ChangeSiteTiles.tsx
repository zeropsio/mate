import {
  CHANGE_SITES_WORDS,
  type ChangePart,
  type ChangeSites,
} from "@t3tools/client-runtime/zerops/changeSites";

import { MoonIcon, XIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Dot } from "~/components/ui/dot";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { RealName } from "~/components/ui/real-name";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";

import { ADDRESS_LINK_WORDS, AddressLink, AddressTile } from "./AddressLink";
import { PART_MARK } from "./partMark.logic";

/**
 * How a part stands, in one 12 px seat whatever its state, so a tile never changes width with
 * it (`PART_MARK`): a dot, a moon, a breathing dot or a cross. A change of state cross-fades the
 * new mark in; the breath itself runs only where motion is welcome (`Dot`). In a tooltip the moon
 * takes the tooltip's own ink.
 */
function PartMark({
  part,
  inTip = false,
}: {
  readonly part: ChangePart;
  readonly inTip?: boolean;
}) {
  const [shown] = useState(part.mark);
  const look = PART_MARK[part.mark];
  return (
    <span
      className={cn(
        "flex size-3 shrink-0 items-center justify-center",
        part.mark !== shown && "animate-zerops-appear",
      )}
      key={part.mark}
    >
      {look.shape === "moon" ? (
        <MoonIcon
          aria-hidden="true"
          className={cn("size-3 fill-current", !inTip && "text-muted-foreground")}
          strokeWidth={0}
        />
      ) : look.shape === "cross" ? (
        <XIcon aria-hidden="true" className="size-3 text-status-failed" strokeWidth={3.2} />
      ) : (
        <Dot pulse={look.breathes} tone={look.tone} />
      )}
    </span>
  );
}

/** What a part's tile shows: how it stands, then its service's name. */
function PartFace({ part }: { readonly part: ChangePart }) {
  return (
    <>
      <PartMark part={part} />
      <span className="truncate font-medium text-body">{part.name}</span>
    </>
  );
}

/** How a part stands, its tooltip's head: its mark, then its words (a turn's report says its deploy). */
function PartWords({ part }: { readonly part: ChangePart }) {
  return part.words === undefined ? null : (
    <span className="flex items-center gap-1.5">
      <PartMark inTip part={part} />
      {part.words}
    </span>
  );
}

/**
 * One part as a tile: it opens the part beside the chat (waking it where it sleeps), then ↗ opens
 * it in a new tab (`AddressLink`'s part form); where the chat's browser would not show it, the
 * tile itself opens the new tab. Its tooltip says how the part stands and its host, never what a
 * press does. A part with no address yet is a flat tile with nothing to press, its tooltip how it
 * stands.
 */
function SiteTile({ part }: { readonly part: ChangePart }) {
  const { address } = part;
  if (address === undefined) {
    return (
      <Tooltip>
        <TooltipTrigger render={<span className="flex min-w-0" />}>
          <AddressTile data-change-site={part.name} data-mark={part.mark}>
            <PartFace part={part} />
          </AddressTile>
        </TooltipTrigger>
        {part.words === undefined ? null : (
          <TooltipPopup>
            <PartWords part={part} />
          </TooltipPopup>
        )}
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
          <>
            <PartWords part={part} />
            {/* In the tooltip's own ink: the mono face already sets it apart. */}
            <span className="font-normal">
              <RealName>{address.host}</RealName>
            </span>
          </>
        ),
      }}
    />
  );
}

/** Parts as a row of tiles, wrapping as they come: a change's, or what a turn left running. */
export function PartTiles({ parts }: { readonly parts: ReadonlyArray<ChangePart> }) {
  return parts.map((part) => <SiteTile key={part.key} part={part} />);
}

/**
 * Where something runs, a tile per service: a change, as its card and its sheet draw it right under
 * its path, with no place word, since its card's lit stop says where it is; the next release, after
 * its label (`lead`). They wrap as they come; then one press for the parts a change leaves as on
 * main, which lists them. The long generated hosts stay in the tooltips.
 */
export function ChangeSiteTiles({
  sites,
  lead,
}: {
  readonly sites: ChangeSites;
  /** Before the tiles: what they are of, where the surface does not say it. */
  readonly lead?: ReactNode;
}) {
  return (
    <div
      className="flex min-w-0 flex-wrap items-center gap-2"
      data-change-sites={sites.changed.length + sites.unchanged.length}
    >
      {lead}
      <PartTiles parts={sites.changed} />
      {sites.unchanged.length === 0 ? null : (
        <Popover>
          <PopoverTrigger render={<Button size="xs" variant="ghost-muted" />}>
            {CHANGE_SITES_WORDS.unchanged(sites.unchanged.length)}
          </PopoverTrigger>
          <PopoverPopup align="start" padding="compact">
            <div className="grid min-w-37.5 gap-1" data-change-sites-unchanged="">
              <PartTiles parts={sites.unchanged} />
            </div>
          </PopoverPopup>
        </Popover>
      )}
    </div>
  );
}
