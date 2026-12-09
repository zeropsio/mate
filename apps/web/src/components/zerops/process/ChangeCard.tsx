/**
 * A change's card under its Mate's answer (`changeCard`): a picture of its site that opens it
 * beside the conversation, named under it by which version it shows, its token's mark (`ChangeMark`:
 * its stop's glyph and `#N` in its ink, as the reply and the side panel name it) that opens its
 * detail, its title, minimise and ···; its path, In
 * progress · In review · Merged · Live, each stop's phase in a tooltip; the line under the path,
 * which says what a hovered (or, on a phone, long-pressed) Accept or Merge does while an arrow draws
 * from where the card stands to where the press takes it and the stops it moves through stand in one
 * tinted band; its presses; its check running in the card; and, once merged, what may come next as
 * one quiet line of words. A hover only paints: nothing on the card moves or changes size. Minimised, it is one
 * row. What a press does is the caller's.
 */
import {
  CHANGE_CARD_WORDS,
  changeCard,
  type ChangeCardFacts,
  type ChangeCardModel,
  type ChangeCardOffer,
  type ChangeCardPress,
  type PathStop,
  type PhaseTip,
} from "@t3tools/client-runtime/zerops/work/changeCard";
import type { ChangeTokenFace } from "@t3tools/client-runtime/zerops/work/changeToken";
import type {
  ProcessAct,
  ProcessReader,
  WorkProcess,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import {
  ChevronRightIcon,
  ChevronsDownUpIcon,
  ChevronsUpDownIcon,
  EllipsisIcon,
  SquareIcon,
} from "lucide-react";
import { Fragment, useMemo, useRef, useState, type ReactNode } from "react";

import { Button, InlineButton } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "~/components/ui/menu";
import { PictureFrame } from "~/components/ui/picture-frame";
import { Progress } from "~/components/ui/progress";
import { StopGlyph, type StopGlyphTone, type StopIndex } from "~/components/ui/stops";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";
import { ChangeMark } from "../ChangeToken";

/** How long a finger rests on a press before it shows where the press takes the card. */
const LONG_PRESS_MS = 450;

export interface ChangeCardSite {
  /** The address its picture shows; none until its site serves. */
  readonly url?: string | undefined;
  /** Its address is still being read: the frame waits. Read and absent, the card draws no picture. */
  readonly reading?: boolean | undefined;
  /** Opens the site in the side panel. */
  readonly onOpen?: (() => void) | undefined;
}

export interface ChangeCardProps {
  /** The moment it stands at (`changeWorkProcess`), for whom, with what its application offers. */
  readonly process: WorkProcess;
  readonly reader: ProcessReader;
  readonly facts: ChangeCardFacts;
  /** Its token's face (`useChangeTokenFace`): the reply, the side panel and the card wear one. */
  readonly face: ChangeTokenFace;
  readonly title: string;
  readonly site: ChangeCardSite;
  readonly minimised: boolean;
  readonly onMinimised: (minimised: boolean) => void;
  /** Opens the change's detail. */
  readonly onOpen: () => void;
  readonly onPress: (act: ProcessAct) => void;
  readonly onStop?: (() => void) | undefined;
  readonly onOffer: (act: ChangeCardOffer["act"]) => void;
  readonly onCopyLink?: (() => void) | undefined;
  /** Close, where HQ offers it the reader. */
  readonly onClose?: (() => void) | undefined;
  /** A press under way: its stop breathes and the presses wait. */
  readonly pressing?: boolean | undefined;
  /** HQ asks the reader for its next step: the stop it stands at wears their mark. */
  readonly waits?: boolean | undefined;
  /** The caller's clock, for a still picture of a run. */
  readonly nowMs?: number | undefined;
}

const glyphTone = (tone: ChangeCardModel["tone"]): StopGlyphTone =>
  tone === "failed" ? "failed" : "own";

export function ChangeCard({ process, reader, facts, ...props }: ChangeCardProps) {
  const model = useMemo(() => changeCard(process, reader, facts), [facts, process, reader]);
  return props.minimised ? (
    <MinimisedCard {...props} model={model} />
  ) : (
    <OpenCard {...props} model={model} />
  );
}

type DrawnProps = Omit<ChangeCardProps, "process" | "reader" | "facts"> & {
  readonly model: ChangeCardModel;
};

function MinimisedCard({ model, face, title, onMinimised, onOpen, waits }: DrawnProps) {
  return (
    <Card data-change-card="minimised" variant="default">
      <div className="flex min-w-0 items-center gap-2 px-3 py-2.5 sm:px-4">
        <NumberChip face={face} onOpen={onOpen} waits={waits === true} />
        <Text className="min-w-0 flex-1" truncate variant="heading">
          {title}
        </Text>
        <Text className="hidden max-w-[45%] shrink-0 sm:block" truncate variant="meta">
          {model.word}
        </Text>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-label={CHANGE_CARD_WORDS.expand}
                onClick={() => onMinimised(false)}
                size="icon-sm"
                variant="ghost"
              />
            }
          >
            <ChevronsUpDownIcon />
          </TooltipTrigger>
          <TooltipPopup>{CHANGE_CARD_WORDS.expand}</TooltipPopup>
        </Tooltip>
      </div>
    </Card>
  );
}

/** Its token's mark, glyph and `#N` in its stop's ink, which opens its detail. */
function NumberChip({
  face,
  onOpen,
  waits = false,
}: {
  readonly face: ChangeTokenFace;
  readonly onOpen: () => void;
  readonly waits?: boolean;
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

function OpenCard({
  model,
  face,
  title,
  site,
  onMinimised,
  onOpen,
  onPress,
  onStop,
  onOffer,
  onCopyLink,
  onClose,
  pressing = false,
  nowMs,
  waits = false,
}: DrawnProps) {
  // The press hovered or long-pressed: the arrow, the band and the line say where it takes the card.
  const [hovered, setHovered] = useState<ChangeCardPress | undefined>(undefined);
  const shown = pressing ? undefined : hovered;
  const run = model.run;
  const pictured = site.url !== undefined || site.reading === true;
  return (
    <Card className="@container" data-change-card={model.at} variant="default">
      <div className="grid min-w-0 gap-3 px-3 py-3.5 sm:px-4">
        <div className="flex min-w-0 items-start gap-2">
          <span className="flex h-6 items-center">
            <NumberChip face={face} onOpen={onOpen} />
          </span>
          <Text className="line-clamp-2 min-w-0 flex-1" render={<h3 />} variant="headline">
            {title}
            {model.crewName === undefined ? null : (
              <>
                {" "}
                <span className="font-normal whitespace-nowrap text-muted-foreground">{`· ${model.crewName}`}</span>
              </>
            )}
          </Text>
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  aria-label={CHANGE_CARD_WORDS.minimise}
                  onClick={() => onMinimised(true)}
                  size="icon-sm"
                  variant="ghost"
                />
              }
            >
              <ChevronsDownUpIcon />
            </TooltipTrigger>
            <TooltipPopup>{CHANGE_CARD_WORDS.minimise}</TooltipPopup>
          </Tooltip>
          <CardMenu number={face.number} onClose={onClose} onCopyLink={onCopyLink} />
        </div>
        <div
          className={cn(
            "grid min-w-0 gap-3",
            pictured && "@lg:grid-cols-[240px_minmax(0,1fr)] @lg:gap-4",
          )}
        >
          {pictured ? <Picture model={model} site={site} /> : null}
          <div className="grid min-w-0 content-start gap-2.5">
            <Path
              at={model.at}
              pulse={model.pulse || pressing}
              tips={model.tips}
              tone={model.tone}
              toward={shown?.toward}
              waits={waits}
            />
            {/* The state word and each press's consequence share one cell, sized for the longest:
                a hover only cross-fades them, so the presses under it never move. */}
            <div className="grid min-h-5">
              <LineLayer shown={shown?.leads === undefined}>
                {run === undefined && model.line !== undefined ? (
                  <Text variant={model.tone === "failed" ? "error" : "remark"}>{model.line}</Text>
                ) : null}
              </LineLayer>
              {model.presses.map((press) =>
                press.leads === undefined ? null : (
                  <LineLayer key={press.act} shown={shown?.act === press.act}>
                    <Text variant="remark">{press.leads}</Text>
                  </LineLayer>
                ),
              )}
            </div>
            {run === undefined ? null : (
              <div className="grid gap-2">
                <div className="flex min-w-0 items-start gap-2">
                  <Progress
                    at={run.at}
                    className="min-w-0 flex-1"
                    identity={run.label}
                    label={run.label}
                    nowMs={nowMs}
                    startedAtMs={run.startedAt === undefined ? null : Date.parse(run.startedAt)}
                    steps={run.steps}
                  />
                  {onStop === undefined || !model.stoppable ? null : (
                    <Button onClick={onStop} size="sm" variant="ghost-muted">
                      <SquareIcon /> {CHANGE_CARD_WORDS.stop}
                    </Button>
                  )}
                </div>
                <Text variant="note">{CHANGE_CARD_WORDS.leaveRuns}</Text>
              </div>
            )}
            {model.presses.length === 0 ? null : (
              <div className="flex flex-wrap gap-2">
                {model.presses.map((press) => (
                  <PathPress
                    disabled={pressing}
                    key={press.act}
                    onHover={setHovered}
                    onPress={onPress}
                    press={press}
                  />
                ))}
              </div>
            )}
            {model.offers.length === 0 ? null : <Offers offers={model.offers} onOffer={onOffer} />}
          </div>
        </div>
      </div>
    </Card>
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
  onCopyLink,
  onClose,
}: {
  readonly number: number;
  readonly onCopyLink?: (() => void) | undefined;
  readonly onClose?: (() => void) | undefined;
}) {
  if (onCopyLink === undefined && onClose === undefined) return null;
  return (
    <Menu modal={false}>
      <MenuTrigger
        render={<Button aria-label={CHANGE_CARD_WORDS.more} size="icon-sm" variant="ghost" />}
      >
        <EllipsisIcon aria-hidden="true" />
      </MenuTrigger>
      <MenuPopup align="end">
        {onCopyLink === undefined ? null : (
          <MenuItem onClick={onCopyLink}>{CHANGE_CARD_WORDS.copyLink}</MenuItem>
        )}
        {onCopyLink === undefined || onClose === undefined ? null : <MenuSeparator />}
        {onClose === undefined ? null : (
          <MenuItem onClick={onClose}>{CHANGE_CARD_WORDS.close(number)}</MenuItem>
        )}
      </MenuPopup>
    </Menu>
  );
}

/**
 * Its site, scaled into the frame, with which version it shows named under it; pressed, it opens
 * in the side panel, its one way there.
 */
function Picture({
  model,
  site,
}: {
  readonly model: ChangeCardModel;
  readonly site: ChangeCardSite;
}) {
  const says =
    model.shows === "draft" ? CHANGE_CARD_WORDS.draftShows : CHANGE_CARD_WORDS.previewShows;
  const frame = (
    <PictureFrame className="aspect-video w-full" waiting={site.url === undefined}>
      {site.url === undefined ? null : (
        <iframe
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 h-[400%] w-[400%] origin-top-left scale-25 border-0"
          sandbox="allow-scripts"
          src={site.url}
          tabIndex={-1}
          title={says}
        />
      )}
    </PictureFrame>
  );
  return (
    <div className="grid min-w-0 content-start gap-1.5">
      {site.onOpen === undefined ? (
        frame
      ) : (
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
      )}
      <Text truncate variant="note">
        {says}
      </Text>
    </div>
  );
}

/** A press that shows, hovered, focused or long-pressed, where it takes the card. */
function PathPress({
  press,
  disabled,
  onHover,
  onPress,
}: {
  readonly press: ChangeCardPress;
  readonly disabled: boolean;
  readonly onHover: (press: ChangeCardPress | undefined) => void;
  readonly onPress: (act: ProcessAct) => void;
}) {
  const held = useRef<{ timer: number | undefined; shown: boolean }>({
    timer: undefined,
    shown: false,
  });
  const release = () => {
    window.clearTimeout(held.current.timer);
    held.current.timer = undefined;
  };
  return (
    <Button
      // On a narrow card Accept and Merge share the row; the quiet press takes a line of its own.
      className={press.look === "quiet" ? "@max-md:basis-full" : "@max-md:flex-1"}
      disabled={disabled}
      onBlur={() => onHover(undefined)}
      onClick={() => {
        // A long press showed where it goes: lifting the finger is no press.
        if (held.current.shown) {
          held.current.shown = false;
          return;
        }
        onHover(undefined);
        onPress(press.act);
      }}
      onFocus={() => onHover(press)}
      onPointerCancel={release}
      onPointerDown={(event) => {
        if (event.pointerType !== "touch") return;
        held.current.shown = false;
        held.current.timer = window.setTimeout(() => {
          held.current.shown = true;
          onHover(press);
        }, LONG_PRESS_MS);
      }}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") onHover(press);
      }}
      onPointerLeave={(event) => {
        release();
        if (event.pointerType === "mouse") onHover(undefined);
      }}
      onPointerUp={release}
      size="md"
      variant={press.look === "quiet" ? "ghost" : press.look}
    >
      {press.label}
    </Button>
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

/**
 * One stop on the path: its glyph and its name, its phase in a tooltip on hover or tap. A stop
 * ahead holds its lit glyph under the hollow one, so lighting it only cross-fades the two.
 */
function PathStopMark({
  tip,
  at,
  tone,
  pulse,
  band,
  waits,
  open,
  onOpenChange,
}: {
  readonly tip: PhaseTip;
  readonly at: PathStop;
  readonly tone: ChangeCardModel["tone"];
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
                stop={(ahead ? 0 : i + 1) as StopIndex}
                tone={i === at ? glyphTone(tone) : "muted"}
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
                <StopGlyph label={tip.name} stop={(i + 1) as StopIndex} />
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
 * marks the last of `head` pieces, where its point stands).
 */
function Connector({
  walked,
  band,
  arrow,
  head,
}: {
  readonly walked: boolean;
  readonly band: boolean;
  readonly arrow: number | undefined;
  readonly head: number | undefined;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn("relative flex w-3 shrink-0 items-center self-stretch sm:w-5", MOVE, BAND)}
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
 * In progress · In review · Merged · Live, where it stands; with `toward`, the arrow draws from it
 * to the stop a hovered press takes it to, and the stops it moves through stand in one tinted band.
 * The move only paints: no stop, connector or line moves.
 */
function Path({
  at,
  tone,
  pulse,
  tips,
  toward,
  waits,
}: {
  readonly at: PathStop;
  readonly tone: ChangeCardModel["tone"];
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
              head={tip.stop === to ? to - at : undefined}
              walked={tip.stop <= at}
            />
          )}
          <PathStopMark
            at={at}
            band={bandPart(tip.stop)}
            onOpenChange={(open) => setOpenTip(open ? tip.stop : undefined)}
            open={openTip === tip.stop}
            pulse={pulse}
            tip={tip}
            tone={tone}
            waits={waits}
          />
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
        <StopGlyph label={tip.name} size="lg" stop={(tip.stop + 1) as StopIndex} />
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
