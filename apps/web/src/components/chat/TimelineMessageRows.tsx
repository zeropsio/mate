import { flushSync } from "react-dom";
import { oneOrMany } from "@t3tools/shared/listWords";
import { AssetImage, ImageUnavailable } from "~/assets/AssetImage";
import {
  type CSSProperties,
  type ReactNode,
  use,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ConversationWatchContext } from "~/components/chat/conversationWatch";
import { takeWordsStood } from "./wordsLanding";
import { FoldRoom } from "./timelinePanelStand";
import { easeRoomFrom } from "./runRoom";
import { FromCallNote } from "./call/FromCallNote";
import { CollapsibleUserMessageBody, UserMessageBody } from "./TimelineUserMessageBody";
import {
  createMessageAttachmentPreviewProjector,
  selectMessageImageResources,
} from "../../session-logic";
import { type ChatImageAttachment, type ChatMessage, isImageAttachment } from "../../types";
import ChatMarkdown, { MarkdownPictureSizesContext, MESSAGE_HEADING_LEVEL } from "../ChatMarkdown";
import { AgentCardFence } from "../ask/AgentCardFence";
import { queuedBubbleState } from "../../queuedMessageStore";
import { ArrowUpIcon, ClockIcon, RotateCcwIcon, XIcon, SquareKanbanIcon } from "lucide-react";
import { Button, InlineButton } from "../ui/button";
import { useSendAgain } from "./SendAgain";
import { buildExpandedImagePreview } from "./ExpandedImagePreview";
import { MessagePictureBody, useMessagePictureDimensions } from "./MessagePictures";
import { MessageFilesAbove, useMessageFileUrls } from "./MessageFiles";
import {
  placeMessagePictures,
  terminalContextsBySegment,
  unplacedMessageFiles,
} from "./messagePictures.logic";
import { useAssetUrlStates } from "../../assets/assetUrls";
import { MessageCopyButton } from "./MessageCopyButton";
import {
  mayTakeBack,
  messageAuthorWords,
  resolveAssistantMessageCopyState,
  shouldPreserveAssistantLineBreaks,
} from "./timelineRows/words.logic";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { deriveDisplayedUserMessageState } from "~/lib/terminalContext";
import { cn } from "~/lib/utils";
import { useEngineLiveMessage } from "./useEngineLiveMessage";
import {
  formatChatTimestampTooltip,
  formatDayAwareTimestamp,
  spokenUpcomingTimestamp as spokenUpcoming,
} from "../../timestampFormat";
import { deliveryWords, type MessageDelivery } from "./deliveryWords.logic";
import { TimelineRowActivityCtx, TimelineRowCtx } from "./timelineContext";
import { ANSWER_CARD, ANSWER_CARD_BODY, ANSWER_CARD_EDGE, TEXT_EDGE_OUT } from "./runTray";
import { TaskQuestionCard } from "../zerops/MateTaskCard";
import { Separator } from "~/components/ui/separator";
import { taskQuestionOf } from "@t3tools/shared/taskQuestion";
import { agentNameOf } from "@t3tools/shared/threadStatus";
import type { TurnId } from "@t3tools/contracts";
import { useRecordedPerson } from "~/zerops/useZeropsMateOwners";
import {
  HeldMessageLine,
  MessageReceipt,
  QueuedMessageLine,
  StoppedMessageLine,
  UnconfirmedMessageLine,
} from "./ConversationRows";
import { ChangeChipMomentContext } from "../zerops/changeChipMoment";
import { TurnChangeContext } from "../zerops/BareChangeNumber";
import { ChapterTaskContext, WordsItemContext } from "./chapterTask";
import type { CrewTaskOutcome, MessagesTimelineRow as TimelineRow } from "./timelineRows/row";
import { CrewSeamActivity } from "../zerops/crew/CrewTaskCard";
import { Text } from "~/components/ui/text";
import { MateFace } from "../zerops/primitives";
import { HelperFace } from "./RunMarks";
import { MessageBubble } from "~/components/ui/message-bubble";
import { PictureFrame } from "~/components/ui/picture-frame";
import { AnswerReport, AnswerWork } from "./TimelineWorkingRows";
import type { OutcomeModel } from "./conversation.logic";
import { wordsShowPicture } from "./runResult.logic";
import { answerTryOf, type AnswerTry } from "./answerTry.logic";

/**
 * The room of a line under a message that goes while the message stays: it closes as what comes
 * under it opens. Gone in one frame, a waiting message's line let the page down 22 px as its run
 * began, and the card its run opens pushed it back up.
 */
function ClosingRoom({ children }: { readonly children: ReactNode }) {
  const roomRef = useRef<HTMLDivElement>(null);
  const stoodRef = useRef(0);
  const stands = children !== null;
  useLayoutEffect(() => {
    const room = roomRef.current;
    const stood = stoodRef.current;
    stoodRef.current = stands ? (room?.offsetHeight ?? 0) : 0;
    if (room !== null && !stands && stood > 0) return easeRoomFrom(room, stood);
  }, [stands]);
  return (
    <div className="flow-root" ref={roomRef}>
      {children}
    </div>
  );
}

/**
 * A message's widest: four fifths of its row, and always the room its foot's time and copy take
 * beside it. Set by the row alone: a mark that comes or goes at the foot never moves its words.
 */
const BUBBLE_ROOM = "max-w-[min(80%,calc(100%-5rem))]";

/**
 * A message waiting for the running turn: a dashed user bubble with icon
 * actions inside it. The dashed outline and the clock carry the state; the
 * timing reads from the clock's tooltip.
 */
export function QueuedMessageTimelineRow({
  row,
}: {
  row: Extract<TimelineRow, { kind: "queued-message" }>;
}) {
  const ctx = use(TimelineRowCtx);
  const watching = use(ConversationWatchContext);
  const { queuedMessage } = row;
  const attachmentCount = queuedMessage.images.length;
  const contextCount = queuedMessage.terminalContexts.length + queuedMessage.reviewComments.length;
  const text = queuedMessage.prompt.trim();
  const state = queuedBubbleState({
    message: queuedMessage,
    isNext: row.isNext,
    heldAhead: row.heldAhead,
    blockedByAnswer: ctx.queueBlockedByAnswer === true,
  });
  return (
    <div className="flex flex-col items-end" data-queued-message-id={queuedMessage.id}>
      <MessageBubble className={BUBBLE_ROOM} queued>
        {text.length > 0 ? (
          <UserMessageBody
            text={text}
            terminalContexts={[]}
            skills={ctx.skills}
            markdownCwd={ctx.markdownCwd}
          />
        ) : null}
        {attachmentCount > 0 || contextCount > 0 ? (
          <div className={cn("text-secondary-label text-caption", text.length > 0 && "mt-1.5")}>
            {[
              attachmentCount > 0
                ? `${attachmentCount} attachment${oneOrMany(attachmentCount, "", "s")}`
                : null,
              contextCount > 0
                ? `${contextCount} context item${oneOrMany(contextCount, "", "s")}`
                : null,
            ]
              .filter(Boolean)
              .join(", ")}
          </div>
        ) : null}
        <div className="mt-2 flex items-start gap-4 text-secondary-label text-caption">
          {/* The clock's place: what it waits for, or why its send was refused, whole, the presses
              on its first line. */}
          {state.line === null ? (
            <Tooltip>
              <TooltipTrigger
                render={<span className="inline-flex h-7 items-center" />}
                aria-label={`Queued. ${state.clockLabel}.`}
              >
                <ClockIcon className="size-3.5" aria-hidden />
              </TooltipTrigger>
              <TooltipPopup side="bottom">{state.clockLabel}</TooltipPopup>
            </Tooltip>
          ) : (
            <span
              className={cn(
                "min-w-0 py-1.5 leading-4 wrap-anywhere",
                state.line.tone === "error" && "text-status-failed-text",
              )}
              data-queued-line={state.line.tone}
            >
              {state.line.text}
            </span>
          )}
          {watching ? null : (
            <div className="ml-auto flex items-center gap-0.5">
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      onPointerDown={(event) => event.preventDefault()}
                      // Held back while an answer is due, never pressed to do nothing: it says why.
                      aria-disabled={state.send.disabled ? true : undefined}
                      onClick={() => {
                        if (!state.send.disabled) ctx.onSteerQueuedMessage(queuedMessage.id);
                      }}
                      aria-label={state.send.label}
                    />
                  }
                >
                  {state.send.retry ? (
                    <RotateCcwIcon className="size-3.5" aria-hidden />
                  ) : (
                    <ArrowUpIcon className="size-3.5" aria-hidden />
                  )}
                </TooltipTrigger>
                <TooltipPopup
                  shortcut={
                    row.isNext && !state.send.disabled
                      ? ctx.steerQueuedMessageShortcutLabel
                      : undefined
                  }
                  side="bottom"
                >
                  {state.send.label}
                </TooltipPopup>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      onPointerDown={(event) => event.preventDefault()}
                      onClick={() => ctx.onRemoveQueuedMessage(queuedMessage.id)}
                      aria-label="Cancel and return to the composer"
                    />
                  }
                >
                  <XIcon className="size-3.5" aria-hidden />
                </TooltipTrigger>
                <TooltipPopup side="bottom">Cancel and return to the composer</TooltipPopup>
              </Tooltip>
            </div>
          )}
        </div>
      </MessageBubble>
    </div>
  );
}

function MessageAuthorHeading({ children }: { children: string }) {
  return <h3 className="sr-only select-none">{children}</h3>;
}

export function UserTimelineRow({ row }: { row: Extract<TimelineRow, { kind: "message" }> }) {
  const ctx = use(TimelineRowCtx);
  const author = useRecordedPerson(row.message.by ?? null);
  const stopper = useRecordedPerson(row.message.stoppedUnread?.by ?? null);
  const resources = useMemo(
    () => selectMessageImageResources(row.message.attachments),
    [row.message.attachments],
  );
  const previewStates = useAssetUrlStates(ctx.activeThreadEnvironmentId, resources);
  const pictureStates = useMemo(
    () =>
      new Map(resources.map((resource, index) => [resource.attachmentId, previewStates[index]!])),
    [previewStates, resources],
  );
  const [projectPreviews] = useState(createMessageAttachmentPreviewProjector);
  const messageWithPreviews = useMemo(() => {
    const urlsById = new Map(
      resources.flatMap((resource, index) => {
        const state = previewStates[index];
        return state?._tag === "Success" ? [[resource.attachmentId, state.url] as const] : [];
      }),
    );
    return projectPreviews(row.message, (attachment) => urlsById.get(attachment.id));
  }, [previewStates, projectPreviews, resources, row.message]);
  const userImages = (messageWithPreviews.attachments ?? []).filter(isImageAttachment);
  // The client's own placeholder for an image-only message is nothing the person wrote.
  const displayedUserMessage = deriveDisplayedUserMessageState(
    row.imageOnly ? "" : row.message.text,
  );
  const terminalContexts = displayedUserMessage.contexts;
  // Pictures sit where the person put them; images no label places stay above the words.
  const placedPictures = useMemo(
    () =>
      placeMessagePictures(displayedUserMessage.visibleText, messageWithPreviews.attachments ?? []),
    [displayedUserMessage.visibleText, messageWithPreviews.attachments],
  );
  const pictureContexts = useMemo(
    () =>
      placedPictures ? terminalContextsBySegment(placedPictures.segments, terminalContexts) : null,
    [placedPictures, terminalContexts],
  );
  const pictureDimensions = useMessagePictureDimensions(ctx.activeThreadEnvironmentId, resources);
  const imagesAbove = placedPictures?.unplaced ?? userImages;
  // Files sit where their labels stand; a phone's, with none, above the words.
  const messageAttachments = messageWithPreviews.attachments;
  const filesAbove = useMemo(
    () =>
      placedPictures?.unplacedFiles ??
      unplacedMessageFiles(displayedUserMessage.visibleText, messageAttachments ?? []),
    [displayedUserMessage.visibleText, messageAttachments, placedPictures],
  );
  const shownFiles = useMemo(
    () =>
      (messageAttachments ?? []).filter(
        (attachment) =>
          filesAbove.includes(attachment) ||
          (placedPictures?.segments.some(
            (segment) => segment.kind === "file" && segment.file === attachment,
          ) ??
            false),
      ),
    [filesAbove, messageAttachments, placedPictures],
  );
  const fileUrls = useMessageFileUrls(ctx.activeThreadEnvironmentId, shownFiles);
  const expandImage = (image: ChatImageAttachment) => {
    const preview = buildExpandedImagePreview(userImages, image.id);
    if (preview) ctx.onImageExpand(preview);
  };

  const own = mayTakeBack({ recorded: row.message.by !== undefined, author });
  const heldRunId = row.message.heldRunId;
  const withdrawHeld =
    own && heldRunId !== undefined && ctx.onWithdrawHeldMessage
      ? () => ctx.onWithdrawHeldMessage?.(row.message.id, heldRunId)
      : null;
  const { notDelivered, stoppedUnread } = row.message;
  const sendAgain = useSendAgain(row.message, own);
  // Archived, no composer stands to take its words: Restore comes first.
  const takeBackStopped =
    own &&
    stoppedUnread?.waits === true &&
    ctx.onTakeBackStopped &&
    ctx.sendAgainFrom?.inBox !== null
      ? (again: boolean) =>
          ctx.onTakeBackStopped?.(row.message.id, stoppedUnread.runId, stoppedUnread.itemId, again)
      : null;
  const held = row.receipt === "held";
  // Queued behind the run, its line under the bubble says so and takes it back.
  const queued = row.receipt === "queued";
  const withdrawsHere = withdrawHeld !== null && !held && !queued;
  const agent = ctx.driver == null ? null : agentNameOf(ctx.driver);
  const { waitsFor } = row.message;
  const sayDelivery = (delivery: MessageDelivery) =>
    deliveryWords(delivery, ctx.speaker.name, (at) =>
      formatDayAwareTimestamp(at, ctx.timestampFormat),
    );
  // Its engine says when this message's limit resets; an older one, only the conversation's limit.
  const resetsAt =
    waitsFor?.on === "limit"
      ? (waitsFor.until ?? null)
      : ctx.limit?.kind === "limited"
        ? ctx.limit.resetsAt
        : null;
  const heldWords = held
    ? sayDelivery({
        kind: "held",
        resets: resetsAt === null ? null : spokenUpcoming(resetsAt, ctx.timestampFormat),
        agent,
      })
    : null;

  return (
    <>
      {/* Sent as a task the Mate writes (the composer's Task: Moss writes it, or `/board`): said
          over the bubble, on its side, in the words of the card the Mate's task stands in, so it
          never reads as an ordinary message the Mate is about to work on. */}
      {row.message.forBoard === true ? (
        <Text
          className="flex items-center justify-end gap-1.5 pb-1.5"
          data-message-for-board=""
          render={<p />}
          variant="voice"
        >
          <SquareKanbanIcon aria-hidden="true" className="size-3.5" />
          For the Board
        </Text>
      ) : null}
      {row.message.fromCall === true ? <FromCallNote /> : null}
      {/* The time and actions sit beside the bubble's foot rather than under it:
        a hover-only strip in flow would add a blank line under every message.
        The receipt stays: it is how the person knows the Mate read it. */}
      <div className="group flex flex-row-reverse items-end gap-1">
        {/* One bubble for every message: a message sent as a turn ended can
          become the next turn's opener, and it must not change its size. */}
        <MessageBubble
          className={cn("relative shrink-0", BUBBLE_ROOM)}
          data-message-aside={row.aside ? "true" : undefined}
          queued={queued && row.message.queued === true}
        >
          <MessageAuthorHeading>
            {messageAuthorWords({
              recorded: row.message.by !== undefined,
              author,
              asker: ctx.asker,
            })}
          </MessageAuthorHeading>
          {imagesAbove.length > 0 && (
            <div className="mb-2 grid max-w-[420px] grid-cols-2 gap-2">
              {imagesAbove.map((image: ChatImageAttachment) => {
                const state = pictureStates.get(image.id);
                return (
                  // The frame is the press's content, not around it: a frame that clips its
                  // picture would clip the press's focus ring too.
                  <div key={image.id} className="grid">
                    {state?._tag === "Failure" ? (
                      <PictureFrame size="control">
                        <ImageUnavailable reason={state.reason} />
                      </PictureFrame>
                    ) : image.previewUrl ? (
                      <Button
                        className="block size-full cursor-zoom-in"
                        aria-label={`Preview ${image.name}`}
                        onClick={() => expandImage(image)}
                        variant="bare"
                      >
                        <PictureFrame className="h-full" size="control">
                          <AssetImage
                            loading="lazy"
                            decoding="async"
                            src={image.previewUrl}
                            alt={image.name}
                            className="block max-h-[220px] w-full object-contain"
                            style={{ aspectRatio: `${image.width ?? 16} / ${image.height ?? 9}` }}
                          />
                        </PictureFrame>
                      </Button>
                    ) : (
                      <PictureFrame size="control">
                        <span className="flex min-h-[72px] items-center justify-center px-2 py-3 text-center text-secondary-label text-2xs">
                          {image.name}
                        </span>
                      </PictureFrame>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          <MessageFilesAbove files={filesAbove} urls={fileUrls} />
          {placedPictures ? (
            <MessagePictureBody
              segments={placedPictures.segments}
              dimensions={pictureDimensions}
              states={pictureStates}
              onOpen={expandImage}
              fileUrls={fileUrls}
              renderText={(segment) => (
                <CollapsibleUserMessageBody
                  part={String(segment.after)}
                  text={segment.text}
                  terminalContexts={[...(pictureContexts?.get(segment.after) ?? [])]}
                  skills={ctx.skills}
                  markdownCwd={ctx.markdownCwd}
                />
              )}
            />
          ) : (
            <CollapsibleUserMessageBody
              text={displayedUserMessage.visibleText}
              terminalContexts={terminalContexts}
              skills={ctx.skills}
              markdownCwd={ctx.markdownCwd}
            />
          )}
        </MessageBubble>
        {/* One foot line, on the bubble's last line (its bottom padding below it): the time,
          its presses and the receipt, every mark in the same box, centred on the time. In a
          narrow chat the time wraps before the bubble gives up any room. */}
        <div className="mb-2.5 flex h-6 min-w-0 flex-1 items-center justify-end">
          <div className="flex items-center gap-1 text-caption tabular-nums opacity-0 transition-opacity duration-200 pointer-coarse:opacity-100 focus-within:opacity-100 group-hover:opacity-100">
            <Tooltip>
              <TooltipTrigger
                render={<Text className="text-end leading-3" render={<p />} variant="meta" />}
              >
                {formatDayAwareTimestamp(row.message.createdAt, ctx.timestampFormat)}
              </TooltipTrigger>
              <TooltipPopup>
                {formatChatTimestampTooltip(row.message.createdAt, ctx.timestampFormat)}
              </TooltipPopup>
            </Tooltip>
            <div className="flex shrink-0 items-center">
              {/* A phone has room for the time and one press beside the bubble: Don't send, while
                  the message can still be taken back, then copy in its place. */}
              {displayedUserMessage.copyText && (
                <span className={cn("contents", withdrawsHere && "max-sm:hidden")}>
                  <MessageCopyButton text={displayedUserMessage.copyText} />
                </span>
              )}
              {/* Held, Don't send stands in the line under the message. */}
              {withdrawsHere ? (
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        type="button"
                        size="icon-xs"
                        variant="ghost"
                        aria-label="Don't send"
                        onClick={withdrawHeld}
                      />
                    }
                  >
                    <XIcon aria-hidden />
                  </TooltipTrigger>
                  <TooltipPopup>Don't send</TooltipPopup>
                </Tooltip>
              ) : null}
            </div>
          </div>
          {row.receipt !== null &&
          row.receipt !== "queued" &&
          row.receipt !== "stopped" &&
          row.receipt !== "undelivered" ? (
            <MessageReceipt
              receipt={row.receipt}
              speaker={ctx.speaker}
              held={heldWords}
              unreported={row.message.pickupUnreported === true}
            />
          ) : null}
        </div>
      </div>
      <ClosingRoom>
        {queued ? (
          <QueuedMessageLine
            why={
              row.saidBelow === true
                ? null
                : sayDelivery({
                    kind: "queued",
                    by: row.message.movedByAgent === true ? "agent" : "person",
                    wait: waitsFor,
                    agent,
                  })
            }
            brief={row.message.queued !== true}
            onRestore={waitsFor?.on === "restore" ? (ctx.onRestore ?? null) : null}
            onTakeBack={withdrawHeld}
            takesBack={own && ctx.onWithdrawHeldMessage != null}
          />
        ) : null}
      </ClosingRoom>
      {heldWords !== null ? <HeldMessageLine onWithdraw={withdrawHeld} words={heldWords} /> : null}
      {row.receipt === "stopped" ? (
        <StoppedMessageLine
          why={sayDelivery({
            kind: "stopped",
            mine: own && (stoppedUnread?.by === undefined || stopper === "you"),
            waits: stoppedUnread?.waits === true,
            again: takeBackStopped !== null,
            // Its author reads whose Stop it was while they may still act on it.
            ...(takeBackStopped !== null && stopper !== null && stopper !== "you"
              ? { by: stopper }
              : {}),
          })}
          sendAgain={
            takeBackStopped === null ? null : (
              <InlineButton onClick={() => takeBackStopped(true)}>Send again</InlineButton>
            )
          }
          onTakeBack={takeBackStopped === null ? null : () => takeBackStopped(false)}
        />
      ) : null}
      {row.receipt === "undelivered" && notDelivered !== undefined ? (
        <StoppedMessageLine
          why={sayDelivery({
            ...(notDelivered.state === "crew" || notDelivered.state === "dropped"
              ? { kind: notDelivered.state }
              : {
                  kind: notDelivered.state,
                  ...(notDelivered.why === undefined ? {} : { why: notDelivered.why }),
                  again: sendAgain !== null,
                }),
          })}
          sendAgain={sendAgain}
          onTakeBack={null}
        />
      ) : null}
      {row.receipt === "unconfirmed" ? (
        <UnconfirmedMessageLine speakerName={ctx.speaker.name} />
      ) : null}
    </>
  );
}

/** The Mate's answer to a settled turn, set for reading. */
export function AssistantTimelineRow({ row }: { row: Extract<TimelineRow, { kind: "message" }> }) {
  return (
    <>
      <FoldRoom fold={row.foldsFrom} words={row.message.id} />
      <TurnChangeContext value={row.change ?? null}>
        <ChapterTaskContext value={row.chapterTask ?? null}>
          <WordsItemContext value={row.message.id}>
            <MateProse
              message={row.message}
              report={row.report ?? null}
              showMeta={row.showAssistantMeta}
              // `part-words`: under what is not its run's line (a task's heading, a seam, a message);
              // `turn`: opening a turn of their own, as under the lead's hand-out.
              speaks={row.gap === "part-words" || row.gap === "turn"}
              headed={row.cardWords === true}
              underTask={row.underTask === true}
              olderChapter={row.olderChapter === true}
              askedSince={row.askedSince}
              cutByStop={row.cutByStop === true}
              taskOutcomes={row.taskOutcomes ?? NO_OUTCOMES}
            />
          </WordsItemContext>
        </ChapterTaskContext>
      </TurnChangeContext>
    </>
  );
}

/**
 * The Mate talking to the person — its answer, or the words the person
 * answered: prose on the conversation's text edge, one hand for both, with
 * no bubble and no face (the person's words are the bubbles). Its copy and
 * its time stand on a line of their own under it, shown on hover — reserved,
 * so showing them moves nothing, and under the words, so they cover none
 * and no edge clips them (the owner, 2026-09-26: "placement of this utterly
 * sucks + its even cut of overflow").
 */
/**
 * The Mate's words in its prose hand: the answer's type, links and chips. In an automated Mate's
 * task conversation, words ending on the agent's `QUESTION:` line are the words before it, then
 * the Mate asking: while the latest turn's task may still wait on the answer, the one card of an
 * ask (`TaskQuestionCard`), on the column's edges out of the prose's inset, with a line's leading
 * as its margin so the row keeps its rhythm; in an earlier turn, the question as its words.
 */
function MateProseWords({
  text,
  at,
  streaming,
  turnId,
}: {
  readonly text: string;
  /** When they were said: the moment a change chip reads its state at. */
  readonly at: string;
  readonly streaming: boolean;
  /** The turn they were said in: only the latest turn's question may still wait. */
  readonly turnId: TurnId | null;
}) {
  const ctx = use(TimelineRowCtx);
  const { latestTurnId } = use(TimelineRowActivityCtx);
  const asked = ctx.automatedTask == null ? null : taskQuestionOf(text);
  const prose = (words: string) => (
    <ChangeChipMomentContext value={at}>
      <ChatMarkdown
        variant="answer"
        text={words}
        cwd={ctx.markdownCwd}
        AgentCard={AgentCardFence}
        threadRef={ctx.threadRef ?? undefined}
        isStreaming={streaming}
        lineBreaks={shouldPreserveAssistantLineBreaks(words)}
        skills={ctx.skills}
        headingLevelOffset={MESSAGE_HEADING_LEVEL}
        onOpenImage={ctx.onImageExpand}
        onRunShellCommand={ctx.onRunShellCommand}
      />
    </ChangeChipMomentContext>
  );
  // Only the latest turn's question may still wait on its answer; an earlier one is its words.
  const waits =
    asked?.question !== undefined &&
    ctx.automatedTask != null &&
    ctx.threadRef !== null &&
    turnId !== null &&
    turnId === latestTurnId;
  return (
    <>
      <MessageAuthorHeading>{ctx.speaker.name}</MessageAuthorHeading>
      {asked?.question === undefined || ctx.automatedTask == null || ctx.threadRef === null ? (
        prose(text)
      ) : !waits ? (
        prose(asked.rest === "" ? asked.question : `${asked.rest}\n\n${asked.question}`)
      ) : (
        <>
          {asked.rest === "" ? null : prose(asked.rest)}
          <div className={cn(TEXT_EDGE_OUT, asked.rest === "" ? "mt-0.75" : "mt-5.25", "pb-0.75")}>
            <TaskQuestionCard
              conversationId={ctx.threadRef.threadId}
              environmentId={ctx.threadRef.environmentId}
              mateName={ctx.speaker.name}
              question={asked.question}
              said={prose(asked.question)}
              task={ctx.automatedTask.source}
              taskId={ctx.automatedTask.taskId}
            />
          </div>
        </>
      )}
    </>
  );
}

/**
 * The Mate's own line where no run's line stands over its words (a crewmate's answer, words with
 * no record): its face and its name, as every voice leads its turn. Its name is read out by the
 * words' own heading, so the line is for the eye.
 */
function SpeakerLine() {
  const ctx = use(TimelineRowCtx);
  return (
    <div aria-hidden="true" className="flex min-w-0 items-center gap-2">
      {ctx.speaker.helper ? (
        <HelperFace />
      ) : (
        <MateFace shape={ctx.speaker.shape} size={20} state="idle" tint={ctx.speaker.tint} />
      )}
      <span className="min-w-0 truncate text-prose font-medium text-foreground">
        {ctx.speaker.name}
      </span>
    </div>
  );
}

const NO_OUTCOMES: ReadonlyArray<CrewTaskOutcome> = [];

/**
 * The answer's last line: Try it, the press that opens what was built beside the chat, then how
 * to try it in the answer's words.
 */
function TryItLine({ tried }: { readonly tried: AnswerTry }) {
  return (
    <div className={cn(ANSWER_CARD_EDGE, "flex items-start gap-3 pb-3.5")} data-answer-try="">
      <Button onClick={tried.open} size="sm" variant="secondary">
        {TRY_IT}
      </Button>
      <p className="min-w-0 pt-0.5 text-prose text-foreground [text-wrap-style:pretty]">
        {tried.words}
      </p>
    </div>
  );
}

const TRY_IT = "Try it";

/** Where a Stop cut the Mate's words: said after their last word. */
const STOPPED_HERE = "— stopped here";

function MateProse({
  message: recorded,
  showMeta,
  report = null,
  speaks = false,
  headed = false,
  underTask = false,
  olderChapter = false,
  askedSince,
  cutByStop = false,
  taskOutcomes = NO_OUTCOMES,
}: {
  readonly message: ChatMessage;
  readonly showMeta: boolean;
  /** What its run left, drawn under the words (`MessagesTimelineRow.report`). */
  readonly report?: OutcomeModel | null;
  /** No line of its run stands over the words: they lead with the Mate's own (`SpeakerLine`). */
  readonly speaks?: boolean;
  /** Its run's line is the card's head (`MessagesTimelineRow.cardWords`): this is the body. */
  readonly headed?: boolean;
  /** Its turn opens under its task's heading (`MessagesTimelineRow.underTask`). */
  readonly underTask?: boolean;
  /** Its chapter is an older one (`MessagesTimelineRow.olderChapter`): its work cards fold. */
  readonly olderChapter?: boolean;
  /** The person's request asked after it (`MessagesTimelineRow.askedSince`): its change cards minimise. */
  readonly askedSince?: string | undefined;
  /** A person's Stop cut its words short (`MessagesTimelineRow.cutByStop`). */
  readonly cutByStop?: boolean;
  /** What became of the crew task its turn worked (`MessagesTimelineRow.taskOutcomes`). */
  readonly taskOutcomes?: ReadonlyArray<CrewTaskOutcome>;
}) {
  const ctx = use(TimelineRowCtx);
  const message = useEngineLiveMessage(recorded);
  const messageText = message.text || (message.streaming ? "" : "(empty response)");
  // Landing from the run's slot, where its words were being read: its last line stands there.
  const wordsRef = useRef<HTMLDivElement>(null);
  const { onAnswerLands } = ctx;
  const { id } = message;
  useLayoutEffect(() => {
    // Once the list has placed what came with it, before it paints: over a message that waits, the
    // answer is drawn first in that message's place, then in its own. Landing from the first, it
    // threw the message that got its place back 705 px down, and it flew in again from under the page.
    queueMicrotask(() => {
      const words = wordsRef.current;
      const stood = words === null ? null : takeWordsStood(id);
      if (words === null || stood === null) return;
      // Read on these lines a moment ago: they are not balanced anew (`chat-markdown.css`).
      words.toggleAttribute("data-landed", true);
      flushSync(() => onAnswerLands?.(words, stood));
    });
  }, [id, onAnswerLands]);
  const copy = resolveAssistantMessageCopyState({
    text: message.text ?? null,
    showCopyButton: showMeta,
    streaming: Boolean(message.streaming),
  });
  // Its Try it line is a press that opens what was built: the address it names, else the service
  // its turn left running; a line that opens nothing stays in the words.
  const tried = message.streaming ? null : answerTryOf(messageText, report, ctx.threadRef);
  const words = (
    <MarkdownPictureSizesContext value={message.pictures}>
      <MateProseWords
        at={message.createdAt}
        streaming={Boolean(message.streaming)}
        text={tried === null ? messageText : tried.rest}
        turnId={message.turnId}
      />
    </MarkdownPictureSizesContext>
  );
  return (
    <div className="min-w-0">
      {/* What the Mate said is the conversation's one card on its side, as the person's words are
          the one bubble on theirs: its edges the column's (the composer's), its words on the text
          edge, who said it as its head (its run's line, or its own where no run's stands) and
          what the turn left as its foot. */}
      <div className={TEXT_EDGE_OUT}>
        <div
          className={headed ? ANSWER_CARD_BODY : ANSWER_CARD}
          // The card's body: its ground goes on from its run's card (`easeGroundFoot`).
          data-mate-answer={headed ? "body" : ""}
        >
          {speaks ? (
            <div className={cn(ANSWER_CARD_EDGE, "pt-3")}>
              <SpeakerLine />
            </div>
          ) : null}
          <div
            className={cn(ANSWER_CARD_EDGE, headed || speaks ? "pt-2 pb-3.5" : "py-3.5")}
            // The pages its turn drew come in under them as they stood (`DesignSheetsView`).
            data-answer-words=""
            // Cut short by a Stop, its words end where they were stopped (`run-card.css`).
            data-cut-by-stop={cutByStop ? "" : undefined}
            ref={wordsRef}
            style={
              cutByStop ? ({ "--cut-words": `"${STOPPED_HERE}"` } as CSSProperties) : undefined
            }
          >
            {/* Its answer to another Mate's message went to that Mate: its name line says to whom
                (`RunStatus.answerTo`), and its words read as any of its answers. */}
            {words}
          </div>
          {report === null ? null : (
            <AnswerReport
              outcome={report}
              underTask={underTask}
              wordsShowPictures={wordsShowPicture(messageText)}
            />
          )}
          {tried === null ? null : <TryItLine tried={tried} />}
          {/* What became of the crew task this turn worked: the card's last line, under a rule. */}
          {taskOutcomes.length === 0 ? null : (
            <>
              <Separator />
              <div
                className={cn(ANSWER_CARD_EDGE, "grid grid-cols-1 gap-1 py-3")}
                data-task-outcomes=""
              >
                {taskOutcomes.map((outcome) => (
                  <CrewSeamActivity
                    asEvent
                    key={outcome.id}
                    seam={outcome.seam}
                    untitled={outcome.untitled}
                    words={outcome.words}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      </div>
      {showMeta ? (
        <div
          className="-ms-1.5 mt-1 flex h-6 items-center gap-1 text-muted-foreground text-caption tabular-nums opacity-0 transition-opacity duration-200 pointer-coarse:opacity-100 focus-within:opacity-100 group-hover/assistant:opacity-100"
          data-mate-prose-actions
        >
          {copy.visible ? <MessageCopyButton text={copy.text ?? ""} /> : null}
          <Tooltip>
            <TooltipTrigger render={<Text render={<p />} variant="meta" />}>
              {formatDayAwareTimestamp(message.updatedAt, ctx.timestampFormat)}
            </TooltipTrigger>
            <TooltipPopup>
              {formatChatTimestampTooltip(message.updatedAt, ctx.timestampFormat)}
            </TooltipPopup>
          </Tooltip>
        </div>
      ) : null}
      {/* The work its turn left: each change's card under the answer, a turn's room below it. */}
      {report === null ? null : (
        <AnswerWork
          className={showMeta ? "mt-6" : "mt-12"}
          askedSince={askedSince}
          folded={olderChapter}
          outcome={report}
          underTask={underTask}
        />
      )}
    </div>
  );
}
