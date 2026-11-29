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
import {
  changeReference,
  type ChangeLandedEvent,
  type ChangeNoticeRow,
  type ReleaseEndedEvent,
} from "@t3tools/client-runtime/zerops";
import { useOpenReview } from "~/zerops/review";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import type { TimestampFormat } from "@t3tools/contracts/settings";
import {
  CheckIcon,
  CircleAlertIcon,
  ClockIcon,
  GitMergeIcon,
  GitPullRequestIcon,
  MessageSquareIcon,
  Minimize2Icon,
  PauseIcon,
  PlayIcon,
  RocketIcon,
  SendIcon,
  TerminalIcon,
  TriangleAlertIcon,
  XIcon,
} from "lucide-react";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";

import { subscribeSecond } from "~/lib/secondTicker";
import { cn } from "~/lib/utils";
import {
  formatChatTimestampTooltip,
  formatDayAwareTimestamp,
  formatUpcomingTimestamp,
  spokenUpcomingTimestamp,
} from "../../timestampFormat";
import { usageLimitWords, usageLimitHistoryWords } from "../../zerops/noticeWords";
import { Alert, AlertAction } from "../ui/alert";
import { Button, InlineButton } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { formatWorkDuration } from "./conversation.logic";
import type { ConversationEvent, MessagesTimelineRow } from "./MessagesTimeline.logic";
import { waitedWords } from "./runCard.logic";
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
export function NoteLine({
  children,
  mark,
  ...marks
}: {
  readonly children: ReactNode;
  /** Its mark where it is not the warning: a state's dot for something that waits. */
  readonly mark?: ReactNode;
} & Record<`data-${string}`, string | undefined>) {
  return (
    <Text {...marks} className="flex min-w-0 items-start gap-2" render={<p />} variant="remark">
      {mark ?? <NoteMark />}
      <span className="min-w-0 wrap-break-word">{children}</span>
    </Text>
  );
}

/**
 * A failure's words as a headline and its reason: up to the first colon the headline, in the
 * failed ink ("Didn't start"), the rest read as any line, so a long reason is not a red paragraph
 * and the eye finds what failed first. Words with no colon are all headline.
 */
export function failureParts(words: string): { readonly head: string; readonly rest: string } {
  const at = words.indexOf(": ");
  return at === -1
    ? { head: words, rest: "" }
    : { head: words.slice(0, at), rest: words.slice(at + 2) };
}

/** What went wrong, in the failed ink and the weight of a name: the head of a failure's line. */
export function WrongWords({ children }: { readonly children: ReactNode }) {
  return <span className="font-medium text-status-failed-text">{children}</span>;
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
  readonly receipt: "sent" | "seen" | "held" | "queued" | "unconfirmed";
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
        : receipt === "queued"
          ? `Waiting — ${speaker.name} reads it when this turn ends`
          : `Not read yet — ${speaker.name} reads it at its next step`;
  const Icon = receipt === "held" ? PauseIcon : ClockIcon;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            aria-label={label}
            className="inline-flex size-4 items-center justify-center"
            data-message-receipt={receipt}
            role="img"
          />
        }
      >
        <Icon aria-hidden="true" className="size-3 text-muted-foreground" />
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
      {onWithdraw === null ? null : <InlineButton onClick={onWithdraw}>Don't send</InlineButton>}
    </Text>
  );
}

const spokenUpcoming = (iso: string, timestampFormat: TimestampFormat) =>
  spokenUpcomingTimestamp(iso, timestampFormat);

const WEEKDAY = new Intl.DateTimeFormat(undefined, {
  weekday: "long",
  month: "short",
  day: "numeric",
});
const DATE_WITH_YEAR = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  year: "numeric",
});

/** "Today", "Yesterday", "Wednesday, Sep 24", "Sep 24, 2025". */
function dayLabel(iso: string, nowMs: number = Date.now()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date(nowMs);
  const startOf = (value: Date) =>
    new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const days = Math.round((startOf(now) - startOf(date)) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return WEEKDAY.format(date);
  return date.getFullYear() === now.getFullYear()
    ? new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(date)
    : DATE_WITH_YEAR.format(date);
}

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
        : row.seam === "agent" || row.seam === "imported"
          ? (row.words ?? "Now on another agent")
          : row.seam === "day"
            ? dayLabel(row.createdAt)
            : row.seam === "new"
              ? `New since ${formatDayAwareTimestamp(row.createdAt, timestampFormat)}`
              : formatDayAwareTimestamp(row.createdAt, timestampFormat);
  // A seam parts the conversation: a rule across the column with its words in it, so a new day
  // reads as a break and never as one more grey line. Where what is new begins is the blue one.
  return (
    <Separator
      aria-label={label}
      data-seam={row.seam}
      tone={row.seam === "new" ? "info" : "default"}
    >
      {label}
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
      variant="remark"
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
 * How a production release ended, said into the conversation between two rules, as a day's seam
 * is: nobody here did it, and the Mate's next words follow from it. One line at one height, so it
 * moves nothing as it arrives.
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
  const tag = (name: string) => <Text variant="code">{name}</Text>;
  const live = event.outcome === "live";
  return (
    // A release is a break in the conversation, as a day is: a rule across the column, its words
    // and its mark in it.
    <Separator
      aria-label={live ? `${event.tag} is live` : `Release ${event.tag} didn't go live`}
      data-conversation-event="release"
      data-release-outcome={event.outcome}
    >
      <Tooltip>
        <TooltipTrigger render={<span className="flex min-w-0 items-center gap-1.5" />}>
          {live ? (
            <LineMark>
              <RocketIcon className="text-status-ok" />
            </LineMark>
          ) : (
            <NoteMark />
          )}
          <span className="min-w-0 truncate">
            {live ? (
              <>{tag(event.tag)} is live</>
            ) : (
              <>
                Release {tag(event.tag)} didn't go live
                {event.cause === undefined ? null : `: ${event.cause}`}
                {event.stillRuns === undefined ? null : <> · {tag(event.stillRuns)} still runs</>}
              </>
            )}
          </span>
        </TooltipTrigger>
        <TooltipPopup side="top">{formatChatTimestampTooltip(at, timestampFormat)}</TooltipPopup>
      </Tooltip>
    </Separator>
  );
}

/**
 * A merged change's title, which opens its review as the change's page does. Its parent is a
 * flex row, so a long title ends in an ellipsis and the words after it stay.
 */
export function LandedTitle({ event }: { readonly event: ChangeLandedEvent }) {
  const openReview = useOpenReview();
  return (
    <InlineButton
      className="min-w-0 shrink"
      tone="muted"
      onClick={(press) =>
        openReview(
          {
            kind: "change",
            groupId: event.groupId,
            repository: event.repository,
            number: event.number,
          },
          { from: press.currentTarget },
        )
      }
    >
      <span className="truncate">{event.title}</span>
    </InlineButton>
  );
}

/** The recorded merge of a change from this Mate. */
function LandedLine({
  event,
  at,
  timestampFormat,
}: {
  readonly event: ChangeLandedEvent;
  readonly at: string;
  readonly timestampFormat: TimestampFormat;
}) {
  return (
    <EventShell
      at={at}
      icon={<GitMergeIcon className="text-status-ok" />}
      timestampFormat={timestampFormat}
    >
      <span className="flex min-w-0">
        <LandedTitle event={event} />
        <span className="shrink-0 whitespace-pre"> merged</span>
      </span>
    </EventShell>
  );
}

function NoticePerson({
  userId,
  fallback = "Someone",
}: {
  readonly userId: string;
  readonly fallback?: string;
}) {
  const person = useRecordedPerson(userId);
  return person ?? fallback;
}

function CommentedNoticeWords({
  notice,
  title,
}: {
  readonly notice: Extract<ChangeNoticeRow, { phraseKey: "commented" }>;
  readonly title: string;
}) {
  const person = useRecordedPerson(notice.personId ?? "");
  const by = notice.personId === null ? "GitHub" : person === "you" ? "You" : (person ?? "Someone");
  const mate = useAtomValue(
    shownHqMateIdentitiesAtom,
    (mates) => mates[notice.toldMateProjectId]?.name,
  );
  return `${by} commented on ${title} · ${mate ?? "Mate"} was told`;
}

const mergeEndWords = {
  conflict: "It conflicts with main.",
  refused: "The merge was refused.",
  "check-failed": "A required check failed.",
  "no-right": "The person merging no longer has permission.",
  "turned-off": "Automatic merge was turned off.",
  "not-now": "Automatic merge was stopped.",
};

const changeNoticeIcons = {
  accepted: CheckIcon,
  "version-accepted": CheckIcon,
  "accepted-by-your-setting": CheckIcon,
  "accepted-by-rule": CheckIcon,
  "asked-by-you": SendIcon,
  "asks-you": SendIcon,
  "asked-by-person": SendIcon,
  "pr-opened": GitPullRequestIcon,
  "pr-updated-for-author": GitPullRequestIcon,
  "pr-updated": GitPullRequestIcon,
  "merged-by-you": GitMergeIcon,
  "merged-by-rule": GitMergeIcon,
  "merged-by-person": GitMergeIcon,
  "merged-in-mate": GitMergeIcon,
  "merged-on-github": GitMergeIcon,
  "merged-as-part-of": GitMergeIcon,
  "dropped-in-mate": XIcon,
  "closed-on-github": XIcon,
  "your-change-closed-on-github": XIcon,
  "not-merged": XIcon,
  "automatic-merge-ended": XIcon,
  commented: MessageSquareIcon,
} satisfies Record<ChangeNoticeRow["phraseKey"], typeof CheckIcon>;

export function ChangeNoticeWords({
  notice,
  mateName,
}: {
  readonly notice: ChangeNoticeRow;
  readonly mateName: string;
}) {
  const title = `"${notice.changeRef.title}"`;
  switch (notice.phraseKey) {
    case "accepted": {
      const hint = notice.mergeHint;
      return (
        <>
          {title} is on the Preview · it is a change now
          {hint?.kind === "ready" ? " · ready to merge" : null}
          {hint?.kind === "candidates" ? (
            <>
              {" · "}
              {hint.userIds.map((id, index) => (
                <Fragment key={id}>
                  {index > 0 ? " or " : null}
                  <NoticePerson userId={id} fallback="another person" />
                </Fragment>
              ))}
              {" can merge it"}
            </>
          ) : null}
        </>
      );
    }
    case "version-accepted":
      return `${title} on the Preview has the new version`;
    case "accepted-by-your-setting":
      return `Accepted by your setting · ${title}`;
    case "accepted-by-rule":
      return `Accepted by rule · ${title}`;
    case "commented":
      return <CommentedNoticeWords notice={notice} title={title} />;
    case "asked-by-you":
      return (
        <>
          You asked <NoticePerson userId={notice.recipientId} fallback="someone" /> to merge {title}
        </>
      );
    case "asks-you":
    case "asked-by-person": {
      const asker =
        notice.authorId === null ? "Someone" : <NoticePerson userId={notice.authorId} />;
      return (
        <>
          {asker}{" "}
          {notice.phraseKey === "asks-you" ? (
            <>asks you to merge {title}</>
          ) : (
            <>
              asked <NoticePerson userId={notice.recipientId} fallback="someone" /> to merge {title}
            </>
          )}
        </>
      );
    }
    case "pr-opened":
      return `PR #${notice.pullNumber} on GitHub opened for ${title}`;
    case "pr-updated-for-author":
      return `PR #${notice.pullNumber} on GitHub has the version you accepted`;
    case "pr-updated":
      return `PR #${notice.pullNumber} on GitHub has the new version of ${title}`;
    case "merged-by-you":
      return `Merged ${title}`;
    case "merged-by-rule":
      return `Merged ${title} automatically`;
    case "merged-by-person":
      return (
        <>
          <NoticePerson userId={notice.personId} /> merged {title}
        </>
      );
    case "merged-in-mate":
      return `${title} merged`;
    case "merged-on-github":
      return `${title} was merged on GitHub`;
    case "merged-as-part-of": {
      const { landing } = notice;
      const partOf =
        landing === undefined
          ? "another change"
          : changeReference(landing.number, () => landing.title);
      return `${title} was merged as part of ${partOf}`;
    }
    case "dropped-in-mate":
      return `${title} was dropped`;
    case "your-change-closed-on-github":
      return `${title} was closed on GitHub · your work stays in ${mateName}'s code`;
    case "closed-on-github":
      return (
        <>
          {title} was closed on GitHub ·{" "}
          {notice.authorId === null ? (
            "the work"
          ) : (
            <>
              <NoticePerson userId={notice.authorId} fallback="someone" />
              {"'s work"}
            </>
          )}
          {` stays in ${mateName}'s code`}
        </>
      );
    case "not-merged":
    case "automatic-merge-ended":
      return `${title} was not merged${notice.reasonKey === undefined ? "" : ` · ${mergeEndWords[notice.reasonKey]}`}`;
  }
}

/** Something that happened in the conversation, not something the Mate wrote. */
export function EventLine({
  event,
  at,
  speaker,
  timestampFormat,
}: {
  readonly event: ConversationEvent;
  readonly at: string;
  readonly speaker: ConversationSpeaker;
  readonly timestampFormat: TimestampFormat;
}) {
  switch (event.type) {
    case "landed":
      return <LandedLine at={at} event={event.event} timestampFormat={timestampFormat} />;
    case "change-notice": {
      const phrase = event.event.phraseKey;
      const Icon = changeNoticeIcons[phrase];
      const recordedAt =
        phrase === "pr-opened" ||
        phrase === "pr-updated" ||
        phrase === "pr-updated-for-author" ||
        phrase === "not-merged" ||
        phrase === "automatic-merge-ended"
          ? undefined
          : at;
      return (
        <EventShell
          at={recordedAt}
          icon={<Icon className="size-3.5" />}
          timestampFormat={timestampFormat}
        >
          <ChangeNoticeWords notice={event.event} mateName={speaker.name} />
        </EventShell>
      );
    }
    case "release":
      return <ReleaseEndedLine at={at} event={event.event} timestampFormat={timestampFormat} />;
    case "compaction":
      return (
        <EventShell at={at} icon={<Minimize2Icon />} timestampFormat={timestampFormat}>
          Context condensed — {speaker.name} kept a summary of the conversation so far
        </EventShell>
      );
    case "failed": {
      // A failure is one grey line with one mark: what happened, how often, what to do.
      const repeated =
        event.times === undefined || event.times < 2
          ? null
          : `${event.times} times${
              event.lastAt === undefined
                ? ""
                : ` in ${formatWorkDuration(Math.max(0, Date.parse(event.lastAt) - Date.parse(at)))}`
            }`;
      const { head, rest } = failureParts(event.words);
      const refusal = event.changeRefusal;
      return (
        <NoteLine data-conversation-event="failed">
          <WrongWords>{head}</WrongWords>
          {refusal === undefined ? (rest === "" ? null : ` ${rest}`) : ` · ${refusal.cause}`}
          {repeated === null ? null : ` · ${repeated}`}
          {event.next === undefined ? null : ` ${event.next}`}
          {refusal === undefined ? null : (
            <>
              {" "}
              <FixAction
                inline
                label={refusal.press}
                mate={refusal.mate}
                problem={refusal.problem}
              />
            </>
          )}
        </NoteLine>
      );
    }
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
            ? `Context condensed — ${speaker.name} kept a summary of the conversation so far`
            : "Condensing the context"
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
 * Something that happened which the person may still act on — a command's answer, a compaction to
 * offer, a branch that changed: a quiet row at the conversation's end while it holds, where the
 * composer's strips once stacked (the owner's pick, S6 on the "Composer Strips" board, 2026-10-12).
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
        className="ms-3 shrink-0"
        disabled={unavailable !== null}
        onClick={action.onAction}
      >
        {action.label}
      </InlineButton>
    );
  return (
    <div
      className="min-w-0 text-line text-muted-foreground [&_strong]:font-medium [&_strong]:text-foreground"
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
 * of Beviro" — as a quiet line on the text edge, never a bubble in the person's words: the words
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
      className="flex min-h-7 min-w-0 flex-1 items-start py-1 text-line text-foreground"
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

/**
 * A usage limit as one calm pause, quiet once the Mate
 * picked up again — however many attempts the limit refused. Both are one
 * block: a centred headline, what it says under its words, and its controls.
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
  const history = resumed || passed || !refused;
  const { waits, press } = useLimitContinue({
    refused,
    resetsAt,
    onContinue,
    triesBeforeReset,
  });
  const detail =
    !history && waits && resetsAt !== null
      ? `${speaker.name} can't continue with ${provider ?? "the coding agent"} before ${formatUpcomingTimestamp(resetsAt, timestampFormat, nowMs)}: the provider's limit still holds this work.`
      : resumed
        ? `${speaker.name} picked up again ${spokenMoment(row.resumedAt!, timestampFormat)}.`
        : passed
          ? "Reset time passed. Continue to try again."
          : !refused
            ? "Continue to try again."
            : resetsAt === null
              ? "The coding agent hasn't given a reset time yet."
              : serverPause === null
                ? `Reset time: ${formatUpcomingTimestamp(resetsAt, timestampFormat, nowMs)}.`
                : autoResume
                  ? `${speaker.name} will try again automatically at ${formatUpcomingTimestamp(resetsAt, timestampFormat, nowMs)}.`
                  : `Reset time: ${formatUpcomingTimestamp(resetsAt, timestampFormat, nowMs)}. Automatic continuation is off.`;
  const actions = !resumed ? (
    <div className="flex flex-col items-center gap-4">
      {blockedByAnswer ? (
        <Text render={<p />} variant="remark">
          Respond to {speaker.name}'s pending request before continuing.
        </Text>
      ) : null}
      {onContinue === null && !blockedByAnswer ? null : (
        <Button size="sm" variant="ghost" disabled={blockedByAnswer} onClick={press}>
          Continue
        </Button>
      )}
    </div>
  ) : null;
  if (stage && !history && serverPause !== null) {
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
          actions={actions}
        />
      </div>
    );
  }
  const pause = resumed ? "resumed" : passed ? "expired" : history ? "historical" : "paused";
  const words = (
    <div className="grid gap-3">
      <div className="flex min-w-0 flex-col items-center gap-1 text-line" data-pause-head>
        <span className="font-medium">
          {history
            ? usageLimitHistoryWords(
                provider ?? "coding agent",
                row.createdAt,
                resetsAt,
                speaker.name,
                timestampFormat,
                window,
              )
            : usageLimitWords(provider ?? "coding agent", undefined, speaker.name, window)}
        </span>
        {row.held > 0 ? (
          <Tooltip>
            <TooltipTrigger render={<Text className="shrink-0" variant="meta" />}>
              {row.held === 1 ? "1 more attempt" : `${row.held} more attempts`}
            </TooltipTrigger>
            <TooltipPopup>Refused by the limit during this pause</TooltipPopup>
          </Tooltip>
        ) : null}
      </div>
      <Text render={<p />} variant="remark" data-pause-detail>
        {detail}
      </Text>
    </div>
  );
  // Resumed, the same block goes quiet — history, not a state to act on: a line like an
  // event's — and keeps its height (its edge's room, its 12 px): newer rows may already sit
  // under it.
  return history ? (
    <div
      className="relative grid gap-3 border-y border-transparent py-3 text-center text-muted-foreground"
      data-conversation-pause={pause}
      role="status"
    >
      {words}
      {actions}
    </div>
  ) : (
    <Alert data-conversation-pause={pause} layout="centered">
      {words}
      {actions === null || actions === undefined ? null : <AlertAction>{actions}</AlertAction>}
    </Alert>
  );
}
