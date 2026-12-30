import {
  AsteriskIcon,
  CornerDownRightIcon,
  OctagonAlertIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { use, type ReactNode } from "react";
import { cn } from "~/lib/utils";
import { MARK_COLUMN, MARK_GAP, type MarkLine, Mark, HelperFace } from "./RunMarks";
import { AnswerFiles, PersonMark } from "./RunPersonMark";
import { Bubble, ROW } from "./RunBubble";
import { NoteBubble, ThoughtBubble } from "./RunWordsBubbles";
import { questionAskState } from "../ask/QuestionAsk";
import { StepBubble } from "./RunCallBubbles";
import {
  StandupBubble,
  OperationBubble,
  ChecksBubble,
  IncidentMark,
  IncidentBubble,
} from "./RunOperationBubbles";
import { HelpersBubble, TaskBubble, PlanBubble } from "./RunHelperBubbles";
import { NoticeBubble, EventCaption, noticeInk } from "./RunNoticeBubbles";
import { CrewSeamActivity, CrewToldLine, CrewToldMark } from "../zerops/crew/CrewTaskCard";
import { MateMessageRunLine, MateMessageRunMark } from "../zerops/MateMessageRow";
import { echoOfMessage } from "./messagePictures.logic";
import { Text } from "../ui/text";
import { InlineButton } from "../ui/button";
import { mayTakeBack } from "./timelineRows/words.logic";
import type { ChatMessage } from "../../types";
import { MateFace } from "../zerops/primitives";
import type { PersonInto, RecordItem } from "./timelineRows/row";
import { TimelineRowCtx } from "./timelineContext";
import { formatDayAwareTimestamp } from "../../timestampFormat";
import { YOU } from "../zerops/SidebarMateRow.logic";
import { stepOf } from "~/zerops/runSteps/steps";
import { useRecordedPerson } from "~/zerops/useZeropsMateOwners";
import { ChatLineContext, InSlotContext, useRisesIn } from "./runCardContext";
import type { ChatLine } from "./runChatLine";
import { deliveryWords } from "./deliveryWords.logic";
import { DeliveryWhy } from "./ConversationRows";
import { FromCallNote } from "./call/FromCallNote";
import { deriveDisplayedUserMessageState } from "~/lib/terminalContext";

/** A thought's mark: a small asterisk, fainter than a call's. */
export const THOUGHT_MARK = (
  <AsteriskIcon aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground/70" />
);

/**
 * A thought's mark where it stands: its asterisk in the log; in the working
 * row the Mate's own face at work, as every item there wears while it is
 * what the Mate does now (the board, 2026-11-10).
 */
function ThoughtMark() {
  if (!use(InSlotContext)) return THOUGHT_MARK;
  return <OwnFace state="working" />;
}

/**
 * Where a message the person sent into the run reached the Mate: "Read your message"; those still
 * waiting in the queue behind the run (`waiting`, how many in a row) have not reached it, and are next.
 */
function ReadYourMessage({
  into,
  moved,
  message,
}: {
  readonly into?: SentInto;
  readonly moved?: boolean;
  /** The message sent into the run: its author may send one its agent did not get again. */
  readonly message?: ChatMessage;
}) {
  const { asker, speaker, timestampFormat, onSendAgain } = use(TimelineRowCtx);
  const author = useRecordedPerson(message?.by ?? null);
  // Under a message sent into the run, its delivery in words (R3): held by the running step, read
  // when the model took it, or only sent where nobody told; one moved to a task of its own says so.
  if (into !== undefined) {
    const words = deliveryWords(moved === true ? { kind: "moved" } : into, speaker.name, (at) =>
      formatDayAwareTimestamp(at, timestampFormat),
    );
    const again =
      moved !== true &&
      (into.kind === "refused" || into.kind === "unknown") &&
      message !== undefined &&
      onSendAgain != null &&
      mayTakeBack({ recorded: message.by !== undefined, author });
    return (
      <Text className="flex items-center justify-end gap-3" variant="meta">
        <DeliveryWhy words={words} />
        {again ? (
          <InlineButton onClick={() => onSendAgain(message)}>Send again</InlineButton>
        ) : null}
      </Text>
    );
  }
  const yours = asker === undefined || asker === YOU;
  return (
    <Bubble kind="person-read" size={ROW} tone="tool">
      {yours ? "Read your message" : `Read ${asker}'s message`}
    </Bubble>
  );
}

/** Where a message sent into the run stands: held, taken at a time, sent, refused or unknown. */
type SentInto = PersonInto;

/**
 * A message the person sent into the running turn: one bubble in the card, where it was sent (R2),
 * its delivery under it.
 */
function SentIntoRun({
  text,
  files,
  into,
  moved,
  fromCall,
  message,
}: {
  readonly message: ChatMessage;
  readonly text: string;
  readonly files: Parameters<typeof AnswerFiles>[0]["attachments"];
  readonly into: SentInto;
  readonly moved: boolean;
  /** The Mate wrote and sent it for them on a call. */
  readonly fromCall: boolean;
}) {
  return (
    <div className="flex w-full flex-col items-end gap-1">
      {fromCall ? <FromCallNote /> : null}
      {files.length > 0 ? <AnswerFiles attachments={files} /> : null}
      {text.trim().length > 0 ? <PersonMark words={text} /> : null}
      <ReadYourMessage into={into} message={message} moved={moved} />
    </div>
  );
}

/** Its words' mark: its own face, at rest — who is speaking, beside what it said. */
function SpeakerMark() {
  return <OwnFace state="idle" />;
}

/** The Mate's own face in its 20 px mark, or a helper's. */
function OwnFace({ state }: { readonly state: "idle" | "working" }) {
  const { speaker } = use(TimelineRowCtx);
  if (speaker.helper) return <HelperFace />;
  return <MateFace shape={speaker.shape} size={20} state={state} tint={speaker.tint} />;
}

/**
 * A record's item as its line of the chat; `undone` the failures that stand
 * quiet (`recoveredFailures`): a later step undid them, or their run ended well.
 */
export function itemLine(item: RecordItem, undone: ReadonlySet<string>): ChatLine {
  switch (item.kind) {
    case "step":
      return {
        key: item.key,
        bubble: <StepBubble step={item.step} undone={undone.has(item.key)} />,
        call: true,
      };
    case "call":
      if (item.entry.questionAnswer !== undefined) {
        const attachments = Object.values(item.entry.questionAnswer.attachmentsByQuestionId).flat();
        return { key: item.key, bubble: <AnswerFiles attachments={attachments} />, theirs: true };
      }
      return {
        key: item.key,
        bubble: <StepBubble step={stepOf(item.entry, undefined, false)} />,
        call: true,
      };
    case "thought":
      return {
        key: item.key,
        bubble: <ThoughtBubble messages={item.messages} />,
        mark: <ThoughtMark />,
        markLine: "thought",
      };
    case "note":
      return {
        key: item.key,
        bubble: <NoteBubble message={item.message} />,
        mark: <SpeakerMark />,
        markLine: "voice",
        said: true,
      };
    case "question":
      return {
        key: item.key,
        bubble: <RunQuestion item={item} />,
        mark: <SpeakerMark />,
        markLine: "voice",
        asks: true,
        said: true,
      };
    case "person": {
      // Another Mate's message or HQ's notice is no word of the person's: a line under its
      // sender's mark, never the person's bubble.
      const other = item.message?.mateMessage;
      // The person's words as their own row shows them: the terminal output they attached is the
      // agent's context, never drawn as text, and its pictures stand apart, no label among them.
      const echo =
        item.message === undefined
          ? undefined
          : echoOfMessage(
              deriveDisplayedUserMessageState(item.message.text).visibleText,
              item.message.attachments ?? [],
            );
      if (item.message !== undefined && echo !== undefined && other !== undefined)
        return {
          key: item.key,
          bubble: (
            <Bubble kind="mate-message" tone="speech">
              <MateMessageRunLine item={other} line={echo.line} />
            </Bubble>
          ),
          mark: <MateMessageRunMark item={other} />,
          markLine: "voice",
        };
      // A message they sent into the run stands here whole, where the agent got it, its answer
      // under it; one the agent moved behind the run says so under it and opens the next turn.
      if (item.message !== undefined && echo !== undefined && item.into !== undefined) {
        return {
          key: item.key,
          bubble: (
            <SentIntoRun
              files={item.message.attachments ?? []}
              text={echo.words}
              into={item.into}
              message={item.message}
              moved={item.message.movedBehind === true}
              fromCall={item.message.fromCall === true}
            />
          ),
          theirs: true,
        };
      }
      // An answer to its question stands whole on their side.
      if (item.words === undefined)
        return {
          key: item.key,
          bubble: <ReadYourMessage />,
          mark: (
            <CornerDownRightIcon aria-hidden="true" className="size-3.5 text-muted-foreground" />
          ),
          markLine: "call",
        };
      return { key: item.key, bubble: <PersonMark words={item.words} />, theirs: true };
    }
    case "crew":
      return {
        key: item.key,
        bubble: (
          <Bubble kind="crew-told" tone="speech">
            <CrewToldLine card={item.card} />
          </Bubble>
        ),
        mark: <CrewToldMark card={item.card} />,
        markLine: "voice",
      };
    case "operation":
      return {
        key: item.key,
        bubble:
          item.operation.kind === "standup" && item.noResult === undefined ? (
            <StandupBubble operation={item.operation} undone={undone.has(item.key)} />
          ) : (
            <OperationBubble
              noResult={item.noResult}
              operation={item.operation}
              undone={undone.has(item.key)}
            />
          ),
        call: true,
      };
    case "helpers":
      return { key: item.key, bubble: <HelpersBubble entry={item.entry} />, call: true };
    case "task":
      return {
        key: item.key,
        bubble: <TaskBubble entry={item.entry} undone={undone.has(item.key)} />,
        call: true,
      };
    case "plan":
      return { key: item.key, bubble: <PlanBubble plan={item.plan} />, call: true };
    case "strip":
      return {
        key: item.key,
        bubble: <ChecksBubble strip={item.strip} undone={undone.has(item.key)} />,
        call: true,
      };
    case "incident":
      return {
        key: item.key,
        bubble: <IncidentBubble incident={item.incident} />,
        mark: <IncidentMark incident={item.incident} />,
        markLine: "call",
      };
    case "event":
      return { key: item.key, bubble: <EventCaption event={item.event} />, across: true };
    case "crew-seam":
      return {
        key: item.key,
        bubble: <CrewSeamActivity seam={item.seam} words={item.words} />,
        across: true,
      };
    case "error":
    case "warning": {
      const quiet = undone.has(item.key);
      const Sign = item.kind === "warning" ? TriangleAlertIcon : OctagonAlertIcon;
      return {
        key: item.key,
        bubble: <NoticeBubble entry={item.entry} kind={item.kind} quiet={quiet} />,
        markLine: "call",
        mark: (
          <Sign aria-hidden="true" className={cn("size-4 shrink-0", noticeInk(item.kind, quiet))} />
        ),
      };
    }
  }
}

/**
 * A line of the chat: the Mate's column — each bubble's mark beside its first
 * line, its face at the column's foot, on the status line — then the bubble;
 * the person's words on their own side; or a caption across both.
 */
export function ChatRow({
  lineKey,
  across,
  theirs,
  pairs = false,
  said = false,
  mark,
  markLine,
  children,
}: {
  /** The line it draws: what its plop finds it by. */
  readonly lineKey: string;
  readonly across: boolean;
  readonly theirs: boolean;
  /** It answers the question right above it: right under it, no gap. */
  readonly pairs?: boolean;
  /** The Mate's words: 14 px over and under them, where rows stand 8 px apart. */
  readonly said?: boolean;
  readonly mark?: ReactNode;
  readonly markLine?: MarkLine | undefined;
  readonly children: ReactNode;
}) {
  const rises = useRisesIn();
  const inSlot = use(InSlotContext);
  // In the working row an item stands alone: the panel's own padding is its room.
  const roomy = said && !inSlot;
  // What it opens is kept by its key, across its slot row and its history row.
  children = <ChatLineContext value={lineKey}>{children}</ChatLineContext>;
  if (across) {
    return (
      <li className="min-w-0" data-chat-row data-run-key={lineKey}>
        {children}
      </li>
    );
  }
  return (
    <li
      className={cn("flex min-w-0 items-start", MARK_GAP, pairs ? "-mt-2" : roomy && "my-1.5")}
      data-chat-row
      data-run-key={lineKey}
    >
      {/* The mark column: what kind of line it is, so the log's lines tell apart and every line's
          words start on one edge. The Mate's own words wear its face, as a step wears its kind:
          without it they stood markless among marked lines, and read as nobody's. */}
      {mark === undefined ? (
        <span aria-hidden="true" className={MARK_COLUMN} />
      ) : (
        <Mark line={markLine}>{mark}</Mark>
      )}
      {/* Only what arrives while the person watches rises in. */}
      <div
        className={cn(
          "flex min-w-0 flex-1",
          theirs && "justify-end",
          rises && "animate-run-rise motion-reduce:animate-none",
        )}
        data-run-rises={rises ? "" : undefined}
      >
        {children}
      </div>
    </li>
  );
}

/**
 * Items of a run's record as its work draws them, each its row (`itemLine`): a closed card's kept
 * words. None is a step whose failure a later one undid: they are words.
 */
export function ItemRows({
  items,
}: {
  readonly items: ReadonlyArray<Parameters<typeof itemLine>[0]>;
}) {
  return items.map((item) => {
    const line = itemLine(item, NONE_UNDONE);
    return (
      <ChatRow
        key={line.key}
        across={false}
        lineKey={line.key}
        mark={line.mark}
        markLine={line.markLine}
        said={line.said === true}
        theirs={line.theirs === true}
      >
        {line.bubble}
      </ChatRow>
    );
  });
}

const NONE_UNDONE: ReadonlySet<string> = new Set();

/**
 * A question the Mate asked with its question tool, in its work: its words in its bubble, and what
 * became of it once told. Its choices stand once, in the box that asks above the message field.
 */
function RunQuestion({ item }: { readonly item: Extract<RecordItem, { kind: "question" }> }) {
  const inSlot = use(InSlotContext);
  const by = useRecordedPerson(item.standing.kind === "answered" ? item.standing.by : null);
  // Still waiting, it is answered in the one box that asks, above the message field: here it is
  // what its Mate said. In the working row its words stand on the row's own ground, beside its
  // face: the row is their bubble, never a bubble in a row in a card. In the work above, it is
  // its Mate's bubble as its other words are.
  if (item.standing.kind === "waiting") {
    const words = (
      <span className="grid min-w-0 gap-0.5">
        {item.questions.map((question) => (
          <span className="min-w-0 text-foreground" key={question}>
            {question}
          </span>
        ))}
      </span>
    );
    return inSlot ? (
      <div className="min-w-0 text-prose">{words}</div>
    ) : (
      <Bubble kind="note" tone="speech">
        {words}
      </Bubble>
    );
  }
  // Told, in the work it is still what its Mate said, its face beside it: its words in its
  // bubble and what became of it under them, never a second mark of its own.
  const told = questionAskState(
    item.standing.kind === "answered" ? { ...item.standing, by } : item.standing,
  );
  return (
    <Bubble kind="note" tone="speech">
      <span className="grid min-w-0 gap-0.5">
        {item.questions.map((question) => (
          <span className="min-w-0 text-foreground" key={question}>
            {question}
          </span>
        ))}
        {told.kind === "waiting" || told.kind === "reading" ? null : (
          <Text render={<span />} variant="remark">
            {told.words}
          </Text>
        )}
      </span>
    </Bubble>
  );
}
