import { CHANGE_CARD_WORDS } from "@t3tools/client-runtime/zerops/work/changeCard";
import {
  CHANGE_SITES_WORDS,
  type ChangePart,
  type ChangePlace,
  type PartAddresses,
} from "@t3tools/client-runtime/zerops/changeSites";

import { ChevronDownIcon, ChevronRightIcon, GlobeIcon, PlayIcon } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { useRef, useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Meter } from "~/components/ui/meter";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { formatElapsed, progressFraction } from "~/components/ui/progress.logic";
import { Row } from "~/components/ui/row";
import { Separator } from "~/components/ui/separator";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import { TooltipWhole } from "~/components/ui/tooltip";
import { useForwardOnly } from "~/components/ui/useForwardOnly";
import { placeLocation } from "~/components/settingsNext/settingsNext.logic";
import { useIsMobile } from "~/hooks/useMediaQuery";
import { cn } from "~/lib/utils";
import { useSecondsNowMs } from "~/zerops/useNowMs";

import { ADDRESS_LINK_WORDS, AddressLine, AddressTile } from "./AddressLink";
import { PartMark } from "./PartMark";
import { partTileWords } from "./partMark.logic";
import { ADDRESS_CAP, foldTiles, TILE_CAP } from "./tileRow.logic";
import { useCopyStart } from "../mateBrowser/usePreviewWake";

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
 * The seat before a tile's name. A tile that opens wears the web's mark in link ink, turning while
 * the platform builds its part again, so an address reads as one; a part with nothing to open wears
 * how it stands (`PartMark`).
 */
function TileMark({ mark, opens }: { readonly mark: ChangePart["mark"]; readonly opens: boolean }) {
  if (!opens) return <PartMark mark={mark} />;
  return mark === "busy" ? (
    <Spinner className="shrink-0" size="sm" tone="address" />
  ) : (
    <GlobeIcon aria-hidden="true" className="size-3.5 shrink-0 text-address" />
  );
}

/**
 * One part as a tile: its mark and its name. While it opens, the whole tile is the link, on the
 * link's own quiet ground, and opens the part beside the chat, waking it where it sleeps
 * (`AddressTile`): that it sleeps is not said, since a press on it does the same. While it turns it
 * says what it waits for (Waking), and a tile of the merged code that what it opens is out of date. With nothing to open it
 * is no press: its mark, its name and what it waits for (`partTileWords`), its build with its meter and
 * clock, unless the surface says so already (`said`). Nothing on it waits in a tooltip, save a name cut
 * short, whole in one. A part with several addresses has its caret after the tile in a row of tiles
 * (`caret`), never in a pop: a pop opens no second one.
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
  const saying = useSaying(part, partTileWords(part, said));
  const opens = address !== undefined;
  const says = !opens || part.mark === "busy" || (place === "main" && part.mark !== "asleep");
  return (
    <AddressTile
      address={address}
      data-change-site={part.name}
      data-mark={part.mark}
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
      opens={part.mark === "asleep" ? CHANGE_SITES_WORDS.wakeAndOpen : ADDRESS_LINK_WORDS.beside}
    >
      <TileMark mark={part.mark} opens={opens} />
      <TooltipWhole
        render={
          <span
            className={cn(
              "max-w-56 truncate font-medium",
              opens ? "text-address" : "text-foreground",
            )}
          />
        }
      >
        {part.name}
      </TooltipWhole>
      {saying === undefined || !says ? null : <TileWords saying={saying} />}
    </AddressTile>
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

/** A part as its tile draws it: a change's says whether the change changed it, or that it is main's. */
type TilePart = ChangePart & { readonly changed?: boolean; readonly main?: true };

/**
 * A stopped part (`ChangePart.start`) as a tile: nothing to open wakes it, so it says its
 * name, Stopped and a Start press; Starting while the start has its time; that it did not start, with
 * Start again, once still stopped past the wait, or, refused, HQ's reason in its place.
 */
function StartTile({ part }: { readonly part: TilePart & Required<Pick<ChangePart, "start">> }) {
  const { view, press } = useCopyStart(part.start);
  return (
    <span
      className="flex min-h-7 min-w-0 items-center gap-1.5 text-body"
      data-change-site={part.name}
      data-mark={view.mark}
    >
      <PartMark mark={view.mark} />
      <span className="truncate font-medium">{part.name}</span>
      <Text className="min-w-0" render={<span />} variant="meta">
        {view.reason ?? view.words}
      </Text>
      {view.action === undefined ? null : (
        <Button className="ms-1" onClick={press} size="xs" variant="secondary">
          <PlayIcon aria-hidden="true" className="fill-current" strokeWidth={0} />
          {view.action}
        </Button>
      )}
    </span>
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
 * The parts a row of tiles had no room for, behind one quiet door: their count (`+N`), with the mark of
 * one that did not build, so the row hides no trouble, or main's own word (`named`). Its pop holds the same
 * tiles, with no caret (a pop opens no second one), then, at a Stage or Production, its Addresses page.
 */
function MoreTiles({
  named,
  parts,
  place,
  said,
  open = false,
}: {
  /** What the door says in place of a count: whose parts these are. */
  readonly named?: string;
  readonly parts: ReadonlyArray<TilePart>;
  readonly place: ChangePlace;
  readonly said: boolean | undefined;
  readonly open?: boolean;
}) {
  const failed = parts.find(({ mark }) => mark === "failed");
  const home = parts.find((part) => part.addresses !== undefined);
  const label =
    named === undefined
      ? `${String(parts.length)} more parts`
      : `${named}: ${String(parts.length)} parts`;
  // It opens with focus on itself, not on its first tile, so its first link is not lit;
  // Tab moves into the tiles.
  const popup = useRef<HTMLDivElement>(null);
  return (
    <Popover defaultOpen={open}>
      <PopoverTrigger render={<Button aria-label={label} size="sm" variant="ghost-muted" />}>
        {failed === undefined ? null : <PartMark mark={failed.mark} />}
        {named ?? <span className="tabular-nums">+{parts.length}</span>}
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
          <div className="flex min-w-0 flex-wrap gap-2">
            {parts.map((part) => (
              <AnyTile key={part.key} part={part} place={place} said={said} />
            ))}
          </div>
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
 * mark and name (`SiteTile`). The front door leads, then at most three tiles in all (two at a phone's
 * width or in a pop), then `+N` for every other part (`foldTiles`, `MoreTiles`). Beside a Draft the
 * Mate's main stands after the change's own tiles under its word, **Main**: one part as its tile,
 * several behind one door of that word. A part's other addresses are behind its own caret, which
 * carries no count. Main's tiles stand under its word alone too, under the answer of a turn that brought
 * code in. The surface names the place where it does not say it (`lead`). The long generated
 * hosts are never drawn.
 */
export function ChangeSiteTiles({
  place,
  parts,
  lead,
  said,
  open,
  narrow = false,
}: {
  readonly place: ChangePlace;
  readonly parts: ReadonlyArray<TilePart>;
  /** Before the tiles: whose they are, where the surface does not say it. */
  readonly lead?: ReactNode;
  /** The surface itself says what its parts wait for: its check's row, or the line that it failed. */
  readonly said?: boolean | undefined;
  /**
   * A pop that stands open as the row draws, for a surface that shows it open: the `+N`'s, or the
   * caret of the first tile with several addresses.
   */
  readonly open?: "more" | "addresses" | undefined;
  /** The row stands in a pop, as narrow as a phone's whatever the window: two tiles before `+N`. */
  readonly narrow?: boolean;
}) {
  const phone = useIsMobile();
  const { shown, also, beside } = foldTiles(
    parts,
    phone || narrow ? TILE_CAP.narrow : TILE_CAP.wide,
  );
  const opened = open === "addresses" ? shown.find(hasSeveral)?.key : undefined;
  const own = shown.filter(({ main }) => main !== true);
  const main = shown.filter((part) => part.main === true);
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
  return (
    <div
      className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5"
      data-change-sites={parts.length}
    >
      {lead}
      <span className="flex min-w-0 flex-wrap items-center gap-2">
        {own.map(tile)}
        {main.length === 0 ? null : (
          // Set apart from what stands before it; alone, it keeps the words' edge.
          <span
            className={cn(
              "flex min-w-0 items-center gap-2",
              own.length > 0 || lead !== undefined ? "ms-1.5" : null,
            )}
          >
            <Text render={<span />} variant="meta">
              {CHANGE_CARD_WORDS.onMain}
            </Text>
            {main.map(tile)}
          </span>
        )}
        {beside.length === 0 ? null : (
          <MoreTiles named={CHANGE_CARD_WORDS.onMain} parts={beside} place={place} said={said} />
        )}
        {also.length === 0 ? null : (
          <MoreTiles open={open === "more"} parts={also} place={place} said={said} />
        )}
      </span>
    </div>
  );
}
