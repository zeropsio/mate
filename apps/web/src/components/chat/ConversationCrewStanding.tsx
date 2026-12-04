/**
 * The crew's one press on the conversation's line, after its faces: the crew's current run told
 * as its card tells it (the owner, 2026-12-02). While nothing waits on you, quiet: a short meter
 * of the run's pieces in the Mate's code and its two figures, or a word before any piece. While
 * something of the crew waits on you, amber, with what waits in words — only how many where the
 * header is narrow.
 *
 * Its popover is the run's card without its frame: the same lanes in one row, the one sentence
 * where they cannot say it, what the run used of its limits while it runs within them, the card's
 * one press, and the Crew tab. A run that ended says how it stands first and has no meters. While
 * a crewmate outside the run needs you, the popover is headed by the crew's faces and their marks.
 * Names stand in each mark's tooltip and in the Crew tab, never in a list here.
 *
 * It draws `crewStripPress` and `crewRunNow`'s answers and decides nothing; a change of either
 * redraws in place and never moves the faces before it.
 */
import { CREW_STRIP_OPEN_TAB, crewPossessive } from "@t3tools/client-runtime/zerops/crew/phrases";
import { ArrowRightIcon, ChevronDownIcon } from "lucide-react";
import { useRef, useState } from "react";

import { Button, InlineButton } from "~/components/ui/button";
import { Dot } from "~/components/ui/dot";
import { Meter } from "~/components/ui/meter";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { Separator } from "~/components/ui/separator";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import type { CrewStripAsked, CrewStripPress } from "~/components/zerops/crew/CrewStrip.logic";

import { Lanes, Press, Roster, Say, Usage } from "../ask/CrewRunCard";
import {
  type CrewRunCard,
  type CrewRunMark,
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
  readonly onMark: (mark: CrewRunMark, from: HTMLElement) => void;
  /** The Crew tab; absent where it cannot open here. */
  readonly onOpenTab: (() => void) | undefined;
}

/** What the press shows: amber with what waits, or quiet with how far the run is. */
function PressFace({ press }: { readonly press: CrewStripPress }) {
  if (press.look === "waits")
    return (
      <>
        <span className="hidden @4xl/header-actions:inline">{press.words}</span>
        <span className="@4xl/header-actions:hidden">{press.count}</span>
        <ChevronDownIcon />
      </>
    );
  return (
    <>
      {press.meter === null ? (
        <Dot pulse={press.busy} size="sm" tone={press.busy ? "info" : "neutral"} />
      ) : (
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

/** Who outside the run needs the reader and for what, a line each, then how many more. */
function Asked({ asked }: { readonly asked: CrewStripAsked }) {
  return (
    <div className="grid min-w-0 gap-1">
      {asked.lines.map((line) => (
        <Text className="line-clamp-2" key={line.handle} render={<p />} variant="remark">
          <span className="me-1.5 inline-flex -translate-y-px align-middle">
            <Dot tone={line.mark === "failed" ? "danger" : "warning"} />
          </span>
          <span className="text-foreground">{line.name}</span>
          {` · ${line.words}`}
        </Text>
      ))}
      {asked.more === 0 ? null : (
        <Text render={<p />} variant="note">{`and ${asked.more} more`}</Text>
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
  onMark,
  onOpenTab,
}: ConversationCrewStandingProps) {
  const popup = useRef<HTMLDivElement>(null);
  // What a crewmate outside the run asks of the reader, and that ask's press in the run's place.
  const asked = press.look === "waits" ? press.asked : null;
  const shownPress = asked === null ? (card?.press ?? null) : asked.press;
  // A press that goes somewhere else closes the popover first, so it never stays over where it went.
  const [open, setOpen] = useState(false);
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
          // A press opens it calm, no mark's name up; keys land on its first stop.
          initialFocus={(openType) => (openType === "keyboard" ? true : (popup.current ?? true))}
          ref={popup}
          width="2xl"
        >
          <div className="@container flex min-w-0 flex-col gap-3 [--row-ground:var(--color-popover)]">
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
            {asked === null ? null : <Asked asked={asked} />}
            {card === null ? null : (
              <>
                {/* A run that no longer works says how it stands first, in the card's words. */}
                {card.standing === null ? null : (
                  <Say
                    card={{ ...card, say: card.say ?? { tone: "quiet", words: card.standing } }}
                  />
                )}
                <Lanes
                  card={card}
                  onMark={(mark, from) => {
                    setOpen(false);
                    onMark(mark, from);
                  }}
                  track
                />
                {card.standing === null ? <Say card={card} /> : null}
                {card.watch === null ? null : (
                  <Text render={<p />} variant="note">
                    {card.watch}
                  </Text>
                )}
                <Usage card={card} />
              </>
            )}
            {shownPress === null && onOpenTab === undefined ? null : (
              <div className="flex min-w-0 items-center justify-between gap-3">
                {shownPress === null ? (
                  <span />
                ) : (
                  <Press
                    onPress={(pressed, from) => {
                      if (crewRunPressLeaves(pressed)) setOpen(false);
                      onPress(pressed, from);
                    }}
                    press={shownPress}
                  />
                )}
                {onOpenTab === undefined ? null : (
                  <Text variant="note">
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
                  </Text>
                )}
              </div>
            )}
          </div>
        </PopoverPopup>
      </Popover>
    </span>
  );
}
