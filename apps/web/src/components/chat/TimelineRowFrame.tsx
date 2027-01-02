import {
  RUN_CARD_HEADED,
  RUN_CARD_WHOLE,
  RUN_TRAY_HEAD,
  RUN_TRAY_JOINT,
  RUN_TRAY_SLICE,
  RUN_TRAY_SLICE_BARE,
  RUN_TRAY_SLICE_WHOLE,
  TEXT_EDGE,
} from "./runTray";
import { jobsListStands } from "./backgroundLine.logic";
import { runFoldOf, subscribeRunFolds } from "./runCard.logic";
import { NO_MATE_LIMIT } from "@t3tools/client-runtime/data";
import {
  memo,
  use,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { wordsJustStood } from "./wordsLanding";
import { OperationTimelineRow, AskTimelineRow } from "./TimelineAskRows";
import { BoardPutCard } from "../zerops/board/BoardAskCardContainer";
import {
  TaskCardTimelineRow,
  ErrorTimelineRow,
  WorkLineTimelineRow,
  AfterWorkTimelineRow,
  RecordTimelineRow,
  BackgroundTimelineRow,
  EventTimelineRow,
  NoticeTimelineRow,
  CrewCardTimelineRow,
  PageTimelineRow,
  SeamTimelineRow,
} from "./TimelineLineRows";
import {
  QueuedMessageTimelineRow,
  UserTimelineRow,
  AssistantTimelineRow,
} from "./TimelineMessageRows";
import { WorkingTimelineRow, OutcomeTimelineRow } from "./TimelineWorkingRows";
import { BuilderPieceRow } from "./BuilderPieceRow";
import { CrewRunRow } from "./CrewRunRow";
import { DraftlessWorkRow } from "./DraftlessWorkRow";
import { WorkGroupSection } from "./TimelineWorkEntries";
import type { MessagesTimelineRow as TimelineRow } from "./timelineRows/row";
import { isCrewRule } from "./timelineRows/gaps.logic";
import type { CardSlice, RowGap } from "./timelineRows/row";
import { crewSavedLine } from "@t3tools/client-runtime/zerops/crew/phrases";
import { Separator } from "../ui/separator";
import { prefersReducedMotion } from "~/lib/reducedMotion";
import { cn } from "~/lib/utils";
import { isMateStandUpAsk } from "@t3tools/shared/userAsk";
import { easeRoomFrom } from "./runRoom";
import { TimelineRowKeyCtx } from "./keptOpens";
import { TimelineRowCtx } from "./timelineContext";
import { PauseBlock, StandUpAskLine } from "./ConversationRows";
import { PersonaAsk } from "../persona/PersonaAsk";
import { CrewErrand, CrewSeamActivity } from "../zerops/crew/CrewTaskCard";
import { MateTaskMessageRow, TaskUpNext } from "../zerops/MateTaskCard";
import { MateAnswerWait, MateMessageRow, PanelMessageRow } from "../zerops/MateMessageRow";

/**
 * The room a row keeps above itself (see `rowGap`), so the conversation keeps four distances:
 * 56 px between turns, 88 px over a task's heading, 20 px between the parts of a turn (a bubble
 * and the work under it, words and what they left; under a bubble the run's line keeps its own
 * 11 px on top, so the person's words stand clear of the Mate's line), and 10 px between the grey
 * work line and the words it heads. An answer's 28 px copy line under its words is part of the room after it, and a
 * run's line stands 12 px inside its well's top, so the rows after words and the rows that are a
 * run's line take that much less. A phone's screen is a third of a desk's tall: a turn opens under
 * 40 px there and a task's heading under 64.
 */
const GAP_CLASS: Record<RowGap, string> = {
  none: "",
  tight: "pt-1.5",
  line: "pt-3",
  block: "pt-5",
  part: "pt-5",
  "part-words": "pt-5",
  speaker: "pt-5",
  "speaker-words": "pt-1.5",
  turn: "pt-10 sm:pt-14",
  "turn-after-words": "pt-3 sm:pt-7",
  "errand-after-words": "pt-7",
  "turn-after-words-folded": "pt-2",
  run: "pt-7 sm:pt-11",
  "run-after-words": "sm:pt-4",
  chapter: "pt-12 sm:pt-16",
  "chapter-words": "pt-6 sm:pt-9",
  "chapter-run": "pt-2.5",
  folded: "pt-2",
  "turn-seam": "pt-6 sm:pt-14",
};

/**
 * Where a row sits across the column. The person's messages hug the right edge, and a row that
 * draws a surface of its own (a well, a box) or sets its own words on the text edge (a named
 * voice, a task's heading) spans the column; everything else stands on the conversation's one
 * text edge (`TEXT_EDGE`), the composer's, so the Mate's words, a grey line and the words inside
 * every surface start on one line.
 */
function rowInset(row: TimelineRow): string {
  if (row.kind === "message" && row.message.role === "user") return "";
  if (
    row.kind === "queued-message" ||
    row.kind === "up-next" ||
    row.kind === "seam" ||
    isCrewRule(row) ||
    row.kind === "after-work" ||
    // A named voice and the wait for its answer, a task's heading and what is said of it after,
    // what the Mate asks of the person, a crewmate's task, a plan: each sets its own edge.
    row.kind === "mate-message" ||
    row.kind === "panel-message" ||
    row.kind === "mate-wait" ||
    row.kind === "task-ask" ||
    row.kind === "task-message" ||
    row.kind === "vault-request" ||
    row.kind === "origin-request" ||
    row.kind === "mirror-request" ||
    row.kind === "github-send-request" ||
    row.kind === "start-request" ||
    row.kind === "board-request" ||
    row.kind === "proposal" ||
    row.kind === "crew-card" ||
    row.kind === "crew-errand" ||
    // The crew reporting is a named voice (`SpeakerTurn`'s own row).
    (row.kind === "event" && row.event.type === "crew-report") ||
    // A run's line with nothing under it draws its card whole (`WorkLineTimelineRow`).
    row.kind === "work-line" ||
    // A usage limit that holds the thread is a box, and one that fills the room is its stage.
    row.kind === "pause"
  ) {
    return "";
  }
  return TEXT_EDGE;
}

/**
 * A stretch's card, one row of the list (`groupCardRows`), its parts a slice each
 * (`MessagesTimelineRow.card`): its line is the top, with the room above it outside the card; each
 * part of its body is a band of the card with its room inside; a part of its own is the bottom
 * edge. One frame, one surface, one inner edge — the composer's. A card drawn whole paints its
 * ground on the card's box (`cardClassName`), and its slices paint nothing.
 */
function sliceClassName(
  card: CardSlice,
  whole: boolean,
  bare: boolean,
  finished: boolean,
  worded: boolean,
): string {
  // Its answer stands in it: the line is the card's head, painted folded or open.
  if (worded) {
    if (whole)
      return card === "top"
        ? cn(RUN_TRAY_SLICE_WHOLE.top, RUN_TRAY_HEAD)
        : RUN_TRAY_SLICE_WHOLE[card];
    return card === "bottom" ? RUN_TRAY_JOINT : RUN_TRAY_SLICE[card];
  }
  if (whole) return RUN_TRAY_SLICE_WHOLE[card];
  if (bare) return RUN_TRAY_SLICE_BARE[card];
  // A finished run's card opened: the words under it keep a part's room under its edge, as the
  // folded line gives them none (`rowGap`).
  return finished && card === "bottom" ? cn(RUN_TRAY_SLICE.bottom, "mb-5") : RUN_TRAY_SLICE[card];
}

/** The card's own box: the ground of a card drawn whole; a sliced card's slices paint their own. */
function cardClassName(whole: boolean, worded: boolean): string | undefined {
  if (!whole) return undefined;
  return worded ? RUN_CARD_HEADED : RUN_CARD_WHOLE;
}

/** Whether a finished run's card stands folded to its line (`cardOver`): its slices paint nothing. */
function useCardFolded(conversation: string, run: string | undefined): boolean {
  return useSyncExternalStore(subscribeRunFolds, () =>
    run === undefined ? false : runFoldOf(conversation, run) === "folded",
  );
}

/** A part of a run's card: its slice, drawn in the card's row. */
const CardPart = memo(function CardPart({
  row,
  conversation,
}: Parameters<typeof TimelineRowBody>[0] & { readonly conversation: string }) {
  const card = row.card ?? "middle";
  const folded = useCardFolded(conversation, row.cardOver) && row.cardWhole !== true;
  // A turn's own background jobs are part of its record: its card opened says them on their
  // commands, and folded lists them only while one runs or a failure of theirs still stands
  // (`jobsListStands`); otherwise they take no room.
  const tucked =
    row.kind === "background" &&
    row.id.startsWith("jobs:") &&
    !jobsListStands(row, folded || row.cardOver === undefined ? "folded" : "open");
  // Folded, the card paints nothing but while it lists its jobs (`cardListed`): they stand in it.
  const bare = folded && row.cardListed !== true;
  if (tucked)
    return (
      <div data-timeline-row-id={row.id} data-timeline-row-kind={row.kind} data-row-tucked="" />
    );
  return (
    <div
      data-card-slice={card}
      data-card-whole={row.cardWhole ? "" : undefined}
      data-card-bare={bare ? "" : undefined}
      data-timeline-row-id={row.id}
      data-timeline-row-kind={row.kind}
    >
      <div
        className={cn(
          sliceClassName(
            card,
            row.cardWhole === true,
            bare,
            row.cardOver !== undefined,
            row.cardWords === true,
          ),
          // A card drawn whole holds no room in its panel.
          card === "middle" && row.cardWhole !== true ? GAP_CLASS[row.gap ?? "none"] : null,
        )}
        data-run-tray={card}
        data-tray-bare={bare ? "" : undefined}
      >
        <TimelineRowBody row={row} />
      </div>
    </div>
  );
});

/**
 * The messages that have risen into place once: the list draws a row again
 * whenever it recycles it, and a message scrolled back into sight stays put.
 */
const enteredMessages = new Set<string>();

/**
 * Whether a row, joining the conversation in sight, enters by opening its room: a row of the
 * project's flow (a change landing, a release ending), read from HQ apart from the conversation,
 * and the seam it brings with it (a new day, a quiet hour); and a run's card, joining under the
 * message that started it (it stood there at once, and the list stepped a card's height under the
 * person's message).
 */
export function opensRoom(row: TimelineRow): boolean {
  if (row.kind === "event")
    return row.event.type === "change-notice" || row.event.type === "release";
  if (row.kind === "card") return true;
  return row.kind === "seam" && row.flow === true;
}

/**
 * Whether a row is a message that arrived while the person watched, and has
 * not risen in yet: the person's words from their side, the Mate's up from
 * just below. What the conversation opened onto is simply there.
 */
function messageEnters(row: TimelineRow, arrivedAfter: number | null): boolean {
  if (arrivedAfter === null || row.kind !== "message") return false;
  if (enteredMessages.has(row.id)) return false;
  // Words the person read in the run's slot land from there: they are not new.
  if (wordsJustStood(row.message.id)) return false;
  return Date.parse(row.createdAt) > arrivedAfter;
}

export const TimelineRowContent = memo(function TimelineRowContent({ row }: { row: TimelineRow }) {
  const gap = GAP_CLASS[row.gap ?? "none"];
  const { arrivedAfter, standUpAsk, rooms, routeThreadKey } = use(TimelineRowCtx);
  const [entering] = useState(() => messageEnters(row, arrivedAfter));
  const [roomOpens] = useState(() => opensRoom(row) && rooms?.joinedInSight(row.id) === true);
  // Landed from the run's slot, it never rose in: drawn again, it still has arrived.
  const [landed] = useState(
    () => row.kind === "message" && !entering && wordsJustStood(row.message.id),
  );
  useEffect(() => {
    if (!entering && !landed) return;
    // The oldest goes first: clearing them all would let every message of
    // the open conversation newer than its opening rise in again.
    if (enteredMessages.size >= 500) {
      const oldest = enteredMessages.values().next();
      if (!oldest.done) enteredMessages.delete(oldest.value);
    }
    enteredMessages.add(row.id);
  }, [entering, landed, row.id]);
  const person =
    row.kind === "message" && row.message.role === "user" && !isStandUpAskRow(row, standUpAsk);
  const ref = useRef<HTMLDivElement>(null);
  const held = useHeldBehindComposer(ref, entering && person);
  // Such a row joining the conversation in sight opens its room from nothing, gap and all, on the
  // travel's curve (`easeRooms`): what stands under it, or the list following its end, moves with
  // it, never a step.
  const roomRef = useRef<HTMLDivElement>(null);
  const rowId = row.id;
  useLayoutEffect(() => {
    const room = roomRef.current;
    if (!roomOpens || room === null) return;
    rooms?.opened(rowId);
    return easeRoomFrom(room, 0);
  }, [roomOpens, rooms, rowId]);
  // Its entrance plays once: the list moves a row among its siblings by putting it back in the
  // page, which plays a running entrance again (recheck on 0.15.44: every answer rose in twice).
  const [entered, setEntered] = useState(false);
  const top = row.kind === "card" ? row.parts[0] : undefined;
  const drawn =
    row.kind === "card" ? (
      // A run's card: its parts in one box, the room above it outside the card.
      <div
        ref={ref}
        className={GAP_CLASS[top?.gap ?? "none"]}
        data-timeline-card={row.id}
        data-timeline-row-kind={row.kind}
      >
        <div className={cardClassName(top?.cardWhole === true, top?.cardWords === true)}>
          {row.parts.map((part) => (
            <CardPart key={part.id} conversation={routeThreadKey} row={part} />
          ))}
        </div>
      </div>
    ) : row.card !== undefined ? (
      <CardPart conversation={routeThreadKey} row={row} />
    ) : (
      <div
        ref={ref}
        className={cn(
          gap,
          rowInset(row),
          row.kind === "message" && row.message.role === "assistant" ? "group/assistant" : null,
          held
            ? "opacity-0"
            : entering &&
                !entered &&
                (person
                  ? "origin-bottom-right animate-bubble-in motion-reduce:animate-none"
                  : "animate-rise-in motion-reduce:animate-none"),
        )}
        onAnimationEnd={(event) => {
          if (event.target === event.currentTarget) setEntered(true);
        }}
        data-timeline-row-id={row.id}
        data-timeline-row-kind={row.kind}
        data-message-id={row.kind === "message" ? row.message.id : undefined}
        data-message-role={row.kind === "message" ? row.message.role : undefined}
      >
        <TimelineRowBody row={row} />
      </div>
    );
  // Its room holds the row's gap too: a gap is padding, which a height of nothing keeps.
  return roomOpens ? (
    <div ref={roomRef} data-row-room>
      {drawn}
    </div>
  ) : (
    drawn
  );
});

/** The longest a sent message waits out of sight for the list to bring it above the composer. */
const HELD_BEHIND_COMPOSER_MS = 600;

/**
 * Whether a message the person just sent is still held out of sight: the list adds it at its end,
 * under the composer, and glides it up; it is drawn once it stands clear of the composer, never
 * peeking out from behind it (Milo's stress run 4: born 62 px behind the composer for two frames).
 */
function useHeldBehindComposer(
  ref: React.RefObject<HTMLDivElement | null>,
  enters: boolean,
): boolean {
  const [held, setHeld] = useState(enters);
  useLayoutEffect(() => {
    if (!held) return;
    const started = performance.now();
    let frame = 0;
    const clear = () => {
      const node = ref.current;
      const composer = document.querySelector('[data-slot="composer-shell"]');
      if (node === null || composer === null) return true;
      const box = node.getBoundingClientRect();
      const viewport = node.closest("[data-timeline-thread]")?.getBoundingClientRect();
      return (
        box.bottom <= composer.getBoundingClientRect().top + 1 &&
        (viewport === undefined || box.bottom > viewport.top)
      );
    };
    const check = () => {
      if (clear() || performance.now() - started > HELD_BEHIND_COMPOSER_MS) setHeld(false);
      else frame = requestAnimationFrame(check);
    };
    check();
    return () => cancelAnimationFrame(frame);
  }, [held, ref]);
  return held;
}

/** A message that is a Mate's stand-up ask, where the conversation draws it as its quiet line. */
function isStandUpAskRow(row: TimelineRow, standUpAsk: string | null): boolean {
  return (
    standUpAsk !== null &&
    row.kind === "message" &&
    row.message.role === "user" &&
    isMateStandUpAsk(row.message.text)
  );
}

function TimelineRowBody({ row }: { row: TimelineRow }) {
  const ctx = use(TimelineRowCtx);
  const askLine = isStandUpAskRow(row, ctx.standUpAsk);
  return (
    <>
      {askLine && row.kind === "message" && ctx.standUpAsk !== null ? (
        <>
          <StandUpAskLine
            at={row.message.createdAt}
            timestampFormat={ctx.timestampFormat}
            words={ctx.standUpAsk}
          />
          {/* The Mate's first message: how it works with its person, a line of the same group. */}
          {ctx.personaAsk == null ? null : (
            <div className="pt-3">
              <PersonaAsk {...ctx.personaAsk} />
            </div>
          )}
        </>
      ) : null}
      {row.kind === "message" && row.message.role === "user" && !askLine ? (
        <UserTimelineRow row={row} />
      ) : null}
      {row.kind === "message" && row.message.role === "assistant" ? (
        <AssistantTimelineRow row={row} />
      ) : null}
      {row.kind === "work-line" ? <WorkLineTimelineRow row={row} /> : null}
      {row.kind === "record" ? <RecordTimelineRow row={row} /> : null}
      {row.kind === "working" ? <WorkingTimelineRow row={row} /> : null}
      {row.kind === "after-work" ? <AfterWorkTimelineRow /> : null}
      {row.kind === "work" ? (
        <WorkGroupSection
          groupedEntries={row.groupedEntries}
          isExpandedToolGroupEntry={row.isExpandedToolGroupEntry}
        />
      ) : null}
      {row.kind === "operation" ? <OperationTimelineRow row={row} /> : null}
      {row.kind === "event" ? <EventTimelineRow row={row} /> : null}
      {row.kind === "notice" ? <NoticeTimelineRow row={row} /> : null}
      {row.kind === "crew-card" ? (
        <CrewCardTimelineRow
          environmentId={ctx.activeThreadEnvironmentId}
          row={row}
          to={ctx.speaker.name}
        />
      ) : null}
      {/* Its run's rows stand as anywhere in the conversation, each keeping its own opens. */}
      {row.kind === "crew-errand" ? (
        <CrewErrand
          card={row.ask}
          environmentId={ctx.activeThreadEnvironmentId}
          status={row.status}
        >
          {row.parts.map((part) => (
            <TimelineRowKeyCtx key={part.id} value={part.id}>
              <TimelineRowContent row={part} />
            </TimelineRowKeyCtx>
          ))}
        </CrewErrand>
      ) : null}
      {/* A task opens its conversation as its card; what is said of it after its Mate took it
          follows as its authors'. Its brief draws no row. */}
      {row.kind === "task-ask" && row.crewCard !== true ? (
        <TaskCardTimelineRow
          crewRefused={row.crewRefused}
          images={row.images}
          source={row.source}
          taskId={row.taskId}
          text={row.text}
        />
      ) : null}
      {row.kind === "task-message" ? (
        <MateTaskMessageRow
          environmentId={ctx.activeThreadEnvironmentId}
          message={row.message}
          source={row.source}
          taskId={row.taskId}
        />
      ) : null}
      {/* Another Mate's message opens the run it started as that Mate's; while this Mate waits for
          an answer to its own, the conversation's end says whose. */}
      {row.kind === "mate-message" ? (
        <MateMessageRow
          // Folded under the asking Mate's words only where it stands right under them.
          foldsUnder={row.gap === "turn-after-words-folded"}
          item={row.item}
          mateName={ctx.speaker.name}
          markdownCwd={ctx.markdownCwd}
          skills={ctx.skills}
          text={row.text}
          threadRef={ctx.threadRef ?? undefined}
        />
      ) : null}
      {row.kind === "mate-wait" ? <MateAnswerWait awaited={row.awaited} /> : null}
      {row.kind === "panel-message" ? <PanelMessageRow row={row} /> : null}
      {row.kind === "background" ? <BackgroundTimelineRow row={row} /> : null}
      {row.kind === "error" ? <ErrorTimelineRow row={row} /> : null}
      {row.kind === "pause" ? <PauseTimelineRow row={row} /> : null}
      {row.kind === "outcome" ? <OutcomeTimelineRow row={row} /> : null}
      {row.kind === "draftless-work" ? <DraftlessWorkRow row={row} /> : null}
      {row.kind === "builder-piece" ? <BuilderPieceRow row={row} /> : null}
      {row.kind === "crew-run" ? <CrewRunRow row={row} /> : null}
      {/* A task the person put from here as written: its trace card, where it was put. */}
      {row.kind === "board-put" && ctx.threadRef !== null ? (
        <div className="min-w-0 py-0.5 empty:hidden" data-board-put={row.taskId}>
          <BoardPutCard
            crewCard={row.crewCard === true}
            taskId={row.taskId}
            threadRef={ctx.threadRef}
          />
        </div>
      ) : null}
      {row.kind === "page" ? <PageTimelineRow row={row} /> : null}
      {row.kind === "vault-request" ||
      row.kind === "origin-request" ||
      row.kind === "mirror-request" ||
      row.kind === "github-send-request" ||
      row.kind === "start-request" ||
      row.kind === "board-request" ||
      row.kind === "proposal" ? (
        <AskTimelineRow row={row} />
      ) : null}
      {row.kind === "seam" ? <SeamTimelineRow row={row} /> : null}
      {row.kind !== "crew-seam" ? null : isCrewRule(row) ? (
        // A save no dated line stands near: the rule a day's line is, in the save's words.
        <Separator aria-label={crewSavedLine(row.words)} data-seam="crew">
          {crewSavedLine(row.words)}
        </Separator>
      ) : (
        <CrewSeamActivity asEvent seam={row.seam} words={row.words} />
      )}
      {row.kind === "queued-message" ? <QueuedMessageTimelineRow row={row} /> : null}
      {row.kind === "up-next" ? <TaskUpNext task={row.task} threadRef={ctx.threadRef} /> : null}
    </>
  );
}

function PauseTimelineRow({ row }: { row: Extract<TimelineRow, { kind: "pause" }> }) {
  const ctx = use(TimelineRowCtx);
  const ref = useRef<HTMLDivElement>(null);
  const settledHeight = useRef<number | null>(null);
  const shownPhase = useRef<string | null>(null);
  // What the notice says changes when the pause lifts (Continue goes, the line goes quiet): its
  // height glides to the new one rather than cutting, so nothing around it jumps.
  const phase = `${row.resumedAt !== null}:${row.id === ctx.livePauseId ? ctx.limit?.kind : "none"}`;
  useLayoutEffect(() => {
    const node = ref.current;
    if (node === null) return;
    const observer = new ResizeObserver(() => {
      if (node.getAnimations().length === 0)
        settledHeight.current = node.getBoundingClientRect().height;
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    const node = ref.current;
    const before = shownPhase.current;
    shownPhase.current = phase;
    if (node === null || before === null || before === phase) return;
    // A glide still running is taken up where it stands: the lift can change the notice twice.
    const running = node.getAnimations();
    const from = running.length > 0 ? node.getBoundingClientRect().height : settledHeight.current;
    for (const glide of running) glide.cancel();
    const to = node.getBoundingClientRect().height;
    settledHeight.current = to;
    if (from === null || Math.abs(from - to) < 1 || prefersReducedMotion()) return;
    node.style.overflow = "clip";
    const glide = node.animate([{ height: `${from}px` }, { height: `${to}px` }], {
      duration: 220,
      easing: "cubic-bezier(0.23, 1, 0.32, 1)",
    });
    glide.onfinish = () => {
      node.style.overflow = "";
    };
  }, [phase]);
  return (
    <div
      ref={ref}
      style={row.id === ctx.pauseStage?.id ? { height: ctx.pauseStage.height } : undefined}
    >
      <PauseBlock
        stage={row.id === ctx.pauseStage?.id}
        mate={ctx.pauseStage?.mate ?? null}
        nowMs={Date.now()}
        onContinue={row.id === ctx.livePauseId ? (ctx.onUsageContinue ?? null) : null}
        continueOn={row.id === ctx.livePauseId ? (ctx.continueOn ?? null) : null}
        triesBeforeReset={ctx.usageContinueTries === true}
        limit={row.id === ctx.livePauseId ? (ctx.limit ?? NO_MATE_LIMIT) : NO_MATE_LIMIT}
        blockedByAnswer={
          row.id === ctx.livePauseId &&
          ctx.queueBlockedByAnswer === true &&
          ctx.usageContinueTries !== true
        }
        row={row}
        serverPause={row.id === ctx.livePauseId ? ctx.usagePause : null}
        speaker={ctx.speaker}
        timestampFormat={ctx.timestampFormat}
      />
    </div>
  );
}
