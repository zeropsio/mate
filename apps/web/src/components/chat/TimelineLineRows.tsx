import type { MateTaskSource } from "@t3tools/contracts";
import type { ChatImageAttachment } from "~/types";
import { type ComponentProps, use } from "react";
import { PublishedPage } from "./PublishedPage";
import { ConversationAfterWork } from "./ConversationWorking";
import { RunChat, RunLine } from "./RunChat";
import { RUN_TRAY_SLICE, RUN_TRAY_WHOLE, RUN_LINE_BARE } from "./runTray";
import { BackgroundLine, JobList } from "./RunBackgroundLine";
import { backgroundLineOf, backgroundRowItems, jobListOf } from "./backgroundLine.logic";
import { TimelineNoticesCtx, TimelineRowCtx, TimelineWorkingCtx } from "./timelineContext";
import { ErrorLine, EventLine, NoticeLine, Seam } from "./ConversationRows";
import { TimelineEarlierSeam } from "./TimelineEarlierSeam";
import { CrewReport } from "../ask/CrewReport";
import { CrewTaskCard } from "../zerops/crew/CrewTaskCard";
import { CrewNotTakenLine } from "../zerops/crew/CrewNotTakenLine";
import { TaskChapter } from "../zerops/MateTaskCard";
import type { CrewToldHere } from "~/zerops/crew/useCrewTold";
import type { MessagesTimelineRow as TimelineRow } from "./timelineRows/row";

/** A task at its turn's start, read by its own id for the Mate living in its environment. */
export function TaskCardTimelineRow({
  source,
  text,
  taskId,
  images,
  crewRefused,
}: {
  source: MateTaskSource;
  text: string;
  taskId: string | null;
  images: ReadonlyArray<ChatImageAttachment>;
  crewRefused: ComponentProps<typeof CrewNotTakenLine>["refused"] | undefined;
}) {
  const { threadRef, speaker } = use(TimelineRowCtx);
  if (threadRef === null) return null;
  return (
    <TaskChapter
      conversationId={threadRef.threadId}
      environmentId={threadRef.environmentId}
      images={images}
      notTaken={
        crewRefused === undefined ? undefined : (
          <CrewNotTakenLine mateName={speaker.name} refused={crewRefused} threadRef={threadRef} />
        )
      }
      task={source}
      taskId={taskId}
      text={text}
    />
  );
}

export function ErrorTimelineRow({ row }: { row: Extract<TimelineRow, { kind: "error" }> }) {
  const { onDismissEndNotice } = use(TimelineRowCtx);
  return (
    <ErrorLine
      label={row.entry.label}
      detail={row.entry.detail}
      calm={row.calm}
      onDismiss={row.dismissible ? onDismissEndNotice : undefined}
    />
  );
}

/**
 * A run's line with nothing under it: its card whole, the frame, height, face and words of a card
 * holding its line alone (the owner, 2026-09-30: "why the collapsed state has no bg"); what comes
 * under it later opens the card below the line, which stays where it stood.
 */
export function WorkLineTimelineRow({ row }: { row: Extract<TimelineRow, { kind: "work-line" }> }) {
  // Heading a card of rows under it, the card's slice is its frame.
  // Over, it is its Mate's name line: the tray stands only while the run works.
  return row.card === undefined ? (
    // Its answer right under it, the line is the head of the answer's card (`cardWords`).
    <div
      className={
        row.cardWords === true ? RUN_TRAY_SLICE.top : row.live ? RUN_TRAY_WHOLE : RUN_LINE_BARE
      }
    >
      <RunLine status={row} />
    </div>
  ) : (
    <RunLine status={row} />
  );
}

/** Helpers that outlived the turn, under its answer until they end. */
export function AfterWorkTimelineRow() {
  const ctx = use(TimelineRowCtx);
  const dock = use(TimelineWorkingCtx);
  return (
    <ConversationAfterWork
      dock={dock}
      onOpenAgents={ctx.onOpenAgents}
      speaker={ctx.speaker}
      threadRef={ctx.threadRef}
    />
  );
}

/**
 * A run's chat in its card: every bubble in one scroll, and, while the Mate
 * works, its face beside what it is on at the end — the one place the present
 * is shown, so nothing is ever drawn twice (the owner, 2026-09-27: "it
 * literally duplicates what's the mate bubbles").
 */
export function RecordTimelineRow({ row }: { row: Extract<TimelineRow, { kind: "record" }> }) {
  return <RunChat row={row} />;
}

/**
 * Background work (`backgroundLine.logic`): what a settled turn sent to the background, as a list
 * of steps on its own card (`jobs:`); work that finished outside any turn, or what woke the run
 * under it, as one quiet line.
 */
export function BackgroundTimelineRow({
  row,
}: {
  row: Extract<TimelineRow, { kind: "background" }>;
}) {
  if (row.jobs !== undefined)
    return <JobList list={jobListOf(row.jobs, row.quiet === true, row.awaySince)} />;
  return (
    <BackgroundLine
      line={backgroundLineOf(
        backgroundRowItems({ ...row, key: row.id }),
        row.helpers,
        row.quiet === true,
      )}
    />
  );
}

export function EventTimelineRow({ row }: { row: Extract<TimelineRow, { kind: "event" }> }) {
  const ctx = use(TimelineRowCtx);
  return (
    <EventLine
      at={row.createdAt}
      driver={ctx.driver}
      event={row.event}
      onTryAgain={ctx.onTryAgain}
      speaker={ctx.speaker}
      timestampFormat={ctx.timestampFormat}
    />
  );
}

export function NoticeTimelineRow({ row }: { row: Extract<TimelineRow, { kind: "notice" }> }) {
  const notice = use(TimelineNoticesCtx).get(row.noticeId);
  return notice === undefined ? null : <NoticeLine notice={notice} />;
}

/** The crew's end report, or what it wrote this conversation's agent (`to`). */
export function CrewCardTimelineRow({
  row,
  environmentId,
  to,
}: CrewToldHere & { readonly row: Extract<TimelineRow, { kind: "crew-card" }> }) {
  const receipt = row.task.typed?.runEnd;
  return receipt === undefined ? (
    <CrewTaskCard
      card={row.task}
      environmentId={environmentId}
      heads={row.heads === true}
      id={row.id}
      to={to}
    />
  ) : (
    <CrewReport at={row.createdAt} receipt={receipt} toldByRunCard={row.toldByRunCard === true} />
  );
}

/** A page the Mate published, right above its answer. */
export function PageTimelineRow({ row }: { row: Extract<TimelineRow, { kind: "page" }> }) {
  const ctx = use(TimelineRowCtx);
  if (ctx.threadRef === null) return null;
  return (
    <PublishedPage
      page={row.page}
      itemId={row.itemId}
      environmentId={ctx.threadRef.environmentId}
      threadId={ctx.threadRef.threadId}
      onOpenImage={ctx.onImageExpand}
    />
  );
}

export function SeamTimelineRow({ row }: { row: Extract<TimelineRow, { kind: "seam" }> }) {
  const ctx = use(TimelineRowCtx);
  return row.seam === "earlier" ? (
    <TimelineEarlierSeam row={row} timestampFormat={ctx.timestampFormat} />
  ) : (
    <Seam row={row} timestampFormat={ctx.timestampFormat} />
  );
}
