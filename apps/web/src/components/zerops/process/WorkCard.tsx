/**
 * A piece of work's card in its Mate's conversation, and the same card folded to one row. Its head
 * is `workCardHead`'s (who or what leads it, its title, `#N` once a Draft exists, the line and its
 * word, ··· for Drop) and its body the process block (`ProcessBlock`); folded, it is one row
 * (`foldedWork`): the stop glyph, what it is called and the step's word, or, where the step is the
 * reader's, that step small with its filled press, beside what holds the work where something does.
 * What a press does is the caller's (`onPress`).
 */
import type { ProcessPress, ProcessReader } from "@t3tools/client-runtime/zerops/work/processSteps";
import {
  foldedWork,
  pieceCardHead,
  upNextWork,
  workCardHead,
  type ChapterStanding,
  type FoldedWork,
  type PieceCardInput,
  type WorkCardInput,
  type WorkCardLead,
  type WorkStanding,
} from "@t3tools/client-runtime/zerops/work/workCard";
import { STOP_WORDS, WORK_CARD_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { EllipsisIcon, RocketIcon } from "lucide-react";
import { useLayoutEffect, useMemo, useState, type ReactNode } from "react";

import { Badge } from "~/components/ui/badge";
import { Button, InlineButton } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { stopInk, StopGlyph, Stops, type StopsTone } from "~/components/ui/stops";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";
import { MateFace } from "../primitives";
import { ProcessBlock } from "./ProcessBlock";

const NO_MENU: ReadonlyArray<WorkCardMenuItem> = [];

/**
 * What a work's or a task chapter's line says over its stop's phase ink: the failed ink where it
 * failed; any other standing, one that waits on the reader too, keeps the phase ink.
 */
export const STOPS_TONE: Readonly<Record<ChapterStanding["tone"], StopsTone>> = {
  busy: "neutral",
  attention: "neutral",
  ok: "neutral",
  quiet: "neutral",
  failed: "danger",
};

/**
 * The word beside a line: a state, so a quiet line of meta under its head's title. It takes ink
 * only where the work waits on the reader or failed.
 */
export const standingWordClass = (tone: ChapterStanding["tone"] | undefined): string =>
  cn(
    "text-line whitespace-nowrap",
    tone === "failed"
      ? "text-status-failed-text"
      : tone === "attention"
        ? "text-foreground"
        : "text-muted-foreground",
  );

/** One entry of the card's ··· menu: Drop, and whatever else its place offers. */
export interface WorkCardMenuItem {
  readonly label: string;
  readonly onSelect: () => void;
}

function Lead({ lead }: { readonly lead: WorkCardLead }) {
  switch (lead.kind) {
    case "mate":
      return (
        <MateFace shape={lead.mate.shape} size={20} state={lead.state} tint={lead.mate.tint} />
      );
    case "crew": {
      const face = lead.crew.lead ?? lead.crew.builders[0];
      return face === undefined ? null : (
        <MateFace shape={face.shape} size={20} state="idle" tint={face.tint} />
      );
    }
    case "glyph":
      return <StopGlyph label={lead.label} stop={lead.stop} tone={lead.tone} />;
  }
}

/** The line and the card's word: where the work stands. */
function Standing({
  at,
  liveStop,
}: {
  readonly at: WorkStanding;
  readonly liveStop?: boolean | undefined;
}) {
  return (
    <span className="me-1.5 flex shrink-0 items-center gap-3.5">
      <Stops
        at={at.stop - 1}
        pulse={at.pulse}
        said={`${at.stopName}, ${at.word}`}
        stops={liveStop === false ? STOP_WORDS.slice(0, 3) : STOP_WORDS}
        tone={STOPS_TONE[at.tone]}
      />
      <span className={standingWordClass(at.tone)}>{at.word}</span>
    </span>
  );
}

function MoreMenu({ items }: { readonly items: ReadonlyArray<WorkCardMenuItem> }) {
  if (items.length === 0) return null;
  return (
    <Menu>
      <MenuTrigger
        render={<Button aria-label={WORK_CARD_WORDS.menu} size="icon-sm" variant="ghost" />}
      >
        <EllipsisIcon aria-hidden="true" />
      </MenuTrigger>
      <MenuPopup align="end">
        {items.map((item) => (
          <MenuItem key={item.label} onClick={item.onSelect}>
            {item.label}
          </MenuItem>
        ))}
      </MenuPopup>
    </Menu>
  );
}

/** The card's title, a press where it opens the work's sheet, with `#N` beside it. */
function Title({
  title,
  tag,
  tagInk,
  onOpen,
  wraps = false,
}: {
  readonly title: string;
  readonly tag?: string | undefined;
  readonly tagInk?: string | undefined;
  readonly onOpen?: (() => void) | undefined;
  /** It wraps to as many lines as it needs, rather than ending in an ellipsis. */
  readonly wraps?: boolean;
}) {
  const words = (
    <span className={wraps ? "min-w-0 text-start whitespace-normal" : "min-w-0 truncate"}>
      {title}
    </span>
  );
  return (
    <Text className="flex min-w-0 items-center gap-2" render={<h3 />} variant="headline">
      {onOpen === undefined ? (
        words
      ) : (
        // The press keeps its width; its column lets a long title shrink or wrap within the row.
        <span className="grid min-w-0 grid-cols-[minmax(0,auto)]">
          <InlineButton className="min-w-0" onClick={onOpen} tone="plain">
            {words}
          </InlineButton>
        </span>
      )}
      {tag === undefined ? null : (
        <Badge>
          <span className={tagInk}>{tag}</span>
        </Badge>
      )}
    </Text>
  );
}

/** Whether `element`'s text runs past the lines it is clamped to, as it is laid out now. */
function useClamped(element: HTMLElement | null): boolean {
  const [clamped, setClamped] = useState(false);
  useLayoutEffect(() => {
    if (element === null) return;
    const measure = () => setClamped(element.scrollHeight > element.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return clamped;
}

/**
 * A card's title as its head stands it: on up to two balanced lines, then an ellipsis with the
 * whole title on hover; `#N` after its last word in its phase ink, and the crew whose work it is
 * after that, whole, in the quiet ink, going to the next line as a word does. A press over it
 * opens the work's sheet.
 */
function HeadTitle({
  title,
  tag,
  tagInk,
  crewName,
  onOpen,
}: {
  readonly title: string;
  readonly tag?: string | undefined;
  /** Its number's ink: the phase ink its stop glyph wears (`stopInk`). */
  readonly tagInk?: string | undefined;
  readonly crewName?: string | undefined;
  readonly onOpen?: (() => void) | undefined;
}) {
  const [element, setElement] = useState<HTMLHeadingElement | null>(null);
  const clamped = useClamped(element);
  const heading = (
    <Text className="line-clamp-2" render={<h3 ref={setElement} />} variant="headline">
      <span
        className={
          onOpen === undefined
            ? undefined
            : "decoration-current/40 underline-offset-3 [@media(hover:hover)]:group-hover:underline"
        }
      >
        {title}
      </span>
      {tag === undefined ? null : (
        <>
          {" "}
          <Badge>
            <span className={tagInk}>{tag}</span>
          </Badge>
        </>
      )}
      {crewName === undefined ? null : (
        <>
          {" "}
          <span className="font-normal whitespace-nowrap text-muted-foreground">{`· ${crewName}`}</span>
        </>
      )}
    </Text>
  );
  return (
    <Tooltip disabled={!clamped}>
      <div className="group relative min-w-0">
        {onOpen === undefined ? (
          <TooltipTrigger render={heading} />
        ) : (
          <>
            {heading}
            <TooltipTrigger
              render={
                <Button
                  aria-label={title}
                  className="absolute inset-0"
                  onClick={onOpen}
                  variant="bare"
                />
              }
            />
          </>
        )}
      </div>
      <TooltipPopup className="max-w-sm">{title}</TooltipPopup>
    </Tooltip>
  );
}

/** The head's row: lead in the faces' column, title on the names' edge, its end on the card's edge. */
function HeadRow({
  lead,
  title,
  end,
  tall = false,
}: {
  readonly lead: ReactNode;
  readonly title: ReactNode;
  readonly end?: ReactNode;
  /** A folded row's: it stands as tall as a press on the attention ground. */
  readonly tall?: boolean;
}) {
  return (
    // A card's title may take two lines: its lead and its end stand on its first.
    <div
      className={cn(
        "grid min-w-0 grid-cols-[20px_minmax(0,1fr)_auto] gap-x-2",
        tall ? "min-h-7 items-center" : "min-h-6 items-start",
      )}
    >
      <span className="flex h-6 items-center justify-center">{lead}</span>
      <div className="min-w-0">{title}</div>
      <div className="flex min-h-6 min-w-0 items-center justify-end gap-1.5">{end}</div>
    </div>
  );
}

/** A crew piece's card (`PieceCardInput`) rather than a whole work's. */
const isPieceCard = (card: WorkCardInput | PieceCardInput): card is PieceCardInput =>
  card.process.process === "piece";

export interface WorkCardProps {
  /** A piece of work, or one crew piece of a task in its builder's own conversation. */
  readonly card: WorkCardInput | PieceCardInput;
  readonly reader: ProcessReader;
  /** Runs a press of its process block, by `press.act`. */
  readonly onPress?: ((press: ProcessPress) => void) | undefined;
  /** Opens the work's sheet from its title. */
  readonly onOpen?: (() => void) | undefined;
  /** Its ··· menu; none: no ···. */
  readonly menu?: ReadonlyArray<WorkCardMenuItem> | undefined;
  /** It stands in the conversation, whose indicator counts it: what waits is drawn named. */
  readonly named?: boolean | undefined;
}

/** The work's card: its head, and the process block of the stop it stands at under it. */
export function WorkCard({
  card,
  reader,
  onPress,
  onOpen,
  menu = NO_MENU,
  named = false,
}: WorkCardProps) {
  const head = useMemo(
    () => (isPieceCard(card) ? pieceCardHead(card) : workCardHead(card, reader)),
    [card, reader],
  );
  return (
    <Card data-work-card={card.process.at} variant="flat">
      <div className="grid min-w-0 gap-3 px-3 py-3.5 sm:px-4">
        <HeadRow
          end={
            <>
              {head.line === undefined ? null : (
                <Standing
                  at={head.line}
                  liveStop={isPieceCard(card) ? undefined : card.process.liveStop}
                />
              )}
              <MoreMenu items={menu} />
            </>
          }
          lead={<Lead lead={head.lead} />}
          title={
            <HeadTitle
              crewName={head.crewName}
              onOpen={onOpen}
              tag={head.tag}
              tagInk={
                head.lead.kind === "glyph" ? stopInk(head.lead.stop, head.lead.tone) : undefined
              }
              title={head.title}
            />
          }
        />
        <ProcessBlock
          named={named}
          onPress={onPress}
          process={card.process}
          reader={reader}
          said={head.said}
          standing={head.line?.word}
        />
      </div>
    </Card>
  );
}

/** The reader's step as its one filled press, its sentence on hover. */
function StepPress({
  press,
  onPress,
}: {
  readonly press: ProcessPress;
  readonly onPress?: ((press: ProcessPress) => void) | undefined;
}) {
  const button = (
    <Button onClick={() => onPress?.(press)} size="sm" variant="primary">
      {press.label}
    </Button>
  );
  return press.tip === undefined ? (
    button
  ) : (
    <Tooltip>
      <TooltipTrigger render={button} />
      <TooltipPopup>{press.tip}</TooltipPopup>
    </Tooltip>
  );
}

function FoldedEnd({
  folded,
  onPress,
}: {
  readonly folded: FoldedWork;
  readonly onPress?: ((press: ProcessPress) => void) | undefined;
}) {
  const { end } = folded;
  switch (end.kind) {
    case "press":
      return <StepPress onPress={onPress} press={end.press} />;
    case "need":
      return (
        <span className="text-line font-medium whitespace-nowrap text-status-attention-text">
          {end.text}
        </span>
      );
    case "release":
      return (
        <Text className="flex items-center gap-1.5" variant="remark">
          <RocketIcon aria-hidden="true" className="size-3.5" />
          {end.tag}
        </Text>
      );
    case "word":
      return <Text variant="remark">{end.text}</Text>;
  }
}

export interface FoldedWorkRowProps {
  readonly card: WorkCardInput;
  readonly reader: ProcessReader;
  readonly onPress?: ((press: ProcessPress) => void) | undefined;
  /** Opens the work's sheet from its title. */
  readonly onOpen?: (() => void) | undefined;
}

/** One folded row: its glyph, what it is called, and its end; on the attention ground when it waits. */
function FoldedRow({
  folded,
  onPress,
  onOpen,
  wraps = false,
}: {
  readonly folded: FoldedWork;
  readonly onPress?: ((press: ProcessPress) => void) | undefined;
  readonly onOpen?: (() => void) | undefined;
  /** Its title wraps (`Title`'s `wraps`): an Up next row's, whose title is all it says. */
  readonly wraps?: boolean;
}) {
  return (
    <Card
      data-work-folded=""
      tone={folded.waits ? "attention" : "default"}
      variant={folded.waits ? "wash" : "flat"}
    >
      <div className="grid min-w-0 px-3 py-4 sm:px-4">
        <HeadRow
          tall
          end={
            <>
              {folded.word === undefined ? null : (
                <span className="text-prose min-w-0 truncate">{folded.word}</span>
              )}
              <FoldedEnd folded={folded} onPress={onPress} />
            </>
          }
          lead={<StopGlyph label={folded.stopName} stop={folded.stop} tone={folded.tone} />}
          title={
            <Title
              onOpen={onOpen}
              tag={folded.tag}
              tagInk={stopInk(folded.stop, folded.tone)}
              title={folded.title}
              wraps={wraps}
            />
          }
        />
      </div>
    </Card>
  );
}

/** A work's card folded to one row, as an older chapter keeps it (`foldedWork`). */
export function FoldedWorkRow({ card, reader, onPress, onOpen }: FoldedWorkRowProps) {
  const folded = useMemo(() => foldedWork(card, reader), [card, reader]);
  return <FoldedRow folded={folded} onOpen={onOpen} onPress={onPress} />;
}

/** A task taken into the Mate that waits its turn: the folded Up next row; its title opens its brief. */
export function UpNextRow({
  title,
  onOpen,
}: {
  readonly title: string;
  readonly onOpen?: (() => void) | undefined;
}) {
  const folded = useMemo(() => upNextWork(title), [title]);
  return <FoldedRow folded={folded} onOpen={onOpen} wraps />;
}
