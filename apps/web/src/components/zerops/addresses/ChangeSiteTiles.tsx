import {
  CHANGE_SITES_WORDS,
  changeCopyLeads,
  previewCopyLead,
  partStandingWords,
  placeLead,
  type ChangePart,
  type ChangePlace,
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
import { COPY_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { cn } from "~/lib/utils";
import { useSecondsNowMs } from "~/zerops/useNowMs";

import { ADDRESS_LINK_WORDS, AddressTile, AddressWord } from "./AddressLink";
import { PART_MARK, partTileWords } from "./partMark.logic";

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
  readonly failed: boolean;
}

/**
 * A tile's words after its name, quiet, or in the failed ink where it did not build; while the
 * platform builds it, the same meter and clock a check's row draws, the meter at a fixed width so
 * the tile holds its size as the build gets on.
 */
function TileWords({ saying }: { readonly saying: Saying }) {
  return (
    <Text
      className="flex min-w-0 items-center gap-2"
      render={<span />}
      variant={saying.failed ? "error" : "meta"}
    >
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
  left?.words === right.words &&
  left.progress === right.progress &&
  left.clock === right.clock &&
  left.failed === right.failed;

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
  readonly part: ChangePart;
  /** Where it runs: a Production part opens only in a new tab (`framedPlace`). */
  readonly place: ChangePlace;
  readonly said?: boolean | undefined;
}) {
  const address = part.address === undefined ? undefined : { ...part.address, place };
  const words = partTileWords(part, said);
  // The platform ends a build a moment before its part opens: what it last said of it stands.
  const [lastBuild, setLastBuild] = useState(part.build);
  if (part.build !== undefined && part.build !== lastBuild) setLastBuild(part.build);
  const build =
    words !== undefined && address === undefined && part.mark === "busy"
      ? (part.build ?? lastBuild)
      : undefined;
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
  const saying: Saying | undefined =
    words === undefined
      ? undefined
      : {
          words,
          progress: build === undefined ? undefined : progress,
          clock: build === undefined ? undefined : formatElapsed(nowMs - Date.parse(build.since)),
          failed: part.mark === "failed",
        };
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
  place,
  said,
}: {
  readonly parts: ReadonlyArray<ChangePart>;
  readonly place: ChangePlace;
  /** The surface itself says what they wait for: its check's row, or the line that it failed. */
  readonly said?: boolean | undefined;
}) {
  return parts.map((part) => <SiteTile key={part.key} part={part} place={place} said={said} />);
}

/**
 * Where something runs, a tile per service; the surface names the place (a change's card in its
 * line, the next release in its label), and where several Mates' tiles stand together each group
 * is led by whose it is (`lead`). They wrap as they come; then one press for the parts a change leaves as on
 * main, which lists them. The long generated hosts stay in the tooltips.
 */
export function ChangeSiteTiles({
  sites,
  lead,
  said,
}: {
  readonly sites: ChangeSites;
  /** Before the tiles: whose they are, where the surface does not say it. */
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
      <PartTiles parts={sites.changed} place={sites.place} said={said} />
      {sites.unchanged.length === 0 ? null : (
        <Popover>
          <PopoverTrigger render={<Button size="xs" variant="ghost-muted" />}>
            {CHANGE_SITES_WORDS.unchanged(sites.unchanged.length)}
          </PopoverTrigger>
          <PopoverPopup align="start" padding="compact">
            <div className="grid min-w-37.5 gap-1" data-change-sites-unchanged="">
              <PartTiles parts={sites.unchanged} place={sites.place} />
            </div>
          </PopoverPopup>
        </Popover>
      )}
      {sites.stageBehind === undefined ? null : (
        <Text className="w-full" data-stage-behind="" render={<span />} variant="meta">
          {CHANGE_SITES_WORDS.stageBehind(sites.stageBehind)}
        </Text>
      )}
    </div>
  );
}

/**
 * Where an accepted change runs, copy by copy, where HQ names its Draft's dev copy beside its
 * Preview (`draftCopy`): each copy's row leads with what it shows (`changeCopyLeads`), the
 * Preview first. One row of tiles, as before, wherever only one copy runs.
 */
export function ChangeCopies({
  sites,
  mate,
  said,
}: {
  readonly sites: ChangeSites;
  readonly mate: string;
  readonly said?: boolean | undefined;
}) {
  const leads = changeCopyLeads(sites, mate);
  if (leads === undefined || sites.draft === undefined)
    return <ChangeSiteTiles said={said} sites={sites} />;
  const lead = (words: string) => (
    <Text className="w-full" render={<span />} variant="meta">
      {words}
    </Text>
  );
  return (
    <div className="grid min-w-0 gap-2" data-change-copies="">
      <ChangeSiteTiles lead={lead(leads.preview)} said={said} sites={sites} />
      <ChangeSiteTiles
        lead={lead(leads.draft)}
        sites={{
          place: "draft",
          changed: sites.draft.changed,
          unchanged: sites.draft.unchanged,
        }}
      />
    </div>
  );
}

/**
 * What a change changes, as a sheet's line under its title says it: "Changes web, api (asleep),
 * worker (building)", or once it left its Draft, the word for where it runs (`placeLead`): once
 * merged "Next release app (building)", once released "Live on" its Production's services. Each part by its
 * service's name, a link where it opens, then how it stands in words where it does not serve yet
 * (`partStandingWords`), never a bare mark; the parts it leaves as on main, one quiet press that
 * lists them.
 */
export function ChangeParts({
  sites,
  lead,
}: {
  readonly sites: ChangeSites;
  /** The word before its parts where a sheet names two copies (Preview, Draft). */
  readonly lead?: string | undefined;
}) {
  const last = sites.changed.length - 1;
  return (
    <Text
      className="flex min-w-0 flex-wrap items-center gap-x-1"
      data-change-sites={sites.changed.length + sites.unchanged.length}
      render={<span />}
      variant="meta"
    >
      <span>{lead ?? placeLead(sites.place) ?? CHANGE_SITES_WORDS.changes}</span>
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
                address={{ ...part.address, place: sites.place }}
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
              <PartTiles parts={sites.unchanged} place={sites.place} />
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
  // Beside an accepted change's Preview its Draft's copy, each named, as its card's rows are.
  const copies = sites?.place === "preview" && sites.draft !== undefined;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1" data-work-sheet-meta="">
      {by}
      {by === undefined || sites === undefined ? null : (
        <Text aria-hidden="true" render={<span />} variant="meta">
          ·
        </Text>
      )}
      {sites === undefined ? null : (
        <ChangeParts
          lead={previewCopyLead(sites) ?? (copies ? COPY_WORDS.preview : undefined)}
          sites={sites}
        />
      )}
      {!copies || sites?.draft === undefined ? null : (
        <>
          <Text aria-hidden="true" render={<span />} variant="meta">
            ·
          </Text>
          <ChangeParts
            lead={COPY_WORDS.draft}
            sites={{
              place: "draft",
              changed: sites.draft.changed,
              unchanged: sites.draft.unchanged,
            }}
          />
        </>
      )}
    </div>
  );
}
