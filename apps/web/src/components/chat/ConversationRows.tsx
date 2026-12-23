import { oneOrMany } from "@t3tools/shared/listWords";
import { mateNoticeVoice } from "~/zerops/mateNoticeVoice";
import { useRecordedPerson } from "~/zerops/useZeropsMateOwners";
import { MateConnectionState } from "../zerops/ZeropsMateEmptyState";
import { useAtomValue } from "@effect/atom-react";
import {
  NO_MATE_LIMIT,
  shownHqMateIdentitiesAtom,
  type MateLimit,
} from "@t3tools/client-runtime/data";
/**
 * The conversation's own rows — the line for each stretch of the Mate's work,
 * the receipt on a message it has not read yet, the quiet seams between days,
 * events, errors, a usage-limit pause and an incident.
 *
 * One grammar: a row stands on the text edge the answer starts on, its mark
 * (an event's icon, a failure, a pause) first and its words after it, so
 * every row's words share one edge. Routine is grey and small; only a pause
 * is amber and only a failure is red.
 *
 * Presentational: every word comes from the row. Every row here has its final
 * height from its first frame; only words and fixed-size marks change in place.
 */
import { mateFailureWords } from "@t3tools/client-runtime/data/mateStatus";
import { releaseEndedTitle, type ReleaseEndedEvent } from "@t3tools/client-runtime/zerops";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { schemedAddresses } from "@t3tools/shared/proseWord";
import type { TimestampFormat } from "@t3tools/contracts/settings";
import {
  CheckIcon,
  CircleAlertIcon,
  ClockIcon,
  HourglassIcon,
  MessageSquareIcon,
  Minimize2Icon,
  PauseIcon,
  PlayIcon,
  RocketIcon,
  SendIcon,
  TerminalIcon,
  TriangleAlertIcon,
  Undo2Icon,
  XIcon,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { subscribeSecond } from "~/lib/secondTicker";
import { cn } from "~/lib/utils";
import {
  formatChatTimestampTooltip,
  formatDayAwareTimestamp,
  formatDayHeading,
  formatUpcomingTimestamp,
  spokenUpcomingTimestamp,
} from "../../timestampFormat";
import { usageLimitHistoryWords } from "../../zerops/noticeWords";
import { Button, InlineButton } from "../ui/button";
import { Card } from "../ui/card";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import type { DeliveryWords } from "./deliveryWords.logic";
import { type DrawnChangeNotice, formatWorkDuration } from "./conversation.logic";
import type { ConversationEvent, MessagesTimelineRow } from "./MessagesTimeline.logic";
import { RUN_END_PRESSES, waitedWords } from "./runCard.logic";
import { TEXT_EDGE } from "./runTray";
import { Text } from "~/components/ui/text";
import { Separator } from "~/components/ui/separator";
import { CrewReport } from "../ask/CrewReport";
import { FixAction } from "./FixAction";
import { LineMark } from "./LineMark";

/** Who the conversation is with: a Mate's colour, or the neutral one for a thread without a Mate. */
export interface ConversationSpeaker {
  readonly name: string;
  readonly tint: MateTintId;
  /** The shape its person picked for the Mate; a crewmate, or nobody, wears its tint's own. */
  readonly shape?: MateShapeId | undefined;
  /** A helper's own run (`HelperCard`): it works under the Mate, and wears no face of its own. */
  readonly helper?: boolean | undefined;
}

/** The mark of a line that says something went wrong, in the failed ink. */
export function NoteMark() {
  return (
    <LineMark>
      <TriangleAlertIcon className="text-status-failed-text" />
    </LineMark>
  );
}

/**
 * Something that went wrong, as the conversation says every such thing: one grey line with one
 * mark, in plain words, whole (it wraps, it is never cut), with what to do after it.
 */
function NoteLine({
  children,
  ...marks
}: {
  readonly children: ReactNode;
} & Record<`data-${string}`, string | undefined>) {
  return (
    <Text {...marks} className="flex min-w-0 items-start gap-2" render={<p />} variant="voice">
      <NoteMark />
      <span className="min-w-0 wrap-break-word">{children}</span>
    </Text>
  );
}

/**
 * A failure's words as a headline and its reason: up to the first colon the headline, in the
 * failed ink ("Didn't start"), the rest read as any line, so a long reason is not a red paragraph
 * and the eye finds what failed first. Words with no colon are all headline.
 */
function failureParts(words: string): { readonly head: string; readonly rest: string } {
  const at = words.indexOf(": ");
  return at === -1
    ? { head: words, rest: "" }
    : { head: words.slice(0, at), rest: words.slice(at + 2) };
}

/** What went wrong, in the failed ink and the weight of a name: the head of a failure's line. */
export function WrongWords({ children }: { readonly children: ReactNode }) {
  return <span className="font-medium text-status-failed-text">{children}</span>;
}

/** A failure's reason as it was told, each address in it (where to pay, what to renew) a link. */
export function ReasonWords({ words }: { readonly words: string }) {
  const parts: ReactNode[] = [];
  let cursor = 0;
  for (const { start, end, href } of schemedAddresses(words)) {
    parts.push(
      words.slice(cursor, start),
      <InlineButton
        // Above the press that covers its row; a long address wraps with the sentence.
        className="pointer-events-auto relative z-1 inline font-normal whitespace-normal wrap-anywhere"
        key={start}
        render={<a href={href} rel="noopener noreferrer" target="_blank" />}
      >
        {words.slice(start, end)}
      </InlineButton>,
    );
    cursor = end;
  }
  return (
    <>
      {parts}
      {words.slice(cursor)}
    </>
  );
}

function elapsedSince(since: string, leftOutMs: number, standingSince: string | null): string {
  const startedMs = Date.parse(since);
  const nowMs = standingSince === null ? Date.now() : Date.parse(standingSince);
  return formatWorkDuration(
    Number.isFinite(startedMs) && Number.isFinite(nowMs)
      ? Math.max(0, nowMs - startedMs - leftOutMs)
      : 0,
  );
}

/**
 * A duration that counts up by itself: its text node updates, the row never
 * re-renders. It leaves out `leftOutMs`, and stands still from
 * `standingSince` — the Mate's clock while it waits on the person.
 */
export function ElapsedSince({
  since,
  leftOutMs = 0,
  standingSince = null,
}: {
  readonly since: string;
  readonly leftOutMs?: number;
  readonly standingSince?: string | null;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const update = () => {
      if (ref.current) ref.current.textContent = elapsedSince(since, leftOutMs, standingSince);
    };
    update();
    // The one second clock (`subscribeSecond`): every counting duration writes in the same pass.
    return subscribeSecond(update);
  }, [since, leftOutMs, standingSince]);
  return (
    <span ref={ref} className="tabular-nums">
      {elapsedSince(since, leftOutMs, standingSince)}
    </span>
  );
}

/**
 * A message the Mate has not read yet: a small clock beside it, gone once the
 * Mate reads it. A read message carries nothing — reading is the normal case.
 */
export function MessageReceipt({
  receipt,
  speaker,
  resetsAt = null,
  timestampFormat = "locale",
}: {
  /** Queued behind the run, the message says so under its bubble instead (`QueuedMessageLine`). */
  readonly receipt: "sent" | "seen" | "held" | "unconfirmed";
  readonly speaker: ConversationSpeaker;
  /** A held message's reset, when the limit names one. */
  readonly resetsAt?: string | null;
  readonly timestampFormat?: TimestampFormat;
}) {
  if (receipt === "seen") return null;
  const label =
    receipt === "held"
      ? resetsAt === null
        ? "Sends when the limit resets"
        : `Sends when the limit resets ${spokenUpcoming(resetsAt, timestampFormat)}`
      : receipt === "unconfirmed"
        ? unconfirmedWords(speaker.name)
        : `Not read yet — ${speaker.name} reads it at its next step`;
  const Icon = receipt === "held" ? PauseIcon : ClockIcon;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            aria-label={label}
            className={cn(
              "inline-flex size-6 items-center justify-center",
              // Said only of a message that waits: one read at once blinked it for 57 ms.
              receipt === "sent" && "transition-opacity delay-500 duration-200 starting:opacity-0",
            )}
            data-message-receipt={receipt}
            role="img"
          />
        }
      >
        <Icon aria-hidden="true" className="size-3.5 text-muted-foreground" />
      </TooltipTrigger>
      <TooltipPopup side="left">{label}</TooltipPopup>
    </Tooltip>
  );
}

const unconfirmedWords = (name: string) => `${name} hasn't confirmed this message yet`;

/**
 * Under a message its Mate has not confirmed for a while: said where the message stands. The send
 * still waits for the answer, and nothing is asked of the person.
 */
export function UnconfirmedMessageLine({ speakerName }: { readonly speakerName: string }) {
  return (
    <Text
      className="mt-1 flex items-center justify-end pe-1.5"
      render={<p />}
      variant="note"
      data-unconfirmed-message-line=""
    >
      {unconfirmedWords(speakerName)}
    </Text>
  );
}

/**
 * Under a message a usage limit holds: when it goes, and Don't send — said where the message stands,
 * not only in a hover (the owner's pick, S6 on the "Composer Strips" board, 2026-10-12).
 */
export function HeldMessageLine({
  resetsAt,
  timestampFormat,
  onWithdraw,
}: {
  /** The limit's reset, when it names one. */
  readonly resetsAt: string | null;
  readonly timestampFormat: TimestampFormat;
  /** Takes the message back before it goes; null where it cannot be. */
  readonly onWithdraw: (() => void) | null;
}) {
  return (
    <Text
      className="mt-1 flex items-center justify-end gap-3 pe-1.5"
      render={<p />}
      variant="note"
      data-held-message-line=""
    >
      <span>
        {resetsAt === null
          ? "Sends when the limit resets"
          : `Sends when the limit resets ${spokenUpcoming(resetsAt, timestampFormat)}`}
      </span>
      {onWithdraw === null ? null : (
        <InlineButton tone="act" onClick={onWithdraw}>
          Don't send
        </InlineButton>
      )}
    </Text>
  );
}

/**
 * A message the engine queued behind the run at work, under its bubble: the word that says it
 * waits, and the press that takes it back before the Mate reads it. Once read, the line goes and
 * the card marks where it was read.
 */
export function QueuedMessageLine({
  why,
  takesBack,
  onTakeBack,
}: {
  /** Why it waits, as the record holds it (`deliveryWords`): shown on hover, or a tap on touch. */
  readonly why: DeliveryWords;
  /** The person may take it back, once the engine has it (never a read-along viewer). */
  readonly takesBack: boolean;
  /** `null` until the engine has it. */
  readonly onTakeBack: (() => void) | null;
}) {
  return (
    <Text
      className="mt-1 flex items-center justify-end gap-3 pe-1.5"
      render={<p />}
      variant="note"
      data-queued-message-line=""
    >
      <DeliveryWhy words={why}>
        <span className="flex items-center gap-1.5">
          <ClockIcon aria-hidden="true" className="size-3.5" />
          {why.line}
        </span>
      </DeliveryWhy>
      {onTakeBack !== null ? (
        <InlineButton tone="act" onClick={onTakeBack}>
          Take it back
        </InlineButton>
      ) : takesBack ? (
        // Its place until then: coming late, it pushed the words before it 76 px left.
        <span aria-hidden="true" className="invisible">
          <InlineButton tone="act" tabIndex={-1}>
            Take it back
          </InlineButton>
        </span>
      ) : null}
    </Text>
  );
}

/**
 * A message steered into a turn the person stopped before the Mate read it, under its bubble: it
 * was not read, and nothing reads it later. Send again starts a turn with it; Take it back puts
 * its words back in the composer. Both gone where the person may not (a read-along viewer).
 */
export function StoppedMessageLine({
  why,
  onSendAgain,
  onTakeBack,
}: {
  /** What happened, as the record holds it (`deliveryWords`): shown on hover, or a tap on touch. */
  readonly why: DeliveryWords;
  readonly onSendAgain: (() => void) | null;
  readonly onTakeBack: (() => void) | null;
}) {
  return (
    <Text
      className="mt-1 flex items-center justify-end gap-3 pe-1.5"
      render={<p />}
      variant="note"
      data-stopped-message-line=""
    >
      <DeliveryWhy words={why} />
      {onSendAgain === null ? null : (
        <InlineButton tone="act" onClick={onSendAgain}>
          Send again
        </InlineButton>
      )}
      {onTakeBack === null ? null : (
        <InlineButton tone="act" onClick={onTakeBack}>
          Take it back
        </InlineButton>
      )}
    </Text>
  );
}

/**
 * A message's delivery line whose reason opens beside it: on hover with a pointer, on a tap where
 * nothing hovers, in a tooltip's look.
 */
export function DeliveryWhy({
  words,
  children,
}: {
  readonly words: DeliveryWords;
  readonly children?: ReactNode;
}) {
  return (
    <Popover>
      <PopoverTrigger
        openOnHover
        delay={150}
        closeDelay={150}
        className="cursor-default"
        data-delivery-why=""
        nativeButton={false}
        render={<span role="button" tabIndex={0} />}
      >
        {children ?? words.line}
      </PopoverTrigger>
      <PopoverPopup variant="tooltip" side="top">
        {words.why}
      </PopoverPopup>
    </Popover>
  );
}

const spokenUpcoming = (iso: string, timestampFormat: TimestampFormat) =>
  spokenUpcomingTimestamp(iso, timestampFormat);

/** Where a day begins, or where the conversation went quiet for a while. */
export function Seam({
  row,
  timestampFormat,
}: {
  readonly row: Extract<MessagesTimelineRow, { kind: "seam" }>;
  readonly timestampFormat: TimestampFormat;
}) {
  const label =
    row.seam === "earlier"
      ? "Earlier conversation"
      : row.seam === "cut"
        ? (row.words ?? "Earlier turns stayed with the previous engine.")
        : row.seam === "imported"
          ? (row.words ?? "Now on another agent")
          : row.seam === "day"
            ? formatDayHeading(row.createdAt)
            : row.seam === "new"
              ? `New since ${formatDayAwareTimestamp(row.createdAt, timestampFormat, Date.now(), "within")}`
              : formatDayAwareTimestamp(row.createdAt, timestampFormat);
  // What changed about a crewmate around here is said on the same line, after its date.
  const words = row.notes === undefined ? label : [label, ...row.notes].join(" · ");
  // A seam parts the conversation: a rule across the column with its words in it, so a new day
  // reads as a break and never as one more grey line. Where what is new begins is the blue one.
  return (
    <Separator
      aria-label={words}
      data-seam={row.seam}
      tone={row.seam === "new" ? "info" : "default"}
    >
      {words}
    </Separator>
  );
}

/** An event's line: grey words on the text edge, its time on hover. */
function EventShell({
  children,
  icon,
  at,
  timestampFormat,
}: {
  readonly children: ReactNode;
  /** Its mark: what kind of thing happened. */
  readonly icon: ReactNode;
  readonly at: string | undefined;
  readonly timestampFormat: TimestampFormat;
}) {
  return (
    <Text
      className="flex min-w-0 items-center gap-2"
      render={<div />}
      variant="voice"
      data-conversation-event
    >
      <LineMark>{icon}</LineMark>
      {at === undefined ? (
        <span className="min-w-0 truncate">{children}</span>
      ) : (
        <Tooltip>
          <TooltipTrigger render={<span className="min-w-0 truncate" />}>{children}</TooltipTrigger>
          <TooltipPopup side="top">{formatChatTimestampTooltip(at, timestampFormat)}</TooltipPopup>
        </Tooltip>
      )}
    </Text>
  );
}

/**
 * How a production release that carried the Mate's work ended, where no ask's card says it: one
 * that didn't go live, a roll back that took the work out, the release that put it back. One line
 * on the text edge as every event is, its version in code ink; red only where it failed. One line
 * at one height, so it moves nothing as it arrives.
 */
function ReleaseEndedLine({
  event,
  at,
  timestampFormat,
}: {
  readonly event: ReleaseEndedEvent;
  readonly at: string;
  readonly timestampFormat: TimestampFormat;
}) {
  const title = releaseEndedTitle(event).map((part) =>
    typeof part === "string" ? (
      part
    ) : (
      <Text key={part.tag} variant="code">
        {part.tag}
      </Text>
    ),
  );
  if (event.outcome !== "live")
    return (
      <NoteLine data-conversation-event="release" data-release-outcome={event.outcome}>
        <WrongWords>{title}</WrongWords>
        {event.cause === undefined ? null : ` · ${event.cause}`}
        {event.stillRuns === undefined ? null : (
          <>
            {" "}
            · <Text variant="code">{event.stillRuns}</Text> still runs
          </>
        )}
      </NoteLine>
    );
  return (
    <EventShell
      at={at}
      icon={event.rollbackOf === undefined ? <RocketIcon /> : <Undo2Icon />}
      timestampFormat={timestampFormat}
    >
      <span data-conversation-event="release" data-release-outcome={event.outcome}>
        {title}
      </span>
    </EventShell>
  );
}

function CommentedNoticeWords({
  notice,
  title,
}: {
  readonly notice: DrawnChangeNotice;
  readonly title: string;
}) {
  const person = useRecordedPerson(notice.personId);
  const by = notice.personId === null ? "GitHub" : person === "you" ? "You" : (person ?? "Someone");
  const mate = useAtomValue(
    shownHqMateIdentitiesAtom,
    (mates) => mates[notice.toldMateProjectId]?.name,
  );
  return `${by} commented on ${title} · ${mate ?? "Mate"} was told`;
}

export function ChangeNoticeWords({ notice }: { readonly notice: DrawnChangeNotice }) {
  return <CommentedNoticeWords notice={notice} title={`"${notice.changeRef.title}"`} />;
}

/**
 * A failure is one grey line with one mark: what happened, how often, what to do. A refusal reads
 * as the Mate's other surfaces say it (`mateFailureWords`), and the conversation's latest turn
 * ends in the press that goes on with it.
 */
function FailedLine({
  event,
  at,
  speaker,
  driver,
  onTryAgain,
}: {
  readonly event: Extract<Parameters<typeof EventLine>[0]["event"], { readonly type: "failed" }>;
  readonly at: string;
  readonly speaker: ConversationSpeaker;
  readonly driver: string | null | undefined;
  readonly onTryAgain: ((run: string | undefined) => void) | null | undefined;
}) {
  const repeated =
    event.times === undefined || event.times < 2
      ? null
      : `${event.times} times${
          event.lastAt === undefined
            ? ""
            : ` in ${formatWorkDuration(Math.max(0, Date.parse(event.lastAt) - Date.parse(at)))}`
        }`;
  const { head, rest } = failureParts(event.words);
  const { again, changeRefusal: refusal } = event;
  const offered = again !== undefined && onTryAgain != null;
  return (
    <NoteLine data-conversation-event="failed">
      <WrongWords>{head}</WrongWords>
      {refusal !== undefined ? (
        ` · ${refusal.cause}`
      ) : rest === "" ? null : (
        <>
          {" "}
          <ReasonWords words={mateFailureWords(rest, driver, speaker.name)} />
        </>
      )}
      {repeated === null ? null : ` · ${repeated}`}
      {/* What to do next is the press where it stands; words only where it does not. */}
      {event.next === undefined || offered ? null : ` ${event.next}`}
      {refusal === undefined || refusal.fix === null ? null : (
        <>
          {" "}
          <FixAction
            inline
            label={refusal.fix.press}
            mate={refusal.fix.mate}
            problem={refusal.fix.problem}
          />
        </>
      )}
      {offered ? (
        <>
          {" "}
          <InlineButton tone="act" data-run-try-again="" onClick={() => onTryAgain(again.run)}>
            {RUN_END_PRESSES.tryAgain.press}
          </InlineButton>
        </>
      ) : null}
    </NoteLine>
  );
}

/** Something that happened in the conversation, not something the Mate wrote. */
export function EventLine({
  event,
  at,
  speaker,
  timestampFormat,
  driver,
  onTryAgain,
}: {
  readonly event: ConversationEvent;
  readonly at: string;
  readonly speaker: ConversationSpeaker;
  readonly timestampFormat: TimestampFormat;
  /** The conversation's agent driver: only its own refusal reads as one. */
  readonly driver?: string | null | undefined;
  /** Goes on with a run that failed; none where the reader may not send now. */
  readonly onTryAgain?: ((run: string | undefined) => void) | null | undefined;
}) {
  switch (event.type) {
    case "change-notice":
      return (
        <EventShell
          at={at}
          icon={<MessageSquareIcon className="size-3.5" />}
          timestampFormat={timestampFormat}
        >
          <ChangeNoticeWords notice={event.event} />
        </EventShell>
      );
    case "release":
      return <ReleaseEndedLine at={at} event={event.event} timestampFormat={timestampFormat} />;
    case "compaction":
      return (
        <EventShell at={at} icon={<Minimize2Icon />} timestampFormat={timestampFormat}>
          {speaker.name} summarised the earlier conversation to keep going
        </EventShell>
      );
    case "failed":
      return (
        <FailedLine
          at={at}
          driver={driver}
          event={event}
          onTryAgain={onTryAgain}
          speaker={speaker}
        />
      );
    case "resumed":
      return (
        <EventShell at={at} icon={<PlayIcon />} timestampFormat={timestampFormat}>
          The usage limit reset — {speaker.name} picked up where the work stopped
        </EventShell>
      );
    case "command": {
      const { command } = event;
      const condensing = command.name === "compact" && !event.done;
      const words =
        command.name === "compact"
          ? event.done
            ? `${speaker.name} summarised the earlier conversation to keep going`
            : "Summarising the earlier conversation"
          : `You ran /${command.name}${command.args ? ` ${command.args}` : ""}`;
      return (
        <EventShell
          at={at}
          icon={command.name === "compact" ? <Minimize2Icon /> : <TerminalIcon />}
          timestampFormat={timestampFormat}
        >
          {words}
          {condensing ? (
            // It runs for minutes: its clock, the work line's, is its sign of
            // life. Done, the line says what it came to and nothing more.
            <>
              {" · "}
              <ElapsedSince since={at} />
            </>
          ) : null}
        </EventShell>
      );
    }
    case "waited":
      return (
        <EventShell at={at} icon={<PauseIcon />} timestampFormat={timestampFormat}>
          {waitedWords(event.from, event.to, timestampFormat)}
        </EventShell>
      );
    case "crew-report":
      return <CrewReport text={event.text} />;
  }
}

/**
 * A quiet row at the conversation's end for something the person can still act on, such as a
 * command's answer or a setup failure.
 */
export interface ConversationNotice {
  readonly id: string;
  /** Its mark: what kind of thing happened. */
  readonly icon: ReactNode;
  /** What happened, on one line; its key words in `<strong>`. */
  readonly words: ReactNode;
  /** What more it says, under its line: a command's whole answer. */
  readonly detail?: ReactNode;
  /** Its one action, a text button at the row's end. */
  readonly action?: {
    readonly label: string;
    readonly onAction: () => void;
    /** Why it cannot run now: it stays, disabled, and says why on hover. */
    readonly unavailable?: string | null;
  };
  readonly dismissLabel?: string;
  readonly onDismiss?: () => void;
  /**
   * It says that something failed: its words whole, wrapped, four lines and the rest scrolled in
   * the row — a failure's words are never cut.
   */
  readonly failed?: boolean;
  /**
   * What a screen reader is told once when it comes (`NoticeAnnouncer`), outside the list: a row
   * the list remounts as it scrolls would say it again.
   */
  readonly announce?: string;
  /** The person's own action brought it: it brings the conversation to its end (`personNoticeArrived`). */
  readonly byPerson?: boolean;
}

/** A notice's row: an event's grammar — its mark on the text edge, its words — and its action. */
export function NoticeLine({ notice }: { readonly notice: ConversationNotice }) {
  const { action } = notice;
  const unavailable = action?.unavailable ?? null;
  const button =
    action === undefined ? null : (
      <InlineButton
        tone="act"
        className="ms-3 shrink-0"
        disabled={unavailable !== null}
        onClick={action.onAction}
      >
        {action.label}
      </InlineButton>
    );
  return (
    <div
      className="min-w-0 text-prose text-muted-foreground [&_strong]:font-medium [&_strong]:text-foreground"
      data-conversation-notice={notice.id}
    >
      <div
        className={cn(
          "flex min-h-8 min-w-0",
          notice.failed ? "items-start py-1.5" : "items-center",
        )}
      >
        <span className="me-2 flex h-5 shrink-0 items-start">
          {notice.failed ? <NoteMark /> : <LineMark>{notice.icon}</LineMark>}
        </span>
        {notice.failed ? (
          <span className="max-h-20 min-w-0 flex-1 overflow-y-auto whitespace-pre-wrap wrap-break-word">
            {notice.words}
          </span>
        ) : (
          <span className="min-w-0 flex-1 truncate">{notice.words}</span>
        )}
        {button !== null && unavailable !== null ? (
          <Tooltip>
            <TooltipTrigger render={<span className="inline-flex shrink-0" />}>
              {button}
            </TooltipTrigger>
            <TooltipPopup side="top">{unavailable}</TooltipPopup>
          </Tooltip>
        ) : (
          button
        )}
        {notice.onDismiss === undefined ? null : (
          <Button
            aria-label={notice.dismissLabel ?? "Dismiss"}
            className="ms-2 shrink-0"
            onClick={notice.onDismiss}
            size="icon-sm"
            variant="ghost"
          >
            <XIcon />
          </Button>
        )}
      </div>
      {notice.detail === undefined ? null : <div className="ps-5 pb-1">{notice.detail}</div>}
    </div>
  );
}

/**
 * Says each failed notice to a screen reader once, as it comes: one live region outside the list,
 * whose words change only when another notice asks to be said (`ConversationNotice.announce`).
 */
export function NoticeAnnouncer({
  notices,
}: {
  readonly notices: ReadonlyArray<ConversationNotice>;
}) {
  const said = notices.flatMap((notice) => (notice.announce ? [notice.announce] : [])).at(-1);
  return (
    <div aria-live="assertive" className="sr-only" data-notice-announcer="">
      {said ?? ""}
    </div>
  );
}

/**
 * The ask a Mate's first sign-in sends for its person — "You asked Wren to stand up development
 * of Fernwood" — as a quiet line on the text edge, never a bubble in the person's words: the words
 * are the product's, sent for them. Its time on hover, as every event's.
 */
export function StandUpAskLine({
  words,
  at,
  timestampFormat,
}: {
  readonly words: string;
  readonly at: string;
  readonly timestampFormat: TimestampFormat;
}) {
  return (
    <div className="px-3.25 sm:px-4.25" data-mate-standup-ask>
      <EventShell at={at} icon={<SendIcon />} timestampFormat={timestampFormat}>
        {words}
      </EventShell>
    </div>
  );
}

/**
 * What stopped the turn, in the failure tone: its icon on the text edge, its
 * words after it. Only a turn-ending error, or a failure no run shows at the
 * conversation's end, reaches here — a step that failed on the way stays in
 * the log it belongs to.
 */
export function ErrorLine({
  label,
  detail,
  calm = false,
  onDismiss,
}: {
  readonly label: string;
  readonly detail?: string | undefined;
  /** An expected refusal — a usage limit, a sign-in — told, never alerted. */
  readonly calm?: boolean | undefined;
  /** The conversation's end row goes at a quiet ×. */
  readonly onDismiss?: (() => void) | undefined;
}) {
  const extra = detail !== undefined && detail.trim() !== label.trim() ? detail : null;
  const line = (
    <div
      className="flex min-h-7 min-w-0 flex-1 items-start py-1 text-prose text-foreground"
      data-conversation-error
      role={calm ? "status" : "alert"}
    >
      <span aria-hidden="true" className="me-2 flex h-5 shrink-0 items-center">
        <CircleAlertIcon
          className={cn(
            "size-3.5",
            calm ? "text-status-attention-text" : "text-status-failed-text",
          )}
        />
      </span>
      <div className="min-w-0">
        <p className="min-w-0">{label}</p>
        {extra ? <p className="min-w-0 text-muted-foreground">{extra}</p> : null}
      </div>
    </div>
  );
  if (onDismiss === undefined) return line;
  return (
    <div className="flex min-w-0 items-start gap-2">
      {line}
      <Button
        aria-label="Dismiss"
        className="mt-1"
        onClick={onDismiss}
        size="icon-sm"
        variant="ghost"
      >
        <XIcon />
      </Button>
    </div>
  );
}

/**
 * A usage limit in the person's words, whose plan is used up — "Rosa can't start: your Claude
 * plan is used up", then until when — never the provider's own notice.
 */
function planUsedUpWords(input: {
  readonly mateName: string;
  readonly provider: string;
  /** The limit refused the turn before it did anything. */
  readonly beforeStart: boolean;
}): string {
  const plan = input.provider === "coding agent" ? "coding agent's" : input.provider;
  return `${input.mateName} ${input.beforeStart ? "can't start" : "can't go on"}: your ${plan} plan is used up`;
}

/** A moment as a sentence says it: "at 10:25 PM", "yesterday at 10:25 PM", "on Sep 24 at 9:14 PM". */
function spokenMoment(iso: string, timestampFormat: TimestampFormat): string {
  const stamp = formatDayAwareTimestamp(iso, timestampFormat);
  if (stamp.startsWith("Yesterday ")) return `yesterday at ${stamp.slice("Yesterday ".length)}`;
  const dated = stamp.match(/^([A-Z][a-z]{2} \d{1,2}(?:, \d{4})?) (.+)$/);
  return dated ? `on ${dated[1]} at ${dated[2]}` : `at ${stamp}`;
}

/** The server's own reading of a pause, when it keeps one: the reset and the thread's switch. */
export interface ServerUsagePause {
  readonly resetsAt: string;
  readonly autoResume: boolean;
  /** The window that refused ("7-day"); a stand-in ("usage") names none. */
  readonly window?: string;
}

/**
 * What Continue does at a usage limit, wherever it stands: before a known reset it says why it
 * waits instead of trying (`waits`), unless the Mate's engine tries the provider itself; a limit
 * recovered early, or one whose reset passed or is unknown, is tried at once.
 */
function useLimitContinue({
  refused,
  resetsAt,
  onContinue,
  triesBeforeReset,
}: {
  /** The source still refuses (`MateLimit` "limited"). */
  readonly refused: boolean;
  readonly resetsAt: string | null;
  readonly onContinue: (() => void) | null;
  readonly triesBeforeReset: boolean;
}): { readonly waits: boolean; readonly press: () => void } {
  const [waitingAt, setWaitingAt] = useState<string | null>(null);
  return {
    waits: refused && resetsAt !== null && waitingAt === resetsAt,
    press: () => {
      if (refused && resetsAt !== null && !triesBeforeReset) setWaitingAt(resetsAt);
      else onContinue?.();
    },
  };
}

/**
 * Continue on the head of a card the usage limit cut, at its right edge, as a restart's Continue
 * stands there (the owner's B5, 2026-10-12): while the card waits for the reset — `pause` null
 * once it no longer does. A pending question comes first; before a known reset it says why it
 * waits rather than trying again.
 */
export function LimitContinue({
  pause,
  speaker,
  limit = NO_MATE_LIMIT,
  onContinue = null,
  triesBeforeReset = false,
  blockedByAnswer = false,
  nowMs,
  timestampFormat,
}: {
  readonly pause: { readonly resetsAt: string | null; readonly provider?: string } | null;
  readonly speaker: ConversationSpeaker;
  /** Current source refusal; a recorded deadline alone cannot block another attempt. */
  readonly limit?: MateLimit | undefined;
  readonly onContinue?: (() => void) | null;
  readonly triesBeforeReset?: boolean;
  readonly blockedByAnswer?: boolean;
  readonly nowMs?: number;
  readonly timestampFormat: TimestampFormat;
}) {
  const resetsAt = limit.kind === "none" ? (pause?.resetsAt ?? null) : limit.resetsAt;
  const provider = pause?.provider ?? (limit.kind === "none" ? undefined : limit.provider);
  const { waits, press } = useLimitContinue({
    refused: limit.kind === "limited",
    resetsAt,
    onContinue,
    triesBeforeReset,
  });
  if (pause === null) return null;
  if (blockedByAnswer) return <span>Answer the pending question to continue.</span>;
  if (waits && resetsAt !== null) {
    return (
      <span data-limit-wait="">
        {speaker.name} can't continue with {provider ?? "the coding agent"} before{" "}
        {formatUpcomingTimestamp(resetsAt, timestampFormat, nowMs)}.
      </span>
    );
  }
  if (onContinue === null) return null;
  return (
    <Button className="relative z-1" variant="ghost" size="sm" onClick={press}>
      Continue
    </Button>
  );
}

/** Another agent the work a usage limit holds can go on with now, and the press that does it. */
export interface ContinueOn {
  readonly agent: string;
  readonly press: () => void;
}

/**
 * A usage limit as one calm pause, quiet once the Mate picked up again — however many attempts
 * the limit refused. While it holds the thread it is a box across the conversation's column, as
 * an ask is: its mark, whose limit it is, when it resets under that, and Continue at its end.
 * Once it is history it is a centred line like an event's.
 */
export function PauseBlock({
  mate = null,
  row,
  speaker,
  nowMs,
  timestampFormat,
  serverPause,
  limit = NO_MATE_LIMIT,
  onContinue = null,
  continueOn = null,
  triesBeforeReset = false,
  blockedByAnswer = false,
  stage = true,
}: {
  readonly mate?: Parameters<typeof MateConnectionState>[0]["mate"] | undefined;
  readonly row: Extract<MessagesTimelineRow, { kind: "pause" }>;
  readonly speaker: ConversationSpeaker;
  readonly nowMs: number;
  readonly timestampFormat: TimestampFormat;
  /** Present only on the pause that holds the thread now, on a server that keeps one. */
  readonly serverPause: ServerUsagePause | null;
  /** Current source refusal; a historical deadline alone cannot block another attempt. */
  readonly limit?: MateLimit;
  readonly onContinue?: (() => void) | null;
  /**
   * The way on before the reset: "Continue on Codex" switches the conversation to
   * that agent and continues the work on it, in one press. Null where no other agent would
   * answer, or the person may not change its agent.
   */
  readonly continueOn?: ContinueOn | null;
  /**
   * The Mate's engine tries the provider itself and pauses again if it still refuses: Continue
   * asks it before a known reset too (the limit may be gone early: another account signed in).
   */
  readonly triesBeforeReset?: boolean;
  readonly blockedByAnswer?: boolean;
  /**
   * Whether the server's live pause fills its room with the Mate's face; in a conversation only
   * the pause with nothing after it does (`livePauseStageId`), else it is the notice card.
   */
  readonly stage?: boolean;
}) {
  const resumed = row.resumedAt !== null;
  const resetsAt = limit.kind === "none" ? row.resetsAt : limit.resetsAt;
  const refused = limit.kind === "limited";
  const passed = limit.kind === "expired";
  // The refusal's own record names whose limit it was from the first paint; the live limit only
  // when the record does not (a later read of the session would rename it under the reader).
  const provider = row.provider ?? (limit.kind === "none" ? undefined : limit.provider);
  const window = row.window ?? serverPause?.window;
  const autoResume = serverPause?.autoResume ?? false;
  // A limit that still holds the work (refused, or its reset passed while the engine still holds
  // it) is the live card, the one place Continue stands; any other is a past event's line.
  const holds = !resumed && (refused || passed);
  const { waits, press } = useLimitContinue({
    refused,
    resetsAt,
    onContinue,
    triesBeforeReset,
  });
  // When it resets, as said: once, for the headline and the line under it.
  const resetWords =
    resetsAt === null ? null : formatUpcomingTimestamp(resetsAt, timestampFormat, nowMs);
  const detail = passed
    ? "Reset time passed. Continue to try again."
    : waits && resetsAt !== null
      ? `${speaker.name} can't continue with ${provider ?? "the coding agent"} before ${resetWords}: the provider's limit still holds this work.`
      : resetsAt === null
        ? "The coding agent hasn't given a reset time yet."
        : serverPause === null
          ? `It resets ${resetWords}.`
          : autoResume
            ? `${speaker.name} tries again by itself then.`
            : `It resets ${resetWords}. Automatic continuation is off.`;
  // The way on before the reset: the same work, on another agent.
  const continueOnPress =
    !holds || continueOn === null ? null : (
      <Button onClick={continueOn.press} size="sm" variant="ghost">
        {`Continue on ${continueOn.agent}`}
      </Button>
    );
  const continuePress =
    onContinue === null && !blockedByAnswer ? null : (
      <Button disabled={blockedByAnswer} onClick={press} size="sm" variant="secondary">
        Continue
      </Button>
    );
  if (stage && holds && refused && serverPause !== null) {
    const voice = mateNoticeVoice({
      reachability: null,
      conversationShown: false,
      nowMs,
      mateName: speaker.name,
      limit: { provider: provider ?? "coding agent", detail, window },
    });
    if (voice.surface === "none") return null;
    return (
      <div className="h-full" data-conversation-pause="paused">
        <MateConnectionState
          mate={mate}
          face="sleep"
          headline={voice.headline ?? ""}
          secondary={voice.secondary ?? ""}
          severity={voice.severity}
          actions={
            <div className="flex flex-col items-center gap-4">
              {blockedByAnswer ? (
                <Text render={<p />} variant="voice">
                  Respond to {speaker.name}'s pending request before continuing.
                </Text>
              ) : null}
              {continuePress === null && continueOnPress === null ? null : (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {continuePress}
                  {continueOnPress}
                </div>
              )}
            </div>
          }
        />
      </div>
    );
  }
  const held =
    row.held > 0 ? (
      <Tooltip>
        <TooltipTrigger render={<Text className="shrink-0" variant="meta" />}>
          {oneOrMany(row.held, "1 more attempt", `${row.held} more attempts`)}
        </TooltipTrigger>
        <TooltipPopup>Refused by the limit during this pause</TooltipPopup>
      </Tooltip>
    ) : null;
  if (holds) {
    // Its reset is the headline's while it is ahead; a line under it says only what that leaves
    // out, and a reset that passed is said there instead.
    const untilWords = passed ? null : resetWords;
    const saysDetail = passed || resetsAt === null || (serverPause !== null && waits) || autoResume;
    // The conversation's box, as an ask draws it (`AskCard`): it spans the column, and its mark,
    // its words and its press stand on the text edge, where a notice's line under it has its own.
    return (
      <Card data-conversation-pause={passed ? "expired" : "paused"} role="status" variant="flat">
        <div className="@container grid min-w-0 px-3 py-3.5 sm:px-4">
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2.5 @max-md:grid-cols-1">
            <div className="grid min-w-0 grid-cols-[20px_minmax(0,1fr)] gap-x-2 gap-y-0.5">
              <span
                aria-hidden="true"
                className="flex h-6 items-center justify-center text-muted-foreground [&_svg]:size-4"
              >
                <HourglassIcon />
              </span>
              <span className="flex min-w-0 flex-wrap items-baseline gap-x-2" data-pause-head>
                <span className="min-w-0 text-prose text-foreground">
                  {planUsedUpWords({
                    mateName: speaker.name,
                    provider: provider ?? "coding agent",
                    beforeStart: row.beforeStart === true,
                  })}
                  {untilWords === null ? null : (
                    <>
                      {" until "}
                      <span className="font-semibold">{untilWords}</span>
                    </>
                  )}
                  .
                </span>
                {held}
              </span>
              {saysDetail ? (
                <Text className="col-start-2" render={<p />} variant="remark" data-pause-detail>
                  {detail}
                </Text>
              ) : null}
              {blockedByAnswer ? (
                <Text className="col-start-2" render={<p />} variant="remark">
                  Respond to {speaker.name}'s pending request before continuing.
                </Text>
              ) : null}
            </div>
            {continuePress === null && continueOnPress === null ? null : (
              <div className="flex min-w-0 flex-wrap justify-end gap-2">
                {continueOnPress}
                {continuePress}
              </div>
            )}
          </div>
        </div>
      </Card>
    );
  }
  // Picked up, the same place says so in one quiet line, and the server's resume message beside
  // it draws nothing (`resumesToldByPause`): the stop is told once.
  if (resumed) {
    return (
      <div className={TEXT_EDGE} data-conversation-pause="resumed" role="status">
        <EventShell at={row.resumedAt!} icon={<CheckIcon />} timestampFormat={timestampFormat}>
          {`${speaker.name} picked the work up${row.resumedOn === undefined ? "" : ` on ${row.resumedOn}`} ${spokenMoment(row.resumedAt!, timestampFormat)}`}
        </EventShell>
      </div>
    );
  }
  // A limit that holds nothing any more is a past event: one quiet line like the others between
  // turns, its mark, its words and its time, on the conversation's text edge; nothing to press.
  return (
    <div className={TEXT_EDGE} data-conversation-pause="historical" role="status">
      <EventShell at={row.createdAt} icon={<HourglassIcon />} timestampFormat={timestampFormat}>
        {`${usageLimitHistoryWords(provider ?? "coding agent", null, null, speaker.name, timestampFormat, window).replace(/\.$/u, "")} ${spokenMoment(row.createdAt, timestampFormat)}`}
      </EventShell>
    </div>
  );
}
