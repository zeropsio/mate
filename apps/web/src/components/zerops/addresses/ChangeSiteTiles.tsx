import { CHANGE_CARD_WORDS } from "@t3tools/client-runtime/zerops/work/changeCard";
import {
  CHANGE_SITES_WORDS,
  type ChangePart,
  type ChangePlace,
  type PartAddresses,
} from "@t3tools/client-runtime/zerops/changeSites";

import { ChevronDownIcon, ChevronRightIcon, PlayIcon } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { createContext, use, useRef, useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Dot } from "~/components/ui/dot";
import { Meter } from "~/components/ui/meter";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { formatElapsed, progressFraction } from "~/components/ui/progress.logic";
import { Row } from "~/components/ui/row";
import { Separator } from "~/components/ui/separator";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { useForwardOnly } from "~/components/ui/useForwardOnly";
import { placeLocation } from "~/components/settingsNext/settingsNext.logic";
import { useIsMobile } from "~/hooks/useMediaQuery";
import { cn } from "~/lib/utils";
import { useSecondsNowMs } from "~/zerops/useNowMs";

import { useRunsPast } from "../../chat/useRunsPast";
import { ADDRESS_LINK_WORDS, AddressLine, AddressTile, TipAddress } from "./AddressLink";
import { PartMark } from "./PartMark";
import { type CopyStartView, partTileWords } from "./partMark.logic";
import { ADDRESS_CAP, foldTiles, TILE_CAP } from "./tileRow.logic";
import { useTilesThatStand } from "./useTilesThatStand";
import { useCopyStart } from "../mateBrowser/usePreviewWake";

/** How long the addresses of a row's tiles last, where they do not stay: said in each tile's tooltip. */
const LastsContext = createContext<string | undefined>(undefined);

/** How a part stands, its tooltip's head: its mark, then its words (a turn's report says its deploy). */
function PartWords({ part }: { readonly part: ChangePart }) {
  return part.words === undefined ? null : (
    <span className="flex items-center gap-1.5">
      <PartMark inTip mark={part.mark} />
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
 * One part as a tile, the same button in every state: its mark, its name and its ↗. It opens the
 * part beside the chat (waking it where it sleeps), its ↗ in a new tab (`AddressTile`). While it
 * runs its mark says so and it says nothing more; otherwise it says how it stands after its name
 * (`partTileWords`): Asleep before its ↗ while it opens; while it has nothing to open, its build in
 * words with its meter and clock, that it did not build, or that it has no public address yet.
 * Where the surface says what it waits for already (`said`), the disabled button keeps its mark
 * and its tooltip. Its tooltip says how the part stands and its host, never what a press does.
 * When its address arrives the waiting words leave, its ↗ takes their room and the room folds
 * away in one short ease. A part with several addresses has its caret past the ↗ in a row of
 * tiles (`caret`), never in a pop: a pop opens no second one.
 */
function SiteTile({
  part,
  place,
  said = false,
  caret = false,
  open = false,
}: {
  readonly part: TilePart;
  /** Where it runs: a Production part opens only in a new tab (`framedPlace`). */
  readonly place: ChangePlace;
  readonly said?: boolean | undefined;
  /** It offers its other addresses behind a caret. */
  readonly caret?: boolean;
  /** Its caret's pop stands open as it draws. */
  readonly open?: boolean;
}) {
  const address = part.address === undefined ? undefined : { ...part.address, place };
  const lasts = use(LastsContext);
  const saying = useSaying(part, partTileWords(part, said));
  // A name past its room (a long caption a Mate gave a page) is cut, and whole in its tooltip.
  const [cut, watchName] = useRunsPast(false, true);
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
      // On a card, whose own press says what it waits for, the tile keeps one size from its build on.
      comes={said && saying === undefined && part.mark === "busy"}
      data-change-site={part.name}
      data-mark={part.mark}
      held={address === undefined || room === undefined ? undefined : <TileWords saying={room} />}
      more={
        address === undefined || !caret || !hasSeveral(part) ? undefined : (
          <AddressesCaret
            addresses={part.addresses}
            groupId={address.groupId}
            name={part.name}
            open={open}
            place={place}
          />
        )
      }
      name={part.name}
      opens={opens}
      tip={
        address === undefined ? undefined : (
          <>
            {cut ? <span className="font-medium">{part.name}</span> : null}
            <PartWords part={part} />
            <TipAddress url={address.url} />
            {lasts === undefined ? null : <span>{lasts}</span>}
          </>
        )
      }
      words={
        address === undefined || saying === undefined ? undefined : <TileWords saying={saying} />
      }
    >
      <PartMark mark={part.mark} />
      <span ref={watchName} className="max-w-56 truncate font-medium text-body">
        {part.name}
      </span>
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

/** A part whose service answers at more than one address, each a browser opens. */
const hasSeveral = (part: TilePart): part is TilePart & { readonly addresses: PartAddresses } =>
  part.addresses !== undefined && part.addresses.all.length > 1;

const addressCount = (count: number): string => `${String(count)} addresses`;

/**
 * The one home of a Stage's or Production's addresses, its Addresses page, where a pop of tiles or
 * addresses leads: with how many more it lists than the pop had room for.
 */
function AddressesHome({
  projectId,
  groupId,
  more,
}: {
  readonly projectId: string;
  readonly groupId: string;
  readonly more: number;
}) {
  return (
    <Row
      meta={<ChevronRightIcon aria-hidden="true" />}
      pressable
      render={<Link {...placeLocation(groupId, projectId, "addresses")} />}
      size="xs"
      title={
        more === 0
          ? CHANGE_SITES_WORDS.addressesHome
          : `${String(more)} more in ${CHANGE_SITES_WORDS.addressesHome}`
      }
    />
  );
}

/**
 * A part's addresses, behind the caret at its tile's end: its name and how many it has, then each
 * one's host in mono with its ↗ and copy (`AddressLine`), five at most, then the place's Addresses
 * page with how many more it lists. A part has only what a browser opens among them
 * (`placeSites`).
 */
function AddressesCaret({
  addresses,
  groupId,
  name,
  place,
  open,
}: {
  readonly addresses: PartAddresses;
  readonly groupId: string;
  readonly name: string;
  readonly place: ChangePlace;
  readonly open: boolean;
}) {
  const shown = addresses.all.slice(0, ADDRESS_CAP);
  const label = `${name}: ${addressCount(addresses.all.length)}`;
  // It opens with focus on itself, not on its first address, whose tooltip would cover its head.
  const popup = useRef<HTMLDivElement>(null);
  return (
    <Popover defaultOpen={open}>
      <PopoverTrigger render={<Button aria-label={label} size="icon-xs" variant="ghost-muted" />}>
        <ChevronDownIcon aria-hidden="true" />
      </PopoverTrigger>
      <PopoverPopup
        align="start"
        aria-label={label}
        initialFocus={popup}
        ref={popup}
        collisionPadding={8}
        padding="compact"
        sideOffset={6}
        width="md"
      >
        <div className="grid gap-1.5">
          <div className="flex min-w-0 items-baseline justify-between gap-3">
            <Text className="truncate" render={<span />} variant="heading">
              {name}
            </Text>
            <Text className="shrink-0" render={<span />} variant="meta">
              {addressCount(addresses.all.length)}
            </Text>
          </div>
          <div className="-mx-1.5 grid">
            {shown.map(({ url, host }) => (
              <AddressLine address={{ url, place, groupId }} host={host} key={url} />
            ))}
          </div>
          <Separator />
          <div className="-mx-1.5 grid">
            <AddressesHome
              groupId={groupId}
              more={addresses.all.length - shown.length}
              projectId={addresses.projectId}
            />
          </div>
        </div>
      </PopoverPopup>
    </Popover>
  );
}

/** A part as its tile draws it: a change's says whether the change changed it, a turn's that it is its Mate's main's. */
type TilePart = ChangePart & { readonly changed?: boolean; readonly main?: true };

/** What a changed part's dot says, for a reader who cannot see it. */
export const CHANGED_HERE = "Changed here";

/**
 * A tile of a part the change changed, with a small dot on its corner: the front door leads a
 * change's row whether the change changed it or not, so the dot is what says which tiles it did.
 */
function Changed({ part, children }: { readonly part: TilePart; readonly children: ReactNode }) {
  if (part.changed !== true) return children;
  return (
    <span className="relative flex min-w-0" data-changed="">
      {children}
      <span className="pointer-events-none">
        <Dot aria-label={CHANGED_HERE} corner="box-top-end" size="sm" tone="info" />
      </span>
    </span>
  );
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

/** A stopped part's press, and under it why the last one was refused, while it is. */
function WithReason({
  view,
  children,
}: {
  readonly view: CopyStartView;
  readonly children: ReactNode;
}) {
  if (view.reason === undefined) return children;
  return (
    <span className="grid min-w-0 justify-items-start gap-0.5">
      {children}
      <Text className="wrap-break-word" render={<span role="alert" />} variant="note">
        {view.reason}
      </Text>
    </span>
  );
}

/**
 * A stopped part (`ChangePart.start`) as a tile: nothing to open wakes it, so the tile is its
 * start, saying Stopped with Start; Starting while the start has its time; that it did not start,
 * with Start again, once refused (HQ's reason under it) or still stopped past the wait.
 */
function StartTile({ part }: { readonly part: TilePart & Required<Pick<ChangePart, "start">> }) {
  return <StartTileView part={part} {...useCopyStart(part.start)} />;
}

export function StartTileView({
  part,
  view,
  press,
}: ReturnType<typeof useCopyStart> & { readonly part: TilePart }) {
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
          <PartMark mark={view.mark} />
          <span className="truncate font-medium text-body">{part.name}</span>
          <TileWords saying={{ words: view.words, progress: undefined, clock: undefined }} />
          <StartAction view={view} />
        </AddressTile>
      </Changed>
    </WithReason>
  );
}

/** A part that starts on a press: stopped, with nothing to open. */
const startable = (part: TilePart): part is TilePart & Required<Pick<ChangePart, "start">> =>
  part.start !== undefined && part.address === undefined;

/** A part's tile, a stopped one's its start (`StartTile`). */
function AnyTile({
  part,
  place,
  said,
  caret = false,
  open = false,
}: {
  readonly part: TilePart;
  readonly place: ChangePlace;
  readonly said: boolean | undefined;
  readonly caret?: boolean;
  readonly open?: boolean;
}) {
  return startable(part) ? (
    <StartTile part={part} />
  ) : (
    <SiteTile caret={caret} open={open} part={part} place={place} said={said} />
  );
}

/**
 * The parts a row of tiles had no room for, behind its `+N`: the count of them, with the mark of
 * one that did not build or builds, so the row hides no trouble. Its pop holds the same tiles, with
 * no caret (a pop opens no second one): on a change's row, those it also changed, then those it
 * brings along unchanged under their heading; then, at a Stage or Production, its Addresses page.
 */
function MoreTiles({
  also,
  beside,
  change,
  place,
  said,
  open,
}: {
  readonly also: ReadonlyArray<TilePart>;
  readonly beside: ReadonlyArray<TilePart>;
  /** The row is a change's: each group of its pop says which it is. */
  readonly change: boolean;
  readonly place: ChangePlace;
  readonly said: boolean | undefined;
  readonly open: boolean;
}) {
  const behind = [...also, ...beside];
  const marked =
    behind.find(({ mark }) => mark === "failed") ?? behind.find(({ mark }) => mark === "busy");
  const home = behind.find((part) => part.addresses !== undefined);
  const label = `${String(behind.length)} more parts`;
  // It opens with focus on itself, not on its first tile, whose tooltip would cover its heading;
  // Tab moves into the tiles, each saying its tooltip as it takes focus.
  const popup = useRef<HTMLDivElement>(null);
  const group = (parts: ReadonlyArray<TilePart>, heading: string | undefined) =>
    parts.length === 0 ? null : (
      <div className="grid gap-2">
        {heading === undefined ? null : (
          <Text render={<span />} variant="label">
            {heading}
          </Text>
        )}
        <div className="flex min-w-0 flex-wrap gap-2">
          {parts.map((part) => (
            <AnyTile
              key={part.key}
              // Under its heading, the heading says which it changed: no dot says it again.
              part={heading === undefined ? part : { ...part, changed: false }}
              place={place}
              said={said}
            />
          ))}
        </div>
      </div>
    );
  return (
    <Popover defaultOpen={open}>
      <PopoverTrigger
        render={<Button aria-label={label} data-tiles-more="" size="sm" variant="secondary" />}
      >
        {marked === undefined ? null : <PartMark mark={marked.mark} />}
        <span className="tabular-nums">+{behind.length}</span>
        <ChevronDownIcon aria-hidden="true" />
      </PopoverTrigger>
      <PopoverPopup
        align="start"
        aria-label={label}
        initialFocus={popup}
        ref={popup}
        collisionPadding={8}
        padding="compact"
        sideOffset={6}
        width="lg"
      >
        <div className="grid gap-3 py-1">
          {group(also, change ? CHANGE_SITES_WORDS.alsoChanged : undefined)}
          {group(beside, CHANGE_SITES_WORDS.beside)}
          {home?.addresses === undefined || home.address === undefined ? null : (
            <div className="grid gap-1.5">
              <Separator />
              <div className="-mx-1.5 grid">
                <AddressesHome
                  groupId={home.address.groupId}
                  more={0}
                  projectId={home.addresses.projectId}
                />
              </div>
            </div>
          )}
        </div>
      </PopoverPopup>
    </Popover>
  );
}

/**
 * A running copy's parts as one row of tiles, the one look of every set of them: a change's card
 * and sheet, a place's row and page, a Mate's main preview, a release. Each tile is the part's
 * mark, name and ↗ (`SiteTile`). The front door leads, then at most three tiles in all (two at a
 * phone's width or in a pop; on one line as many as stand with their names whole,
 * `useTilesThatStand`), then `+N` for every other part (`foldTiles`, `MoreTiles`); on a change's row
 * the tiles are the parts it changed, and what it brings along unchanged waits behind `+N`. A
 * part's other addresses are behind its own caret, which carries no count. A turn's parts that run
 * its Mate's main follow its own under their word, **Main**. The surface names the place where it
 * does not say it (`lead`). The long generated hosts stay in the tooltips.
 */
export function ChangeSiteTiles({
  place,
  parts,
  lead,
  after,
  lasts,
  said,
  open,
  narrow = false,
  most,
  oneLine = false,
}: {
  readonly place: ChangePlace;
  readonly parts: ReadonlyArray<TilePart>;
  /** Before the tiles: whose they are, where the surface does not say it. */
  readonly lead?: ReactNode;
  /** In the room the tiles leave in their row. */
  readonly after?: ReactNode;
  /** How long their addresses last, where they do not stay. */
  readonly lasts?: string | undefined;
  /** The surface itself says what its parts wait for: its check's row, or the line that it failed. */
  readonly said?: boolean | undefined;
  /**
   * A pop that stands open as the row draws, for a surface that shows it open: the `+N`'s, or the
   * caret of the first tile with several addresses.
   */
  readonly open?: "more" | "addresses" | undefined;
  /** The row stands in a pop, as narrow as a phone's whatever the window: two tiles before `+N`. */
  readonly narrow?: boolean;
  /** Tiles before `+N`, where the row has room for fewer than its kind: a Mate's row holds one. */
  readonly most?: number | undefined;
  /** The row stays one line, long names cut in their tiles: a card's, which never changes its height. */
  readonly oneLine?: boolean;
}) {
  const phone = useIsMobile();
  // On one line, as many tiles as stand with their names whole, measured on the row itself: the
  // window says nothing of how wide a card beside a canvas is.
  const { row, cap } = useTilesThatStand({
    on: oneLine,
    parts,
    most: most ?? (phone || narrow ? TILE_CAP.narrow : TILE_CAP.wide),
    said: JSON.stringify(
      parts.map((part) => [
        part.key,
        part.name,
        part.mark,
        part.address === undefined,
        part.build !== undefined,
        part.changed,
        part.main,
        partTileWords(part, said === true),
      ]),
    ),
  });
  const { shown, also, beside } = foldTiles(parts, cap);
  const opened = open === "addresses" ? shown.find(hasSeveral)?.key : undefined;
  const tile = (part: TilePart) => (
    <AnyTile
      caret
      key={part.key}
      open={part.key === opened}
      part={part}
      place={place}
      said={said}
    />
  );
  const main = shown.filter((part) => part.main === true);
  const drawn = (
    <div
      className={cn("flex min-w-0 items-center gap-2", !oneLine && "flex-wrap")}
      data-change-sites={parts.length}
      ref={row}
    >
      {lead}
      {shown.filter((part) => part.main !== true).map(tile)}
      {main.length === 0 ? null : (
        <span
          className={cn("flex min-w-0 items-center gap-2", !oneLine && "flex-wrap")}
          data-tiles-main=""
        >
          <Text render={<span data-tiles-main-word="" />} variant="meta">
            {CHANGE_CARD_WORDS.onMain}
          </Text>
          {main.map(tile)}
        </span>
      )}
      {also.length + beside.length === 0 ? null : (
        <MoreTiles
          also={also}
          beside={beside}
          change={parts.some(({ changed }) => changed !== undefined)}
          open={open === "more"}
          place={place}
          said={said}
        />
      )}
      {after}
    </div>
  );
  return lasts === undefined ? drawn : <LastsContext value={lasts}>{drawn}</LastsContext>;
}
