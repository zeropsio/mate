import { cn } from "~/lib/utils";
import { RUN_BAND, TEXT_EDGE_OUT } from "./runTray";
import { use, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { takePanelStand, panelLeftRecently, usePanelStand } from "./timelinePanelStand";
import { TurnReport } from "./TurnReport";
import { ConversationWorking } from "./ConversationWorking";
import { easeRooms, type Rooms } from "./runRoom";
import { scrollOwn } from "./timelineEndFollow";
import { TimelineRowCtx, TimelineWorkingCtx } from "./timelineContext";
import type { MessagesTimelineRow as TimelineRow } from "./MessagesTimeline.logic";
import type { OutcomeModel } from "./conversation.logic";

/**
 * Turns whose Mate at work this page watched live: their report arrives as
 * the panel settles into it, once. A report scrolled back into view, or read
 * after a reload, is simply there.
 */
const watchedTurnKeys = new Set<string>();

/** What runs alongside the Mate, under its record. */
export function WorkingTimelineRow({ row }: { row: Extract<TimelineRow, { kind: "working" }> }) {
  const ctx = use(TimelineRowCtx);
  const dock = use(TimelineWorkingCtx);
  useEffect(() => {
    watchedTurnKeys.add(row.turnKey);
  }, [row.turnKey]);
  const standRef = usePanelStand(row.turnKey, row.cardKey);
  const follow = useCallback(() => followsClose(standRef.current), [standRef]);
  return (
    <div ref={standRef} className="contents">
      <ConversationWorking
        follow={follow}
        dock={dock}
        environmentId={ctx.activeThreadEnvironmentId}
        incidents={row.incidents}
        onOpenAgents={ctx.onOpenAgents}
        threadRef={ctx.threadRef}
      />
    </div>
  );
}

/**
 * What keeps a live card's edge where it stands as what runs alongside gives its room back
 * (`ConversationWorking`), from inside that card's working part: following its end, the view comes
 * down by each step the room closes, in the frame it closes, so the card's line goes down and its
 * edge stands still. The card is one row of the list, so its parts move with it. Else the list
 * keeps its place, and the card's edge comes up; and a turn landing under its held head keeps its
 * place too.
 */
function followsClose(from: HTMLElement | null): ((taken: number) => void) | null {
  const list = from?.closest<HTMLElement>(".timeline-legend-list") ?? null;
  if (list === null || list.closest("[data-timeline-follows-end]") === null) return null;
  if (list.hasAttribute("data-timeline-holds-head")) return null;
  return (taken) => scrollOwn(list, list.scrollTop - taken);
}

export function OutcomeTimelineRow({ row }: { row: Extract<TimelineRow, { kind: "outcome" }> }) {
  const ctx = use(TimelineRowCtx);
  const [settling] = useState(() => watchedTurnKeys.delete(row.outcome.turnKey));
  const markerRef = useRef<HTMLDivElement>(null);
  const roomsRef = useRef<Rooms | null>(null);
  const turnKey = row.outcome.turnKey;
  // The panel it replaces stood here a moment ago: the report's band of the
  // card starts at the panel's height and eases to its own.
  useLayoutEffect(() => {
    const band = markerRef.current?.parentElement;
    if (!band) return;
    const rooms = easeRooms({
      root: band,
      selector: ":not(*)",
      eases: () => true,
      rootClips: true,
    });
    roomsRef.current = rooms;
    const stand = takePanelStand(turnKey);
    if (stand !== null) rooms.easeFrom(band, stand.panel);
    // Its panel already folded into the Mate's last word: the report came
    // after. Natural growth, including a handoff from zero, takes its full height.
    else if (panelLeftRecently(turnKey)) rooms.easeFrom(band, 0);
    return () => {
      rooms.stop();
      roomsRef.current = null;
    };
  }, [turnKey]);
  // Hear content changes before the outer list measures this commit.
  useLayoutEffect(() => roomsRef.current?.flush());
  return (
    // The result stands under the worked line, inside the tray (T5): a
    // hairline, then its rows in the card's grid; nothing at all when the run
    // left none.
    <div ref={markerRef} className={RUN_BAND}>
      <TurnReport onOpenImage={ctx.onImageExpand} outcome={row.outcome} settling={settling} />
    </div>
  );
}

/**
 * The work cards of the changes a run left, under its answer's card: each its own card on the
 * column's edges, a chapter's folded to one row once a newer chapter follows.
 */
export function AnswerWork({
  outcome,
  underTask,
  folded,
  askedSince,
  className,
}: {
  readonly outcome: OutcomeModel;
  readonly underTask: boolean;
  readonly folded: boolean;
  /** The person's request asked after its answer: a chat's change cards minimise by themselves. */
  readonly askedSince: string | undefined;
  /** Its room under the answer. */
  readonly className?: string;
}) {
  const ctx = use(TimelineRowCtx);
  return (
    <div className={cn(TEXT_EDGE_OUT, "empty:hidden", className)} data-answer-work="">
      <TurnReport
        askedSince={askedSince}
        folded={folded}
        onOpenImage={ctx.onImageExpand}
        outcome={outcome}
        part="work"
        underTask={underTask}
      />
    </div>
  );
}

/**
 * What a run left, under its answer's words on the same edge: the box of what is the reader's to
 * open or decide, and a grey line for anything that went wrong, rising once where the person
 * watched the run end.
 */
export function AnswerReport({
  outcome,
  wordsShowPictures,
  underTask = false,
}: {
  readonly outcome: OutcomeModel;
  readonly wordsShowPictures: boolean;
  /** The answer stands under its task's heading: a change's box does not say its title again. */
  readonly underTask?: boolean;
}) {
  const ctx = use(TimelineRowCtx);
  const [settling] = useState(() => watchedTurnKeys.delete(outcome.turnKey));
  return (
    <div className="empty:hidden" data-answer-report="">
      <TurnReport
        part="said"
        inCard
        onOpenImage={ctx.onImageExpand}
        outcome={outcome}
        settling={settling}
        underTask={underTask}
        wordsShowPictures={wordsShowPictures}
      />
    </div>
  );
}
