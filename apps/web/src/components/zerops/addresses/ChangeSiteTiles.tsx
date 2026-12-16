import {
  CHANGE_SITES_WORDS,
  partStandingWords,
  placeLead,
  type ChangePart,
  type ChangeSites,
} from "@t3tools/client-runtime/zerops/changeSites";

import { MoonIcon, XIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button, InlineButton } from "~/components/ui/button";
import { Dot } from "~/components/ui/dot";
import { Meter } from "~/components/ui/meter";
import { formatElapsed, progressFraction } from "~/components/ui/progress.logic";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { RealName } from "~/components/ui/real-name";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { useForwardOnly } from "~/components/ui/useForwardOnly";
import { cn } from "~/lib/utils";
import { useSecondsNowMs } from "~/zerops/useNowMs";

import { ADDRESS_LINK_WORDS, AddressTile, AddressWord } from "./AddressLink";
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

/** How a part stands, its tooltip's head: its mark, then its words (a turn's report says its deploy). */
function PartWords({ part }: { readonly part: ChangePart }) {
  return part.words === undefined ? null : (
    <span className="flex items-center gap-1.5">
      <PartMark inTip part={part} />
      {part.words}
    </span>
  );
}

/** What a tile says on itself while it waits: its state in words, and its build's meter and clock. */
interface Waiting {
  readonly words: string;
  /** How far its build has got, 0 to 1; none before the platform runs one. */
  readonly progress: number | undefined;
  readonly clock: string | undefined;
  readonly failed: boolean;
}

/**
 * A waiting tile's words after its name, quiet, or in the failed ink where it did not build; while
 * the platform builds it, the same meter and clock a check's row draws, the meter at a fixed width
 * so the tile holds its size as the build gets on.
 */
function WaitingWords({ waiting }: { readonly waiting: Waiting }) {
  return (
    <Text
      className="flex min-w-0 items-center gap-2"
      render={<span />}
      variant={waiting.failed ? "error" : "meta"}
    >
      <span className="truncate">{waiting.words}</span>
      {waiting.progress === undefined ? null : (
        <span className="flex w-10 shrink-0">
          <Meter tone="primary" value={waiting.progress} />
        </span>
      )}
      {waiting.clock === undefined ? null : (
        <span className="shrink-0 tabular-nums">{waiting.clock}</span>
      )}
    </Text>
  );
}

/**
 * One part as a tile, the same button in every state: it opens the part beside the chat (waking it
 * where it sleeps), its ↗ in a new tab (`AddressTile`). Its tooltip says how the part stands and
 * its host, never what a press does. While it has nothing to open it is that button, disabled,
 * saying on itself what it waits for: its build in words with its meter and clock, or that it did
 * not build. Where the surface says that already (`said`), the
 * disabled button keeps its mark and its tooltip. When its address arrives the words leave and the
 * ↗ takes their room, so the tile keeps its size and the tiles after it stay where they are.
 */
function SiteTile({
  part,
  said = false,
}: {
  readonly part: ChangePart;
  readonly said?: boolean | undefined;
}) {
  const { address } = part;
  const waits = address === undefined && !said && (part.mark === "busy" || part.mark === "failed");
  // The platform ends a build a moment before its part opens: what it last said of it stands.
  const [lastBuild, setLastBuild] = useState(part.build);
  if (part.build !== undefined && part.build !== lastBuild) setLastBuild(part.build);
  const build = waits && part.mark === "busy" ? (part.build ?? lastBuild) : undefined;
  const nowMs = useSecondsNowMs(build !== undefined);
  // Paced as a check's row paces its bar (`progressFraction`), never a step back.
  const progress = useForwardOnly(
    build === undefined
      ? 0
      : progressFraction({
          at: build.at,
          count: build.steps,
          elapsedMs: nowMs - Date.parse(build.since),
          estimateMs: build.usualMs ?? null,
          state: "running",
        }),
    build?.since ?? "",
  );
  const waiting: Waiting | undefined =
    !waits || part.words === undefined
      ? undefined
      : {
          words: part.words,
          progress: build === undefined ? undefined : progress,
          clock: build === undefined ? undefined : formatElapsed(nowMs - Date.parse(build.since)),
          failed: part.mark === "failed",
        };
  // What it last said while waiting, whose room its ↗ takes once it opens.
  const [room, setRoom] = useState(waiting);
  if (
    waiting !== undefined &&
    (room?.words !== waiting.words ||
      room.progress !== waiting.progress ||
      room.clock !== waiting.clock ||
      room.failed !== waiting.failed)
  )
    setRoom(waiting);
  const opens =
    address === undefined
      ? (part.words ?? part.name)
      : part.mark === "asleep"
        ? CHANGE_SITES_WORDS.wakeAndOpen
        : ADDRESS_LINK_WORDS.beside;
  const tile = (
    <AddressTile
      address={address}
      data-change-site={part.name}
      data-mark={part.mark}
      held={
        address === undefined || room === undefined ? undefined : <WaitingWords waiting={room} />
      }
      name={part.name}
      opens={opens}
      tip={
        address === undefined ? undefined : (
          <>
            <PartWords part={part} />
            {/* In the tooltip's own ink: the mono face already sets it apart. */}
            <span className="font-normal">
              <RealName>{address.host}</RealName>
            </span>
          </>
        )
      }
    >
      <PartMark part={part} />
      <span className="truncate font-medium text-body">{part.name}</span>
      {waiting === undefined ? null : <WaitingWords waiting={waiting} />}
    </AddressTile>
  );
  // Nothing to open: the disabled button takes no pointer, so its tooltip hangs on the tile.
  if (address !== undefined || part.words === undefined) return tile;
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="flex min-w-0" />}>{tile}</TooltipTrigger>
      <TooltipPopup>
        <PartWords part={part} />
      </TooltipPopup>
    </Tooltip>
  );
}

/** Parts as a row of tiles, wrapping as they come: a change's, or what a turn left running. */
export function PartTiles({
  parts,
  said,
}: {
  readonly parts: ReadonlyArray<ChangePart>;
  /** The surface itself says what they wait for: its check's row, or the line that it failed. */
  readonly said?: boolean | undefined;
}) {
  return parts.map((part) => <SiteTile key={part.key} part={part} said={said} />);
}

/**
 * Before a change's tiles, the word for where they run (`placeLead`) in the next release label's
 * own look; none for a Draft or a preview, whose card's lit stop says it.
 */
export function PlaceLead({ place }: { readonly place: ChangeSites["place"] }) {
  const words = placeLead(place);
  return words === undefined ? null : (
    <Text className="shrink-0" render={<span />} variant="label">
      {words}
    </Text>
  );
}

/**
 * Where something runs, a tile per service, after what names the place where the surface does not
 * say it (`lead`): a change's card, once merged or live, its place's word (`placeLead`); the next
 * release, its label. They wrap as they come; then one press for the parts a change leaves as on
 * main, which lists them. The long generated hosts stay in the tooltips.
 */
export function ChangeSiteTiles({
  sites,
  lead,
  said,
}: {
  readonly sites: ChangeSites;
  /** Before the tiles: what they are of, where the surface does not say it. */
  readonly lead?: ReactNode;
  /** The surface itself says what its parts wait for: its check's row, or the line that it failed. */
  readonly said?: boolean | undefined;
}) {
  return (
    <div
      className="flex min-w-0 flex-wrap items-center gap-2"
      data-change-sites={sites.changed.length + sites.unchanged.length}
    >
      {lead}
      <PartTiles parts={sites.changed} said={said} />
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

/**
 * What a change changes, as a sheet's line under its title says it: "Changes web, api (asleep),
 * worker (building)", or where its card names the place, the same word (`placeLead`): once merged
 * "Next release app (building)", once released "Live on" its Production's services. Each part by its
 * service's name, a link where it opens, then how it stands in words where it does not serve yet
 * (`partStandingWords`), never a bare mark; the parts it leaves as on main, one quiet press that
 * lists them.
 */
export function ChangeParts({ sites }: { readonly sites: ChangeSites }) {
  const last = sites.changed.length - 1;
  return (
    <Text
      className="flex min-w-0 flex-wrap items-center gap-x-1"
      data-change-sites={sites.changed.length + sites.unchanged.length}
      render={<span />}
      variant="meta"
    >
      <span>{placeLead(sites.place) ?? CHANGE_SITES_WORDS.changes}</span>
      {sites.changed.map((part, index) => {
        const standing = partStandingWords(part);
        return (
          <span
            className="flex min-w-0 items-center gap-x-1"
            data-change-site={part.name}
            data-mark={part.mark}
            key={part.key}
          >
            {part.address === undefined ? (
              <span className="font-medium text-foreground">{part.name}</span>
            ) : (
              <AddressWord
                address={part.address}
                name={part.name}
                opens={
                  part.mark === "asleep"
                    ? CHANGE_SITES_WORDS.wakeAndOpen
                    : ADDRESS_LINK_WORDS.beside
                }
                tip={
                  <>
                    <PartWords part={part} />
                    <span className="font-normal">
                      <RealName>{part.address.host}</RealName>
                    </span>
                  </>
                }
              />
            )}
            {standing === undefined ? null : (
              <Text render={<span />} variant={part.mark === "failed" ? "error" : "meta"}>
                {`(${standing})`}
              </Text>
            )}
            {index < last ? <span className="-ms-1">,</span> : null}
          </span>
        );
      })}
      {sites.unchanged.length === 0 ? null : (
        <Popover>
          <PopoverTrigger render={<InlineButton className="ms-1" tone="muted" />}>
            {CHANGE_SITES_WORDS.unchanged(sites.unchanged.length)}
          </PopoverTrigger>
          <PopoverPopup align="start" padding="compact">
            <div className="grid min-w-37.5 gap-1" data-change-sites-unchanged="">
              <PartTiles parts={sites.unchanged} />
            </div>
          </PopoverPopup>
        </Popover>
      )}
    </Text>
  );
}

/**
 * A work sheet's line under its title, on the sheet's edge: who it is by (`ChangeBylineMark`),
 * then what it changes (`ChangeParts`). Nothing to say, no line.
 */
export function ChangeHeadMeta({
  by,
  sites,
}: {
  readonly by?: ReactNode;
  readonly sites: ChangeSites | undefined;
}) {
  if (by === undefined && sites === undefined) return null;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1" data-work-sheet-meta="">
      {by}
      {by === undefined || sites === undefined ? null : (
        <Text aria-hidden="true" render={<span />} variant="meta">
          ·
        </Text>
      )}
      {sites === undefined ? null : <ChangeParts sites={sites} />}
    </div>
  );
}
