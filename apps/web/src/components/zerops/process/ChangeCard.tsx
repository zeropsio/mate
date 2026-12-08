/**
 * A change's card under its Mate's answer (`changeCard`): a picture of its site that opens it
 * beside the conversation, `#N` that opens its detail, its title, minimise and ···; its path, In
 * progress · In review · Merged · Live, each stop's phase in a tooltip; the line under the path,
 * which says what a hovered (or, on a phone, long-pressed) Accept or Merge does while the stops it
 * moves the card through stand in one tinted band; its presses; its check running in the card; and,
 * once merged, what comes next as quiet rows. Minimised, it is one row. What a press does is the
 * caller's.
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
  PanelRightIcon,
  SquareIcon,
} from "lucide-react";
import { Fragment, useMemo, useRef, useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Chip } from "~/components/ui/chip";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "~/components/ui/menu";
import { PictureFrame } from "~/components/ui/picture-frame";
import { Progress } from "~/components/ui/progress";
import { Row } from "~/components/ui/row";
import { StopGlyph, type StopGlyphTone, type StopIndex } from "~/components/ui/stops";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";

/** How long a finger rests on a press before it shows where the press takes the card. */
const LONG_PRESS_MS = 450;

export interface ChangeCardSite {
  /** The address its picture shows; none until its site serves. */
  readonly url?: string | undefined;
  /** Its address is still being read: the frame waits. Read and absent, the card draws no picture. */
  readonly reading?: boolean | undefined;
  /** Opens the site in the side panel. */
  readonly onOpen?: (() => void) | undefined;
  /** The side panel shows it now. */
  readonly beside?: boolean | undefined;
}

export interface ChangeCardProps {
  /** The moment it stands at (`changeWorkProcess`), for whom, with what its application offers. */
  readonly process: WorkProcess;
  readonly reader: ProcessReader;
  readonly facts: ChangeCardFacts;
  readonly number: number;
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
  /** The caller's clock, for a still picture of a run. */
  readonly nowMs?: number | undefined;
}

const glyphTone = (tone: ChangeCardModel["tone"]): StopGlyphTone =>
  tone === "failed" ? "failed" : tone === "attention" ? "attention" : "own";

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

function MinimisedCard({ model, number, title, onMinimised, onOpen }: DrawnProps) {
  const name = model.tips[model.at]?.name ?? "";
  return (
    <Card data-change-card="minimised" variant="default">
      <div className="flex min-w-0 items-center gap-2 px-3 py-2.5 sm:px-4">
        <StopGlyph label={name} stop={(model.at + 1) as StopIndex} tone={glyphTone(model.tone)} />
        <NumberChip number={number} onOpen={onOpen} />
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

function NumberChip({ number, onOpen }: { readonly number: number; readonly onOpen: () => void }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label={CHANGE_CARD_WORDS.open(number)}
            className="shrink-0"
            onClick={onOpen}
            variant="bare"
          />
        }
      >
        <Chip form="change">{`#${String(number)}`}</Chip>
      </TooltipTrigger>
      <TooltipPopup>{CHANGE_CARD_WORDS.open(number)}</TooltipPopup>
    </Tooltip>
  );
}

function OpenCard({
  model,
  number,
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
}: DrawnProps) {
  // The press hovered or long-pressed: the band and the line say where it takes the card.
  const [hovered, setHovered] = useState<ChangeCardPress | undefined>(undefined);
  const shown = pressing ? undefined : hovered;
  const run = model.run;
  const pictured = site.url !== undefined || site.reading === true;
  return (
    <Card className="@container" data-change-card={model.at} variant="default">
      <div className="grid min-w-0 gap-3 px-3 py-3.5 sm:px-4">
        <div className="flex min-w-0 items-start gap-2">
          <span className="flex h-6 items-center">
            <NumberChip number={number} onOpen={onOpen} />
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
          <CardMenu number={number} onClose={onClose} onCopyLink={onCopyLink} />
        </div>
        <div
          className={cn(
            "grid min-w-0 gap-3",
            pictured && "@lg:grid-cols-[240px_minmax(0,1fr)] @lg:gap-4",
          )}
        >
          {pictured ? <Picture model={model} number={number} site={site} /> : null}
          <div className="grid min-w-0 content-start gap-2.5">
            <Path
              at={model.at}
              pulse={model.pulse || pressing}
              tips={model.tips}
              tone={model.tone}
              toward={shown?.toward}
            />
            <div className="min-h-5">
              {shown?.leads === undefined ? (
                run === undefined ? (
                  <Text variant={model.tone === "failed" ? "error" : "remark"}>{model.word}</Text>
                ) : null
              ) : (
                <Leads press={shown} stop={model.tips[shown.toward ?? model.at]?.name ?? ""} />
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
          </div>
        </div>
        {model.offers.length === 0 ? null : (
          <div className="grid gap-0.5 border-t pt-2">
            {model.offers.map((offer) => (
              <Row
                key={offer.act}
                line={offer.line}
                lineWraps
                meta={<ChevronRightIcon aria-hidden="true" className="size-4" />}
                pressable
                render={<button onClick={() => onOffer(offer.act)} type="button" />}
                size="sm"
                title={offer.title}
              />
            ))}
          </div>
        )}
      </div>
    </Card>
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

/** Its site, scaled into the frame; a press, or Open beside, opens it in the side panel. */
function Picture({
  model,
  number,
  site,
}: {
  readonly model: ChangeCardModel;
  readonly number: number;
  readonly site: ChangeCardSite;
}) {
  const says =
    model.shows === "draft" ? CHANGE_CARD_WORDS.draftShows(number) : CHANGE_CARD_WORDS.previewShows;
  return (
    <div className="grid min-w-0 content-start gap-1.5">
      <PictureFrame
        className="aspect-video w-full"
        render={
          site.onOpen === undefined ? undefined : (
            <Button aria-label={says} onClick={site.onOpen} variant="bare" />
          )
        }
        waiting={site.url === undefined}
      >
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
      <div className="flex min-w-0 items-center gap-1">
        <Text className="min-w-0 flex-1" truncate variant="note">
          {says}
        </Text>
        {site.onOpen === undefined ? null : (
          <Button onClick={site.onOpen} size="xs" variant="ghost-aside">
            <PanelRightIcon />
            {site.beside === true ? CHANGE_CARD_WORDS.shownBeside : CHANGE_CARD_WORDS.openBeside}
          </Button>
        )}
      </div>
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

/** The hovered press's consequence, where the state line stood: press → stop · what it does. */
function Leads({ press, stop }: { readonly press: ChangeCardPress; readonly stop: string }) {
  return (
    <Text variant="remark">
      <span className="font-medium text-foreground">{press.label}</span>
      {" → "}
      <span className="font-medium text-foreground">{stop}</span>
      {` · ${press.leads ?? ""}`}
    </Text>
  );
}

/** One stop on the path: its glyph and its name, its phase in a tooltip on hover or tap. */
function PathStopMark({
  tip,
  at,
  tone,
  pulse,
  ahead,
  open,
  onOpenChange,
}: {
  readonly tip: PhaseTip;
  readonly at: PathStop;
  readonly tone: ChangeCardModel["tone"];
  readonly pulse: boolean;
  readonly ahead: boolean;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}) {
  const i = tip.stop;
  const reached = i <= at || ahead;
  return (
    <Tooltip onOpenChange={onOpenChange} open={open}>
      <TooltipTrigger
        render={
          <Button className="cursor-default" onClick={() => onOpenChange(!open)} variant="bare" />
        }
      >
        <span className="flex items-center gap-1">
          <span
            className={cn(
              "flex",
              i === at && pulse && "animate-status-pulse motion-reduce:animate-none",
            )}
          >
            <StopGlyph
              label={tip.name}
              stop={(reached ? i + 1 : 0) as StopIndex}
              tone={i === at ? glyphTone(tone) : ahead ? "own" : "muted"}
            />
          </span>
          <span
            className={cn(
              "text-caption whitespace-nowrap",
              i === at
                ? "font-medium text-foreground"
                : ahead
                  ? "text-foreground"
                  : "text-muted-foreground",
            )}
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

function Connector({ lit, dashed }: { readonly lit: boolean; readonly dashed: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "w-3 shrink-0 sm:w-5",
        dashed
          ? "border-t border-dashed border-primary/60"
          : lit
            ? "h-px bg-foreground/35"
            : "h-px bg-foreground/12",
      )}
    />
  );
}

/**
 * In progress · In review · Merged · Live, where it stands; with `toward`, the stops a hovered
 * press moves it through stand together in one tinted band.
 */
function Path({
  at,
  tone,
  pulse,
  tips,
  toward,
}: {
  readonly at: PathStop;
  readonly tone: ChangeCardModel["tone"];
  readonly pulse: boolean;
  readonly tips: ReadonlyArray<PhaseTip>;
  readonly toward?: PathStop | undefined;
}) {
  const [openTip, setOpenTip] = useState<PathStop | undefined>(undefined);
  const inBand = (i: number) => toward !== undefined && i > at && i <= toward;
  const mark = (tip: PhaseTip) => (
    <PathStopMark
      ahead={inBand(tip.stop)}
      at={at}
      key={tip.stop}
      onOpenChange={(open) => setOpenTip(open ? tip.stop : undefined)}
      open={openTip === tip.stop}
      pulse={pulse}
      tip={tip}
      tone={tone}
    />
  );
  const band = tips.filter((tip) => inBand(tip.stop));
  const before = tips.filter((tip) => tip.stop <= at);
  const after = tips.filter((tip) => tip.stop > at && !inBand(tip.stop));
  const run = (group: ReadonlyArray<PhaseTip>, lit: boolean): ReactNode =>
    group.map((tip, index) => (
      <Fragment key={tip.stop}>
        {index === 0 ? null : <Connector dashed={false} lit={lit} />}
        {mark(tip)}
      </Fragment>
    ));
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-y-1" data-slot="path">
      <span className="flex items-center gap-1.5 sm:gap-2">{run(before, true)}</span>
      {band.length === 0 ? null : (
        <>
          <span className="flex items-center px-1.5 sm:px-2">
            <Connector dashed lit={false} />
          </span>
          <span
            className="-my-1 flex items-center gap-1.5 rounded-full bg-primary/10 px-2 py-1 ring-1 ring-primary/30 ring-inset sm:gap-2"
            data-slot="path-band"
          >
            {band.map((tip, index) => (
              <Fragment key={tip.stop}>
                {index === 0 ? null : <Connector dashed lit={false} />}
                {mark(tip)}
              </Fragment>
            ))}
          </span>
        </>
      )}
      {after.length === 0 ? null : (
        <span className="flex items-center gap-1.5 ps-1.5 sm:gap-2 sm:ps-2">
          <Connector dashed={false} lit={false} />
          {run(after, false)}
        </span>
      )}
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
