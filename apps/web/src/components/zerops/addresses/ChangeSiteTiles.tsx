import {
  CHANGE_SITES_WORDS,
  type ChangePart,
  type ChangePlace,
} from "@t3tools/client-runtime/zerops/changeSites";

import { MoonIcon, PlayIcon, XIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Card } from "~/components/ui/card";
import { Dot } from "~/components/ui/dot";
import { List } from "~/components/ui/list";
import { Meter } from "~/components/ui/meter";
import { formatElapsed, progressFraction } from "~/components/ui/progress.logic";
import { RealName } from "~/components/ui/real-name";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { useForwardOnly } from "~/components/ui/useForwardOnly";
import { cn } from "~/lib/utils";
import { useSecondsNowMs } from "~/zerops/useNowMs";

import { ADDRESS_LINK_WORDS, AddressRow, AddressTile } from "./AddressLink";
import { type CopyStartView, PART_MARK, partTileWords } from "./partMark.logic";
import { useCopyStart } from "../mateBrowser/usePreviewWake";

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

/** What a tile says on itself: its state in words, and while it builds its build's meter and clock. */
interface Saying {
  readonly words: string;
  /** How far its build has got, 0 to 1; none before the platform runs one. */
  readonly progress: number | undefined;
  readonly clock: string | undefined;
}

/**
 * A tile's words after its name, quiet: its mark carries a failure's ink. While the platform
 * builds it, the same meter and clock a check's row draws, the meter at a fixed width so the tile
 * holds its size as the build gets on.
 */
function TileWords({ saying }: { readonly saying: Saying }) {
  return (
    <Text className="flex min-w-0 items-center gap-2" render={<span />} variant="meta">
      <span className="truncate">{saying.words}</span>
      {saying.progress === undefined ? null : (
        <span className="flex w-10 shrink-0">
          <Meter tone="primary" value={saying.progress} />
        </span>
      )}
      {saying.clock === undefined ? null : (
        <span className="shrink-0 tabular-nums">{saying.clock}</span>
      )}
    </Text>
  );
}

const sameSaying = (left: Saying | undefined, right: Saying): boolean =>
  left?.words === right.words && left.progress === right.progress && left.clock === right.clock;

/**
 * What a part says of itself, with the meter and clock of its build while the platform builds it
 * and it has nothing to open, paced as a check's row paces its bar (`progressFraction`), never a
 * step back. The platform ends a build a moment before its part opens: what it last said of it
 * stands.
 */
function useSaying(part: ChangePart, words: string | undefined): Saying | undefined {
  const [lastBuild, setLastBuild] = useState(part.build);
  if (part.build !== undefined && part.build !== lastBuild) setLastBuild(part.build);
  const build =
    words !== undefined && part.address === undefined && part.mark === "busy"
      ? (part.build ?? lastBuild)
      : undefined;
  const nowMs = useSecondsNowMs(build !== undefined);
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
  return words === undefined
    ? undefined
    : {
        words,
        progress: build === undefined ? undefined : progress,
        clock: build === undefined ? undefined : formatElapsed(nowMs - Date.parse(build.since)),
      };
}

/**
 * One part as a tile, the same button in every state: it opens the part beside the chat (waking it
 * where it sleeps), its ↗ in a new tab (`AddressTile`). It says how the part stands after its name
 * wherever that is known (`partTileWords`): "Running" or "Asleep" before its ↗ while it opens;
 * while it has nothing to open, its build in words with its meter and clock, that it did not
 * build, that it has no public address yet, or that it runs serving none. Where the surface says what it waits for
 * already (`said`), the disabled button keeps its mark and its tooltip. Its tooltip says how the
 * part stands and its host, never what a press does. When its address arrives the waiting words
 * leave, its state and ↗ take their room and the room folds away in one short ease.
 */
function SiteTile({
  part,
  place,
  said = false,
}: {
  readonly part: TilePart;
  /** Where it runs: a Production part opens only in a new tab (`framedPlace`). */
  readonly place: ChangePlace;
  readonly said?: boolean | undefined;
}) {
  const address = part.address === undefined ? undefined : { ...part.address, place };
  const saying = useSaying(part, partTileWords(part, said));
  // What it last said while it had nothing to open, whose room its words and ↗ take, folding.
  const waiting = address === undefined ? saying : undefined;
  const [room, setRoom] = useState(waiting);
  if (waiting !== undefined && !sameSaying(room, waiting)) setRoom(waiting);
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
      held={address === undefined || room === undefined ? undefined : <TileWords saying={room} />}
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
      words={
        address === undefined || saying === undefined ? undefined : <TileWords saying={saying} />
      }
    >
      <PartMark part={part} />
      <span className="truncate font-medium text-body">{part.name}</span>
      {waiting === undefined ? null : <TileWords saying={waiting} />}
    </AddressTile>
  );
  // Nothing to open: the disabled button takes no pointer, so its tooltip hangs on the tile.
  if (address !== undefined || part.words === undefined)
    return <Changed part={part}>{tile}</Changed>;
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="flex min-w-0" />}>
        <Changed part={part}>{tile}</Changed>
      </TooltipTrigger>
      <TooltipPopup>
        <PartWords part={part} />
      </TooltipPopup>
    </Tooltip>
  );
}

/** A part as its tile draws it: a change's says whether the change changed it. */
type TilePart = ChangePart & { readonly changed?: boolean };

/** What a changed part's dot says, for a reader who cannot see it. */
export const CHANGED_HERE = "Changed here";

/**
 * A tile of a part the change changed, with a small dot on its corner (Karel's decision 1 of
 * 2026-12-16): every service a person opens stands equal, the changed ones first, each so marked.
 */
function Changed({ part, children }: { readonly part: TilePart; readonly children: ReactNode }) {
  if (part.changed !== true) return children;
  return (
    <span className="relative flex min-w-0" data-changed="">
      {children}
      <span className="pointer-events-none">
        <Dot aria-label={CHANGED_HERE} corner="top-end" size="sm" tone="info" />
      </span>
    </span>
  );
}

/** A changed part's row: the same small dot after its name. */
function ChangedDot({ part }: { readonly part: TilePart }) {
  return part.changed === true ? (
    <span className="self-center">
      <Dot aria-label={CHANGED_HERE} size="sm" tone="info" />
    </span>
  ) : null;
}

/** A stopped part's press, after its words: Start, in the press's ink, with its play mark. */
function StartAction({ view }: { readonly view: CopyStartView }) {
  return view.action === undefined ? null : (
    <Text
      className="flex shrink-0 items-center gap-1 font-medium text-foreground"
      render={<span />}
      variant="meta"
    >
      <PlayIcon aria-hidden="true" className="size-3 fill-current" strokeWidth={0} />
      {view.action}
    </Text>
  );
}

/** A refusal's reason on a stopped part's tile or row, else the press as it is. */
function WithReason({
  view,
  children,
}: {
  readonly view: CopyStartView;
  readonly children: ReactNode;
}) {
  if (view.reason === undefined) return children;
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="flex min-w-0" />}>{children}</TooltipTrigger>
      <TooltipPopup>{view.reason}</TooltipPopup>
    </Tooltip>
  );
}

/**
 * A stopped part (`ChangePart.start`) as a tile: nothing to open wakes it, so the tile is its
 * start, saying Stopped with Start; Starting while the start has its time; that it did not start,
 * with Start again, once refused (HQ's reason in its tooltip) or still stopped past the wait.
 */
function StartTile({ part }: { readonly part: TilePart & Required<Pick<ChangePart, "start">> }) {
  const { view, press } = useCopyStart(part.start);
  return (
    <WithReason view={view}>
      <Changed part={part}>
        <AddressTile
          address={undefined}
          data-change-site={part.name}
          data-mark={view.mark}
          name={part.name}
          onPress={press}
          opens={view.action ?? view.words}
          tip={undefined}
        >
          <PartMark part={{ ...part, mark: view.mark }} />
          <span className="truncate font-medium text-body">{part.name}</span>
          <TileWords saying={{ words: view.words, progress: undefined, clock: undefined }} />
          <StartAction view={view} />
        </AddressTile>
      </Changed>
    </WithReason>
  );
}

/** A stopped part as a row of a change's sheet: its tile's words and press (`StartTile`). */
function StartRow({ part }: { readonly part: TilePart & Required<Pick<ChangePart, "start">> }) {
  const { view, press } = useCopyStart(part.start);
  return (
    <WithReason view={view}>
      <AddressRow
        address={undefined}
        data-change-site={part.name}
        data-mark={view.mark}
        name={part.name}
        onPress={press}
        opens={view.action ?? view.words}
      >
        <PartMark part={{ ...part, mark: view.mark }} />
        <span className="flex min-w-0 flex-1 items-baseline gap-2">
          <span className="truncate font-medium text-body">{part.name}</span>
          <ChangedDot part={part} />
        </span>
        <TileWords saying={{ words: view.words, progress: undefined, clock: undefined }} />
        <StartAction view={view} />
      </AddressRow>
    </WithReason>
  );
}

/** A part that starts on a press: stopped, with nothing to open. */
const startable = (part: TilePart): part is TilePart & Required<Pick<ChangePart, "start">> =>
  part.start !== undefined && part.address === undefined;

/** Parts as a row of tiles, wrapping as they come: a change's, or what a turn left running. */
export function PartTiles({
  parts,
  place,
  said,
}: {
  readonly parts: ReadonlyArray<TilePart>;
  readonly place: ChangePlace;
  /** The surface itself says what they wait for: its check's row, or the line that it failed. */
  readonly said?: boolean | undefined;
}) {
  return parts.map((part) =>
    startable(part) ? (
      <StartTile key={part.key} part={part} />
    ) : (
      <SiteTile key={part.key} part={part} place={place} said={said} />
    ),
  );
}

/**
 * Where something runs, a tile per service, every one in a row that wraps as they come; the surface
 * names the place (a change's card in its line, the next release in its label), and where several
 * Mates' tiles stand together each group is led by whose it is (`lead`). The long generated hosts
 * stay in the tooltips.
 */
export function ChangeSiteTiles({
  place,
  parts,
  lead,
  said,
}: {
  readonly place: ChangePlace;
  readonly parts: ReadonlyArray<TilePart>;
  /** Before the tiles: whose they are, where the surface does not say it. */
  readonly lead?: ReactNode;
  /** The surface itself says what its parts wait for: its check's row, or the line that it failed. */
  readonly said?: boolean | undefined;
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2" data-change-sites={parts.length}>
      {lead}
      <PartTiles parts={parts} place={place} said={said} />
    </div>
  );
}

/**
 * One part as a row of a change's sheet: how it stands, its name (a small dot after it on a part
 * the change changed), its words with its build's meter and clock while it builds, its
 * ↗ (`AddressRow`). Its words say what its tile's would, a part brought along included.
 */
function PartRow({
  part,
  place,
  said,
}: {
  readonly part: TilePart;
  readonly place: ChangePlace;
  readonly said: boolean;
}) {
  const saying = useSaying(part, partTileWords(part, said));
  return (
    <AddressRow
      address={part.address === undefined ? undefined : { ...part.address, place }}
      data-change-site={part.name}
      data-mark={part.mark}
      name={part.name}
      opens={part.mark === "asleep" ? CHANGE_SITES_WORDS.wakeAndOpen : ADDRESS_LINK_WORDS.beside}
    >
      <PartMark part={part} />
      <span className="flex min-w-0 flex-1 items-baseline gap-2">
        <span className="truncate font-medium text-body">{part.name}</span>
        <ChangedDot part={part} />
      </span>
      {saying === undefined ? null : <TileWords saying={saying} />}
    </AddressRow>
  );
}

/**
 * Where a change runs, as its sheet lists it under its path: the card's lead line (which copy),
 * then each part its card draws a tile for, one per row in the card's order (`PartRow`).
 */
export function ChangePartRows({
  lead,
  parts,
  place,
  said,
}: {
  readonly lead: string;
  readonly parts: ReadonlyArray<TilePart>;
  readonly place: ChangePlace;
  /** The sheet says what its parts wait for already: their build's step, or that it failed. */
  readonly said: boolean;
}) {
  return (
    <div className="grid min-w-0 gap-2" data-change-sites={parts.length}>
      <Text render={<span />} variant="meta">
        {lead}
      </Text>
      <Card>
        <List>
          {parts.map((part) =>
            startable(part) ? (
              <StartRow key={part.key} part={part} />
            ) : (
              <PartRow key={part.key} part={part} place={place} said={said} />
            ),
          )}
        </List>
      </Card>
    </div>
  );
}
