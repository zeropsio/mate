/**
 * A change's card under the newest Mate answer that changed it (`changeCard`). Its moment sets its
 * size: the whole card where the reader is on turn (a first version to see, a check that passed or
 * failed), one row while they tune it or it runs by itself, a receipt once live; a row or a receipt
 * opens to the whole card by hand. The whole card: its token's mark (`ChangeMark`: its stop's glyph
 * and `#N` in its ink, as the reply and the side panel wear it) and its title, the picture of its site (named inside its frame by which site it is, opening it beside the chat),
 * its path forward (stops behind shrink to a dot), the one line that says where it stands, its one
 * main press with ▾ for how far it goes, and the quiet words of what may follow a merge. Hovering a
 * destination only paints: the stops it moves through stand in one band, an arrow draws to its
 * last, and its sentence takes the line's place, so nothing on the card moves. What a press does
 * is the caller's.
 */
import {
  CHANGE_CARD_WORDS,
  changeCard,
  type ChangeCardDestination,
  type ChangeCardFacts,
  type ChangeCardModel,
  type ChangeCardOffer,
  type ChangeCardPress,
  type ChangeCardSize,
  type PathStop,
  type PhaseTip,
} from "@t3tools/client-runtime/zerops/work/changeCard";
import type { ChangeTokenFace } from "@t3tools/client-runtime/zerops/work/changeToken";
import type {
  ProcessAct,
  ProcessReader,
  WorkProcess,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import { PLACE_WORDS, STOP_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import {
  ArrowUpRightIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ChevronsDownUpIcon,
  ChevronsUpDownIcon,
  EllipsisIcon,
  SquareIcon,
} from "lucide-react";
import { Fragment, useMemo, useRef, useState, type ReactNode } from "react";

import { Button, InlineButton } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Dot } from "~/components/ui/dot";
import { Group } from "~/components/ui/group";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "~/components/ui/menu";
import { PictureFrame } from "~/components/ui/picture-frame";
import { StopGlyph, stopInk, type StopIndex } from "~/components/ui/stops";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";
import { ADDRESS_LINK_WORDS } from "../addresses/AddressLink";
import { ChangeMark } from "../ChangeToken";

/** How long a finger rests on a press before it shows where the press takes the card. */
const LONG_PRESS_MS = 450;

export interface ChangeCardSite {
  readonly url: string;
  /** Opens the site in the side panel. */
  readonly onOpen?: (() => void) | undefined;
}

/** The change's two sites; the card's moment says which its picture shows (`shows`). */
export interface ChangeCardSites {
  readonly draft?: ChangeCardSite | undefined;
  readonly preview?: ChangeCardSite | undefined;
  /** Its addresses are still being read: the frame waits. Read and absent, no picture. */
  readonly reading?: boolean | undefined;
}

/** The site the picture shows, or `reading` while its address is still read. */
type ShownSite = ChangeCardSite | "reading" | undefined;

export interface ChangeCardProps {
  /** The moment it stands at (`changeWorkProcess`), for whom, with what its application offers. */
  readonly process: WorkProcess;
  readonly reader: ProcessReader;
  readonly facts: ChangeCardFacts;
  /** Its token's face (`useChangeTokenFace`): the reply, the side panel and the card wear one. */
  readonly face: ChangeTokenFace;
  readonly title: string;
  readonly sites: ChangeCardSites;
  /** Opens the change's detail. */
  readonly onOpen: () => void;
  readonly onPress: (act: ProcessAct) => void;
  readonly onStop?: (() => void) | undefined;
  readonly onOffer: (act: ChangeCardOffer["act"]) => void;
  readonly onCopyLink?: (() => void) | undefined;
  /** Drop, where HQ offers it the reader. */
  readonly onClose?: (() => void) | undefined;
  /** A press under way: its stop breathes and the presses wait. */
  readonly pressing?: boolean | undefined;
  /** HQ asks the reader for its next step: the stop it stands at wears their mark. */
  readonly waits?: boolean | undefined;
}

type DrawnProps = Omit<ChangeCardProps, "process" | "reader" | "facts" | "sites"> & {
  readonly model: ChangeCardModel;
  readonly site: ShownSite;
};

export function ChangeCard({ process, reader, facts, sites, ...props }: ChangeCardProps) {
  const model = useMemo(() => changeCard(process, reader, facts), [facts, process, reader]);
  // The size the reader chose by hand for this moment: it holds until the card's moment moves on.
  const [chosen, setChosen] = useState<
    { readonly moment: ChangeCardModel["moment"]; readonly size: ChangeCardSize } | undefined
  >(undefined);
  const size: ChangeCardSize = chosen?.moment === model.moment ? chosen.size : model.size;
  const choose = (next: ChangeCardSize) => () => setChosen({ moment: model.moment, size: next });
  const shown = model.shows === "draft" ? sites.draft : sites.preview;
  const site: ShownSite = shown ?? (sites.reading === true ? "reading" : undefined);
  const drawn = { ...props, model, site };
  if (size === "receipt") return <ReceiptCard {...drawn} onExpand={choose("full")} />;
  if (size === "row") return <RowCard {...drawn} onExpand={choose("full")} />;
  // Whole, it folds to its moment's own smaller size, a row where its moment draws it whole.
  return <FullCard {...drawn} onCollapse={choose(model.size === "full" ? "row" : model.size)} />;
}

/** The stop a path stop stands at, as a glyph's index (Backlog is 0). */
const glyphStop = (stop: PathStop): StopIndex => (stop + 1) as StopIndex;

/** Its token's mark, glyph and `#N` in its stop's ink (`ChangeMark`), which opens its detail. */
function NumberHead({
  face,
  onOpen,
  waits = false,
}: {
  readonly face: ChangeTokenFace;
  readonly onOpen: () => void;
  readonly waits?: boolean | undefined;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label={CHANGE_CARD_WORDS.open(face.number)}
            className="shrink-0"
            onClick={onOpen}
            variant="bare"
          />
        }
      >
        <ChangeMark face={face} waits={waits} />
      </TooltipTrigger>
      <TooltipPopup>{CHANGE_CARD_WORDS.open(face.number)}</TooltipPopup>
    </Tooltip>
  );
}

function SizeToggle({ open, onToggle }: { readonly open: boolean; readonly onToggle: () => void }) {
  const label = open ? CHANGE_CARD_WORDS.collapse : CHANGE_CARD_WORDS.expand;
  return (
    <Tooltip>
      <TooltipTrigger
        render={<Button aria-label={label} onClick={onToggle} size="icon-sm" variant="ghost" />}
      >
        {open ? <ChevronsDownUpIcon /> : <ChevronsUpDownIcon />}
      </TooltipTrigger>
      <TooltipPopup>{label}</TooltipPopup>
    </Tooltip>
  );
}

function FullCard({
  model,
  face,
  title,
  site,
  onOpen,
  onPress,
  onStop,
  onOffer,
  onCopyLink,
  onClose,
  pressing = false,
  waits = false,
  onCollapse,
}: DrawnProps & { readonly onCollapse: () => void }) {
  // The destination hovered or long-pressed: the band, the arrow and the line say where it goes.
  const [hovered, setHovered] = useState<ChangeCardDestination | undefined>(undefined);
  const shown = pressing ? undefined : hovered;
  const pictured = site !== undefined;
  const destinations = model.press?.destinations ?? [];
  return (
    <Card className="@container" data-change-card={model.moment} variant="default">
      <div className="grid min-w-0 gap-3 px-3 py-3.5 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <NumberHead face={face} onOpen={onOpen} waits={waits} />
          <Text className="line-clamp-2 min-w-0 flex-1" render={<h3 />} variant="headline">
            {title}
            {model.crewName === undefined ? null : (
              <>
                {" "}
                <span className="font-normal whitespace-nowrap text-muted-foreground">{`· ${model.crewName}`}</span>
              </>
            )}
          </Text>
          <SizeToggle onToggle={onCollapse} open />
          <CardMenu
            number={face.number}
            onClose={onClose}
            onCopyLink={onCopyLink}
            onOpen={onOpen}
          />
        </div>
        <div
          className={cn(
            "grid min-w-0 gap-3",
            pictured && "@lg:grid-cols-[240px_minmax(0,1fr)] @lg:gap-4",
          )}
        >
          {site === undefined ? null : <Picture model={model} site={site} />}
          <div className="grid min-w-0 content-start gap-2.5">
            <Path
              at={model.at}
              failed={model.failed}
              pulse={model.pulse || pressing}
              tips={model.tips}
              toward={shown?.toward ?? model.playing}
              waits={waits}
            />
            {/* The line and each destination's sentence share one cell, sized for the longest: a
                hover only cross-fades them, so the presses under it never move. */}
            <div className="grid min-h-5">
              <LineLayer shown={shown === undefined}>
                <Text variant={model.failed ? "error" : "remark"}>{model.line}</Text>
              </LineLayer>
              {destinations.map((destination) => (
                <LineLayer key={destination.act} shown={shown?.act === destination.act}>
                  <Text variant="remark">{destination.leads}</Text>
                </LineLayer>
              ))}
            </div>
            <Presses
              model={model}
              number={face.number}
              onHover={setHovered}
              onPress={onPress}
              onStop={onStop}
              pressing={pressing}
              size="sm"
            />
            {model.offers.length === 0 ? null : <Offers offers={model.offers} onOffer={onOffer} />}
          </div>
        </div>
      </div>
    </Card>
  );
}

/** The main press with how far it goes, Stop beside a running check, then the quiet presses. */
function Presses({
  model,
  number,
  pressing,
  onHover,
  onPress,
  onStop,
  size,
}: {
  readonly model: ChangeCardModel;
  readonly number: number;
  readonly pressing: boolean;
  readonly onHover: (destination: ChangeCardDestination | undefined) => void;
  readonly onPress: (act: ProcessAct) => void;
  readonly onStop: (() => void) | undefined;
  readonly size: "sm" | "xs";
}) {
  const stop = model.stoppable && onStop !== undefined;
  if (model.press === undefined && !stop && model.quiet.length === 0) return null;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      {model.quiet
        .filter((quiet) => quiet.primary === true)
        .map((quiet) => (
          <Button
            disabled={pressing}
            key={quiet.act}
            onClick={() => onPress(quiet.act)}
            size={size}
            variant="primary"
          >
            {quiet.label}
          </Button>
        ))}
      {model.press === undefined ? null : (
        <HowFar
          disabled={pressing}
          number={number}
          onHover={onHover}
          onPress={onPress}
          press={model.press}
          size={size}
        />
      )}
      {stop ? (
        <Button onClick={onStop} size={size} variant="ghost-muted">
          <SquareIcon /> {CHANGE_CARD_WORDS.stop}
        </Button>
      ) : null}
      {model.quiet
        .filter((quiet) => quiet.primary !== true)
        .map((quiet) => (
          <Button key={quiet.act} onClick={() => onPress(quiet.act)} size={size} variant="ghost">
            {quiet.label}
          </Button>
        ))}
    </div>
  );
}

/**
 * One press that moves the card one stop on and, where HQ offers farther, ▾ with every destination:
 * each its own small path and the sentence of what it does. It never remembers a farther choice.
 */
function HowFar({
  press,
  number,
  disabled,
  size,
  onHover,
  onPress,
}: {
  readonly press: ChangeCardPress;
  readonly number: number;
  readonly disabled: boolean;
  readonly size: "sm" | "xs";
  readonly onHover: (destination: ChangeCardDestination | undefined) => void;
  readonly onPress: (act: ProcessAct) => void;
}) {
  const [first, ...farther] = press.destinations;
  const held = useRef<{ timer: number | undefined; shown: boolean }>({
    timer: undefined,
    shown: false,
  });
  if (first === undefined) return null;
  const waiting = press.waits !== undefined;
  const release = () => {
    window.clearTimeout(held.current.timer);
    held.current.timer = undefined;
  };
  const main = (
    <Button
      disabled={disabled || waiting}
      onBlur={() => onHover(undefined)}
      onClick={() => {
        // A long press showed where it goes: lifting the finger is no press.
        if (held.current.shown) {
          held.current.shown = false;
          return;
        }
        onHover(undefined);
        onPress(first.act);
      }}
      onFocus={() => onHover(first)}
      onPointerCancel={release}
      onPointerDown={(event) => {
        if (event.pointerType !== "touch") return;
        held.current.shown = false;
        held.current.timer = window.setTimeout(() => {
          held.current.shown = true;
          onHover(first);
        }, LONG_PRESS_MS);
      }}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") onHover(first);
      }}
      onPointerLeave={(event) => {
        release();
        if (event.pointerType === "mouse") onHover(undefined);
      }}
      onPointerUp={release}
      size={size}
      variant="primary"
    >
      {first.label}
    </Button>
  );
  const group =
    farther.length === 0 ? (
      main
    ) : (
      <Group>
        {main}
        <Menu
          modal={false}
          onOpenChange={(open) => {
            if (!open) onHover(undefined);
          }}
        >
          <MenuTrigger
            render={
              <Button
                aria-label={CHANGE_CARD_WORDS.howFar(number)}
                disabled={disabled || waiting}
                size={size === "sm" ? "icon-sm" : "icon-xs"}
                variant="primary"
              />
            }
          >
            <ChevronDownIcon />
          </MenuTrigger>
          <MenuPopup align="start" className="w-96 max-w-[calc(100vw-2rem)]">
            <MenuGroup>
              <MenuGroupLabel>{CHANGE_CARD_WORDS.howFar(number)}</MenuGroupLabel>
              {press.destinations.map((destination) => (
                <MenuItem
                  className="items-start"
                  key={destination.act}
                  onClick={() => onPress(destination.act)}
                  onFocus={() => onHover(destination)}
                  onPointerEnter={() => onHover(destination)}
                >
                  <span className="grid w-full min-w-0 gap-1">
                    <span className="flex items-center justify-between gap-3">
                      <span className="font-medium">{destination.label}</span>
                      <MiniPath from={first.toward - 1} toward={destination.toward} />
                    </span>
                    <Text variant="note">{destination.leads}</Text>
                  </span>
                </MenuItem>
              ))}
            </MenuGroup>
          </MenuPopup>
        </Menu>
      </Group>
    );
  if (!waiting) return group;
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="inline-flex" />}>{group}</TooltipTrigger>
      <TooltipPopup>{press.waits}</TooltipPopup>
    </Tooltip>
  );
}

/** A destination's own small path: the stops it moves through lit, those behind a dot. */
function MiniPath({ from, toward }: { readonly from: number; readonly toward: PathStop }) {
  const stops: ReadonlyArray<PathStop> = [0, 1, 2, 3];
  return (
    <span aria-hidden="true" className="flex shrink-0 items-center">
      {stops.map((stop) => (
        <Fragment key={stop}>
          {stop === 0 ? null : (
            <span
              className={cn(
                "h-px w-2.5",
                stop > from && stop <= toward ? "bg-foreground/45" : "bg-foreground/12",
              )}
            />
          )}
          {stop < from ? (
            <PassedDot />
          ) : (
            <StopGlyph
              label={STOP_WORDS[stop]}
              stop={stop <= toward ? glyphStop(stop) : 0}
              tone={stop <= toward ? "own" : "muted"}
            />
          )}
        </Fragment>
      ))}
    </span>
  );
}

function PassedDot() {
  return (
    <span className="flex size-3.5 items-center justify-center">
      <Dot size="sm" tone="neutral" />
    </span>
  );
}

/**
 * The quiet row: `#N` and its title, the line that says where it stands, a small picture that
 * opens its site beside the chat, its main press, and opening it to the whole card. Moving on by
 * itself, its path forward stands under it with the band to where it goes.
 */
function RowCard({
  model,
  face,
  title,
  site,
  onOpen,
  onPress,
  onStop,
  onOffer,
  pressing = false,
  waits = false,
  onExpand,
}: DrawnProps & { readonly onExpand: () => void }) {
  const stop = model.stoppable && onStop !== undefined;
  return (
    <Card data-change-card={model.moment} variant="default">
      <div className="grid min-w-0 gap-1.5 px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <NumberHead face={face} onOpen={onOpen} waits={waits} />
          <Text className="min-w-0 shrink" truncate variant="heading">
            {title}
          </Text>
          <span
            className={cn(
              "hidden min-w-0 flex-1 truncate sm:block",
              model.pulse && "animate-status-pulse motion-reduce:animate-none",
            )}
          >
            <Text truncate variant={model.failed ? "error" : "meta"}>
              {model.line}
            </Text>
          </span>
          <span className="flex-1 sm:hidden" />
          {site === undefined || site === "reading" ? null : <Thumb model={model} site={site} />}
          {model.press === undefined ? null : (
            <HowFar
              disabled={pressing}
              number={face.number}
              onHover={() => {}}
              onPress={onPress}
              press={model.press}
              size="xs"
            />
          )}
          {stop ? (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    aria-label={CHANGE_CARD_WORDS.stop}
                    onClick={onStop}
                    size="icon-sm"
                    variant="ghost-muted"
                  />
                }
              >
                <SquareIcon />
              </TooltipTrigger>
              <TooltipPopup>{CHANGE_CARD_WORDS.stop}</TooltipPopup>
            </Tooltip>
          ) : null}
          <SizeToggle onToggle={onExpand} open={false} />
        </div>
        {model.playing === undefined && model.offers.length === 0 ? null : (
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 ps-0.5">
            {model.playing === undefined ? null : (
              <Path
                at={model.at}
                failed={false}
                pulse
                tips={model.tips}
                toward={model.playing}
                waits={false}
              />
            )}
            {model.offers.length === 0 ? null : <Offers offers={model.offers} onOffer={onOffer} />}
          </div>
        )}
      </div>
    </Card>
  );
}

/** Live: one line, where it is and since when; no stops behind it, nothing more to do. */
function ReceiptCard({
  model,
  face,
  title,
  onOpen,
  onCopyLink,
  onExpand,
}: DrawnProps & { readonly onExpand: () => void }) {
  return (
    <div
      className="flex min-w-0 items-center gap-2.5 rounded-card border border-foreground/8 px-3 py-2"
      data-change-card={model.moment}
    >
      <NumberHead face={face} onOpen={onOpen} />
      <Text className="min-w-0 shrink" truncate variant="heading">
        {title}
      </Text>
      <Text className="min-w-0 flex-1" truncate variant="meta">
        {model.line}
      </Text>
      <SizeToggle onToggle={onExpand} open={false} />
      <CardMenu number={face.number} onCopyLink={onCopyLink} onOpen={onOpen} />
    </div>
  );
}

/** What may come next once merged: quiet words on one line, there for whoever wants them. */
function Offers({
  offers,
  onOffer,
}: {
  readonly offers: ReadonlyArray<ChangeCardOffer>;
  readonly onOffer: (act: ChangeCardOffer["act"]) => void;
}) {
  return (
    <Text
      className="flex min-w-0 flex-wrap items-center gap-x-1.5"
      data-slot="offers"
      render={<div />}
      variant="note"
    >
      {offers.map((offer, i) => (
        <Fragment key={offer.act}>
          {i === 0 ? null : <span aria-hidden="true">·</span>}
          <InlineButton onClick={() => onOffer(offer.act)} tone="muted">
            {offer.label}
          </InlineButton>
        </Fragment>
      ))}
    </Text>
  );
}

function CardMenu({
  number,
  onOpen,
  onCopyLink,
  onClose,
}: {
  readonly number: number;
  readonly onOpen: () => void;
  readonly onCopyLink?: (() => void) | undefined;
  readonly onClose?: (() => void) | undefined;
}) {
  return (
    <Menu modal={false}>
      <MenuTrigger
        render={<Button aria-label={CHANGE_CARD_WORDS.more} size="icon-sm" variant="ghost" />}
      >
        <EllipsisIcon aria-hidden="true" />
      </MenuTrigger>
      <MenuPopup align="end">
        <MenuItem onClick={onOpen}>{CHANGE_CARD_WORDS.open(number)}</MenuItem>
        {onCopyLink === undefined ? null : (
          <MenuItem onClick={onCopyLink}>{CHANGE_CARD_WORDS.copyLink}</MenuItem>
        )}
        {onClose === undefined ? null : (
          <>
            <MenuSeparator />
            <MenuItem onClick={onClose}>{CHANGE_CARD_WORDS.close(number)}</MenuItem>
          </>
        )}
      </MenuPopup>
    </Menu>
  );
}

/** Which site the picture shows, in the word its phase gives it. */
const siteWord = (model: ChangeCardModel): string =>
  model.shows === "draft" ? PLACE_WORDS.draft : PLACE_WORDS.preview;

/**
 * Its site, scaled into the frame. The frame names which site it is on its own lower edge, in the
 * phase's ink: the path already says the phase, the line under it says where it stands, and the
 * site's host is a machine's name the person never needs, so no caption takes a row under it.
 * Pressed, it opens in the side panel, its one way there.
 */
function Picture({
  model,
  site,
}: {
  readonly model: ChangeCardModel;
  readonly site: ChangeCardSite | "reading";
}) {
  const says = siteWord(model);
  const frame = (
    <PictureFrame className="aspect-video w-full" waiting={site === "reading"}>
      {site === "reading" ? null : (
        <iframe
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 h-[400%] w-[400%] origin-top-left scale-25 border-0"
          sandbox="allow-scripts"
          src={site.url}
          tabIndex={-1}
          title={says}
        />
      )}
      <span
        className="absolute start-1.5 bottom-1.5 flex items-center gap-1 rounded-full bg-background/90 px-2 py-0.5 text-caption font-medium shadow-xs backdrop-blur-sm"
        data-slot="site-word"
      >
        <StopGlyph
          label={says}
          stop={glyphStop(model.shows === "draft" ? 0 : 1)}
          tone={model.failed ? "failed" : "own"}
        />
        <span className={stopInk(glyphStop(model.shows === "draft" ? 0 : 1))}>{says}</span>
      </span>
    </PictureFrame>
  );
  if (site === "reading" || site.onOpen === undefined)
    return <div className="min-w-0 content-start">{frame}</div>;
  // As every address offers it (`AddressLink`): pressed it opens beside, its quiet ↗ a new window.
  return (
    <div className="relative min-w-0 self-start">
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              aria-label={`${CHANGE_CARD_WORDS.openBeside}: ${says}`}
              className="block w-full"
              onClick={site.onOpen}
              variant="bare"
            />
          }
        >
          {frame}
        </TooltipTrigger>
        <TooltipPopup>{CHANGE_CARD_WORDS.openBeside}</TooltipPopup>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              aria-label={`${ADDRESS_LINK_WORDS.window}: ${says}`}
              className="absolute end-1.5 bottom-1.5 bg-background/90 shadow-xs backdrop-blur-sm"
              render={<a href={site.url} rel="noopener noreferrer" target="_blank" />}
              size="icon-2xs"
              variant="ghost-muted"
            />
          }
        >
          <ArrowUpRightIcon aria-hidden="true" />
        </TooltipTrigger>
        <TooltipPopup>{ADDRESS_LINK_WORDS.window}</TooltipPopup>
      </Tooltip>
    </div>
  );
}

/** The row's small picture of its site: pressed, it opens beside the chat. */
function Thumb({
  model,
  site,
}: {
  readonly model: ChangeCardModel;
  readonly site: ChangeCardSite;
}) {
  const says = siteWord(model);
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label={`${CHANGE_CARD_WORDS.openBeside}: ${says}`}
            className="hidden shrink-0 sm:block"
            onClick={site.onOpen}
            variant="bare"
          />
        }
      >
        <PictureFrame className="aspect-video w-16">
          <iframe
            aria-hidden="true"
            className="pointer-events-none absolute top-0 left-0 h-[1600%] w-[1600%] origin-top-left scale-[0.0625] border-0"
            sandbox="allow-scripts"
            src={site.url}
            tabIndex={-1}
            title={says}
          />
        </PictureFrame>
      </TooltipTrigger>
      <TooltipPopup>{`${says} · ${CHANGE_CARD_WORDS.openBeside.toLowerCase()}`}</TooltipPopup>
    </Tooltip>
  );
}

/** One of the line's stacked layers: the shown one fades in, the others stay, unseen, holding room. */
function LineLayer({ shown, children }: { readonly shown: boolean; readonly children: ReactNode }) {
  return (
    <div
      aria-hidden={shown ? undefined : true}
      className="col-start-1 row-start-1 min-w-0 opacity-0 transition-opacity duration-120 ease-out data-shown:opacity-100 motion-reduce:transition-none"
      data-shown={shown ? "" : undefined}
    >
      {children}
    </div>
  );
}

/** How a press's move fades out on the path, in about 120 ms (each piece draws in over its own 200 ms), at once where the reader asks for less motion. */
const MOVE = "transition duration-120 ease-out motion-reduce:transition-none";

/**
 * The stops a press moves the card through share one tint, each stop and the connector between
 * them its own piece of it: a stop rounds only where the band ends, so its pieces read as one.
 */
const BAND =
  "data-band:bg-primary/10 data-band:duration-200 data-[band=start]:rounded-e-none data-[band=end]:rounded-s-none data-[band=mid]:rounded-none";

/** Where a stop stands in the band of a press's move. */
type BandPart = "start" | "mid" | "end" | "both";

/** A stop behind the card: a dot without a word, its name in its tooltip. */
function PassedStop({ tip }: { readonly tip: PhaseTip }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="flex h-6 items-center px-0.5" />}>
        <span aria-label={tip.name} role="img">
          <PassedDot />
        </span>
      </TooltipTrigger>
      <TooltipPopup>{tip.name}</TooltipPopup>
    </Tooltip>
  );
}

/**
 * The stop it stands at or one ahead: its glyph and its name, its phase in a tooltip on hover or
 * tap. A stop ahead holds its lit glyph under the hollow one, so lighting it only cross-fades the two.
 */
function PathStopMark({
  tip,
  at,
  failed,
  pulse,
  band,
  waits,
  open,
  onOpenChange,
}: {
  readonly tip: PhaseTip;
  readonly at: PathStop;
  readonly failed: boolean;
  readonly pulse: boolean;
  readonly band: BandPart | undefined;
  /** The work waits on the reader: the stop it stands at wears their mark. */
  readonly waits: boolean;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}) {
  const i = tip.stop;
  const ahead = i > at;
  const lit = band === undefined ? undefined : "";
  return (
    <Tooltip onOpenChange={onOpenChange} open={open}>
      <TooltipTrigger
        render={
          <Button className="cursor-default" onClick={() => onOpenChange(!open)} variant="bare" />
        }
      >
        <span
          className={cn("flex items-center gap-1 rounded-full px-1.5 py-0.5", MOVE, BAND)}
          data-band={band}
        >
          <span
            className={cn(
              "grid",
              i === at && pulse && "animate-status-pulse motion-reduce:animate-none",
            )}
          >
            <span
              className={cn(
                "col-start-1 row-start-1 flex",
                ahead && cn("data-lit:opacity-0 data-lit:duration-200", MOVE),
              )}
              data-lit={lit}
            >
              <StopGlyph
                label={tip.name}
                stop={ahead ? 0 : glyphStop(i)}
                tone={i === at ? (failed ? "failed" : "own") : "muted"}
                waits={i === at && waits}
              />
            </span>
            {ahead ? (
              <span
                aria-hidden="true"
                className={cn(
                  "col-start-1 row-start-1 flex opacity-0 data-lit:opacity-100 data-lit:duration-200",
                  MOVE,
                )}
                data-lit={lit}
              >
                <StopGlyph label={tip.name} stop={glyphStop(i)} />
              </span>
            ) : null}
          </span>
          <span
            className={cn(
              "text-caption whitespace-nowrap",
              i === at
                ? "font-medium text-foreground"
                : cn("text-muted-foreground data-lit:text-foreground data-lit:duration-200", MOVE),
            )}
            data-lit={lit}
          >
            {tip.name}
          </span>
        </span>
      </TooltipTrigger>
      <TooltipPopup align="center" side="bottom" variant="rich">
        <PhaseTipBody tip={tip} />
      </TooltipPopup>
    </Tooltip>
  );
}

/**
 * The line between two stops; on a press's move it carries the arrow, which draws from the stop it
 * stands at toward the one the press takes it to (`arrow` counts its pieces from there, `head`
 * marks the last of `head` pieces, where its point stands). Between stops behind it is a short
 * walked line.
 */
function Connector({
  behind,
  walked,
  band,
  arrow,
  head,
}: {
  readonly behind: boolean;
  readonly walked: boolean;
  readonly band: boolean;
  readonly arrow: number | undefined;
  readonly head: number | undefined;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative flex shrink-0 items-center self-stretch",
        behind ? "w-1.5" : "w-3 sm:w-5",
        MOVE,
        BAND,
      )}
      data-band={band ? "mid" : undefined}
    >
      <span className={cn("h-px w-full", walked ? "bg-foreground/35" : "bg-foreground/12")} />
      <span
        className={cn(
          "absolute inset-x-0 top-1/2 h-px origin-left scale-x-0 bg-foreground/70 opacity-0 data-arrow:scale-x-100 data-arrow:opacity-100 data-arrow:duration-200 data-[arrow=2]:delay-100",
          MOVE,
        )}
        data-arrow={arrow}
      />
      <ChevronRightIcon
        className={cn(
          "absolute -right-1 top-1/2 size-3 -translate-y-1/2 text-foreground/70 opacity-0 data-head:opacity-100 data-[head=1]:delay-150 data-[head=2]:delay-250",
          MOVE,
        )}
        data-head={head}
      />
    </span>
  );
}

/**
 * In progress · In review · Merged · Live, forward from where it stands: stops behind shrink to a
 * dot. With `toward`, the arrow draws from where it stands to the stop a hovered press (or the card
 * moving on by itself) takes it to, and the stops it moves through stand in one tinted band. The
 * move only paints: no stop, connector or line moves.
 */
function Path({
  at,
  failed,
  pulse,
  tips,
  toward,
  waits,
}: {
  readonly at: PathStop;
  readonly failed: boolean;
  readonly pulse: boolean;
  readonly tips: ReadonlyArray<PhaseTip>;
  readonly toward?: PathStop | undefined;
  readonly waits: boolean;
}) {
  const [openTip, setOpenTip] = useState<PathStop | undefined>(undefined);
  const to = toward !== undefined && toward > at ? toward : undefined;
  const inBand = (i: number) => to !== undefined && i > at && i <= to;
  const bandPart = (i: number): BandPart | undefined =>
    to === undefined || !inBand(i)
      ? undefined
      : to === at + 1
        ? "both"
        : i === at + 1
          ? "start"
          : i === to
            ? "end"
            : "mid";
  return (
    <div className="-ms-1.5 flex min-w-0 flex-wrap items-center gap-y-1" data-slot="path">
      {tips.map((tip) => (
        <Fragment key={tip.stop}>
          {tip.stop === 0 ? null : (
            <Connector
              arrow={
                to !== undefined && tip.stop > at && tip.stop <= to ? tip.stop - at : undefined
              }
              band={inBand(tip.stop - 1) && inBand(tip.stop)}
              behind={tip.stop < at}
              head={tip.stop === to ? to - at : undefined}
              walked={tip.stop <= at}
            />
          )}
          {tip.stop < at ? (
            <PassedStop tip={tip} />
          ) : (
            <PathStopMark
              at={at}
              band={bandPart(tip.stop)}
              failed={failed}
              onOpenChange={(open) => setOpenTip(open ? tip.stop : undefined)}
              open={openTip === tip.stop}
              pulse={pulse}
              tip={tip}
              waits={waits}
            />
          )}
        </Fragment>
      ))}
    </div>
  );
}

/** A stop's phase: what it is, where the work is, what happens there and what it means. */
function PhaseTipBody({ tip }: { readonly tip: PhaseTip }) {
  return (
    <div className="grid w-[300px] max-w-full gap-3 px-1.5 py-2">
      <div className="flex items-center gap-2.5">
        <StopGlyph label={tip.name} size="lg" stop={glyphStop(tip.stop)} />
        <div className="grid">
          <Text variant="heading">{tip.name}</Text>
          <Text variant="note">{tip.head}</Text>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {tip.places.map((place, i) => (
          <span className="flex items-center gap-1" key={place}>
            {i === 0 ? null : <ChevronRightIcon className="size-3 text-muted-foreground/60" />}
            <span
              className={cn(
                "rounded-mark border px-1.5 py-px text-2xs",
                i === tip.place
                  ? "border-foreground/25 bg-foreground/5 font-medium text-foreground"
                  : "border-transparent text-muted-foreground",
              )}
            >
              {place}
            </span>
          </span>
        ))}
      </div>
      <div className="grid gap-0.5">
        <Text variant="label">{CHANGE_CARD_WORDS.happens}</Text>
        <Text variant="description">{tip.happens}</Text>
      </div>
      <div className="grid gap-0.5">
        <Text variant="label">{CHANGE_CARD_WORDS.means}</Text>
        <Text variant="description">{tip.means}</Text>
      </div>
      <div className="border-t pt-2">
        <Text variant="note">{tip.foot}</Text>
      </div>
    </div>
  );
}
