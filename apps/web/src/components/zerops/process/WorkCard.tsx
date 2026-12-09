/**
 * A piece of work's card in its Mate's conversation. Its head is `workCardHead`'s (who or what
 * leads it, its title, `#N` once a Draft exists, the line and its word, ··· for Drop) and its body
 * the process block (`ProcessBlock`). A task waiting its turn folds to one Up next row. What a
 * press does is the caller's (`onPress`).
 */
import type { ProcessPress, ProcessReader } from "@t3tools/client-runtime/zerops/work/processSteps";
import {
  pieceCardHead,
  upNextWork,
  workCardHead,
  type ChapterStanding,
  type PieceCardInput,
  type UpNextWork,
  type WorkCardInput,
  type WorkCardLead,
  type WorkStanding,
} from "@t3tools/client-runtime/zerops/work/workCard";
import { STOP_WORDS, WORK_CARD_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { EllipsisIcon } from "lucide-react";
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

/** An Up next row's title, wrapping to as many lines as it needs, a press where it opens the brief. */
function Title({
  title,
  onOpen,
}: {
  readonly title: string;
  readonly onOpen?: (() => void) | undefined;
}) {
  const words = <span className="min-w-0 text-start whitespace-normal">{title}</span>;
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

/** A task taken into the Mate that waits its turn, folded to one row: its glyph, its title, Up next. */
function UpNextFolded({
  upNext,
  onOpen,
}: {
  readonly upNext: UpNextWork;
  readonly onOpen?: (() => void) | undefined;
}) {
  return (
    <Card data-work-folded="" variant="flat">
      <div className="grid min-w-0 px-3 py-4 sm:px-4">
        <HeadRow
          tall
          end={<Text variant="remark">{upNext.word}</Text>}
          lead={<StopGlyph label={upNext.stopName} stop={upNext.stop} tone="own" />}
          title={<Title onOpen={onOpen} title={upNext.title} />}
        />
      </div>
    </Card>
  );
}

/** A task taken into the Mate that waits its turn: the folded Up next row; its title opens its brief. */
export function UpNextRow({
  title,
  onOpen,
}: {
  readonly title: string;
  readonly onOpen?: (() => void) | undefined;
}) {
  const upNext = useMemo(() => upNextWork(title), [title]);
  return <UpNextFolded onOpen={onOpen} upNext={upNext} />;
}
