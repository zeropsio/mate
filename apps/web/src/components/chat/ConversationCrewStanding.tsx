/**
 * The crew's one press on the conversation's line, after its faces: the crew's current run told
 * as its card tells it (the owner, 2026-12-02). While nothing waits on you, quiet: a short meter
 * of the run's pieces in the Mate's code and its two figures, or a word before any piece. While
 * something of the crew waits on you, amber, with the face of whom it is about and what waits in
 * words — the face alone where the header is narrow.
 *
 * Its popover is the run's card without its frame, compact and literal: the crew's faces, one row
 * of what waits on you with its one press, one line of how far the run is, one quiet line of what
 * it used of its limits while it runs, and its pieces as rows behind a disclosure beside the Crew
 * tab. While a crewmate outside the run needs you, the rows say who and for what instead.
 *
 * It draws `crewStripPress` and `crewRunNow`'s answers and decides nothing; a change of either
 * redraws in place and never moves the faces before it.
 */
import { CREW_STRIP_OPEN_TAB, crewPossessive } from "@t3tools/client-runtime/zerops/crew/phrases";
import { ArrowRightIcon, ChevronDownIcon } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";

import { Button, InlineButton } from "~/components/ui/button";
import { Meter } from "~/components/ui/meter";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { Separator } from "~/components/ui/separator";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import type { CrewStripAsked, CrewStripPress } from "~/components/zerops/crew/CrewStrip.logic";

import { CrewFold } from "../ask/CrewReport";
import {
  FoldChevron,
  Notice,
  NoticeRow,
  PieceList,
  ProgressLine,
  Press,
  Roster,
  Usage,
  foldWords,
} from "../ask/CrewRunCard";
import {
  type CrewRunCard,
  type CrewRunPiece,
  type CrewRunPress,
  crewRunPressLeaves,
} from "../ask/crewRunCard.logic";
import { MateDot } from "../zerops/MateDot";
import { MateFace } from "../zerops/primitives";
import type { LineCrewmate } from "./ConversationStrip.logic";

export interface ConversationCrewStandingProps {
  readonly press: CrewStripPress;
  /** The crew's current run as its card draws it; `null` while it has none. */
  readonly card: CrewRunCard | null;
  /** The crew on the line, whose faces head the popover while it has no run. */
  readonly crew: ReadonlyArray<LineCrewmate>;
  readonly mateName: string;
  readonly onPress: (press: CrewRunPress, from: HTMLElement) => void;
  readonly onPiece: (piece: CrewRunPiece, from: HTMLElement) => void;
  /** The Crew tab; absent where it cannot open here. */
  readonly onOpenTab: (() => void) | undefined;
}

/** What the press shows: amber with whom and what waits, or quiet with how far the run is. */
function PressFace({ press }: { readonly press: CrewStripPress }) {
  if (press.look === "waits")
    return (
      <>
        {press.face === null ? null : <MateFace size={16} state="needs" tint={press.face.tint} />}
        {/* Narrow, the face carries it; with no face to wear, the words stay at every width. */}
        <span className={press.face === null ? undefined : "hidden @4xl/header-actions:inline"}>
          {press.words}
        </span>
        <ChevronDownIcon />
      </>
    );
  return (
    <>
      {press.meter === null ? null : (
        <span className="flex w-8">
          <Meter
            label={press.label}
            size="sm"
            tone={press.meter.inCode === press.meter.total ? "success" : "primary"}
            value={press.meter.inCode / press.meter.total}
          />
        </span>
      )}
      <span className="tabular-nums">{press.words}</span>
      <ChevronDownIcon />
    </>
  );
}

/** The crew's faces while it has no run, each with its mark cut out of the popover's ground. */
function LineFaces({ crew }: { readonly crew: ReadonlyArray<LineCrewmate> }) {
  return (
    <span className="flex shrink-0 items-center">
      {crew.map((crewmate, index) =>
        crewmate.tint === null ? null : (
          <span
            className={index === 0 ? "relative flex" : "relative -ms-1 flex"}
            key={crewmate.handle}
            style={{ zIndex: crew.length - index }}
          >
            <MateFace size={20} state={crewmate.face} tint={crewmate.tint} />
            {crewmate.mark == null ? null : (
              <MateDot ground="popover" place="corner" tone={crewmate.mark} />
            )}
          </span>
        ),
      )}
    </span>
  );
}

/** Who outside the run needs the reader and for what, a row each, the first with its press. */
function Asked({ asked, press }: { readonly asked: CrewStripAsked; readonly press: ReactNode }) {
  return (
    <div className="grid min-w-0 gap-2">
      {asked.lines.map((line, index) => (
        <NoticeRow
          end={index === 0 ? press : undefined}
          face={{ tint: line.tint, mood: "needs" }}
          key={line.handle}
          tone={line.mark === "failed" ? "failed" : "quiet"}
          words={
            <>
              <span className="text-foreground">{line.name}</span>
              {` · ${line.words}`}
            </>
          }
        />
      ))}
      {asked.more === 0 ? null : (
        <Text className="ps-7.5" render={<p />} variant="note">{`and ${asked.more} more`}</Text>
      )}
    </div>
  );
}

export function ConversationCrewStanding({
  press,
  card,
  crew,
  mateName,
  onPress,
  onPiece,
  onOpenTab,
}: ConversationCrewStandingProps) {
  const popup = useRef<HTMLDivElement>(null);
  // What a crewmate outside the run asks of the reader, and that ask's press in the run's place.
  const asked = press.look === "waits" ? press.asked : null;
  const shownPress = asked === null ? (card?.press ?? null) : asked.press;
  // A press that goes somewhere else closes the popover first, so it never stays over where it went.
  const [open, setOpen] = useState(false);
  const [pieces, setPieces] = useState(false);
  const pressNode =
    shownPress === null ? undefined : (
      <Press
        onPress={(pressed, from) => {
          if (crewRunPressLeaves(pressed)) setOpen(false);
          onPress(pressed, from);
        }}
        press={shownPress}
      />
    );
  // The one press stands at the end of the row of what waits, else at the popover's foot.
  const pressOnNotice = asked === null && card !== null && card.waits !== null;
  const foldsPieces = card !== null && card.fold === "pieces";
  const pressAtFoot = asked === null && !pressOnNotice ? pressNode : undefined;
  return (
    <span className="flex shrink-0 items-center gap-3.5" data-conversation-standing>
      <Separator aria-hidden="true" className="h-4 shrink-0" orientation="vertical" />
      <Popover onOpenChange={setOpen} open={open}>
        <Tooltip>
          <TooltipTrigger
            render={
              <PopoverTrigger
                aria-label={press.label}
                data-conversation-plan=""
                render={<Button size="xs" variant={press.look === "waits" ? "warning" : "ghost"} />}
              />
            }
          >
            <PressFace press={press} />
          </TooltipTrigger>
          <TooltipPopup>{press.label}</TooltipPopup>
        </Tooltip>
        <PopoverPopup
          align="start"
          aria-label={press.label}
          // A press opens it calm, no face's name up; keys land on its first stop.
          initialFocus={(openType) => (openType === "keyboard" ? true : (popup.current ?? true))}
          ref={popup}
          width="lg"
        >
          <div className="flex min-w-0 flex-col gap-3 [--row-ground:var(--color-popover)]">
            <div className="flex min-w-0 items-center gap-2">
              <Text className="min-w-0" truncate variant="heading">
                {`${crewPossessive(mateName)} crew`}
              </Text>
              {card === null || (press.look === "waits" && press.from === "crew") ? (
                <LineFaces crew={crew} />
              ) : (
                <Roster faces={card.roster} />
              )}
            </div>
            {asked === null ? null : <Asked asked={asked} press={pressNode} />}
            {card === null ? null : (
              <>
                <Notice card={card} end={pressOnNotice ? pressNode : undefined} />
                <ProgressLine card={card} />
                {card.usage.length === 0 ? null : (
                  <Text render={<div />} variant="note">
                    <Usage card={card} />
                  </Text>
                )}
                {card.watch === null ? null : (
                  <Text render={<p />} variant="note">
                    {card.watch}
                  </Text>
                )}
              </>
            )}
            {/* The foot: the pieces' disclosure and the Crew tab on its start, the run's one press on
                its end where nothing waits — never on the count's line, whose words it would cut. */}
            {!foldsPieces && onOpenTab === undefined && pressAtFoot === undefined ? null : (
              <div className="grid min-w-0">
                <div className="flex min-h-8 min-w-0 items-center justify-between gap-3">
                  <Text className="flex min-w-0 items-center gap-4" render={<div />} variant="note">
                    {!foldsPieces ? null : (
                      <InlineButton
                        aria-expanded={pieces}
                        onClick={() => setPieces(!pieces)}
                        tone="muted"
                      >
                        {foldWords(card)}
                        <FoldChevron open={pieces} />
                      </InlineButton>
                    )}
                    {onOpenTab === undefined ? null : (
                      <InlineButton
                        onClick={() => {
                          setOpen(false);
                          onOpenTab();
                        }}
                        tone="muted"
                      >
                        {CREW_STRIP_OPEN_TAB}
                        <ArrowRightIcon />
                      </InlineButton>
                    )}
                  </Text>
                  {pressAtFoot}
                </div>
                {!foldsPieces ? null : (
                  <CrewFold open={pieces}>
                    <div className="-mx-1.5 max-h-72 overflow-y-auto px-1.5 pt-2">
                      <PieceList
                        card={card}
                        onPiece={(piece, from) => {
                          setOpen(false);
                          onPiece(piece, from);
                        }}
                      />
                    </div>
                  </CrewFold>
                )}
              </div>
            )}
          </div>
        </PopoverPopup>
      </Popover>
    </span>
  );
}
