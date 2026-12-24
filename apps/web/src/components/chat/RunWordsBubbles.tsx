import { use } from "react";

import { useKnownMate } from "../../zerops/useZeropsMates";
import { useMateRow } from "~/zerops/useMateRow";
import { Bubble, META } from "./RunBubble";
import { TypingDots } from "./RunTypingDots";
import { DisclosureButton, OpensMark, OpensWhole, useDisclosure } from "./RunDisclosure";
import type { ChatMessage } from "../../types";
import ChatMarkdown, {
  MarkdownFilmsContext,
  MarkdownPictureSizesContext,
  MESSAGE_HEADING_LEVEL,
} from "../ChatMarkdown";
import { ChangeChipMomentContext } from "../zerops/ZeropsChangeLinkChip";
import { MateAnswerFrame } from "../zerops/MateMessageRow";
import { shouldPreserveAssistantLineBreaks } from "./timelineRows/words.logic";
import { thoughtParagraphs } from "./timelineRows/record.logic";
import { noteText, thinkingLine } from "./runCard.logic";
import { useEngineLiveMessage, useEngineLiveMessages } from "./useEngineLiveMessage";
import { TimelineRowCtx } from "./timelineContext";
import { InSlotContext } from "./runCardContext";
import { WordsItemContext } from "./chapterTask";

// ---------------------------------------------------------------------------
// The Mate's words and thoughts
// ---------------------------------------------------------------------------

/**
 * A note of the Mate's, in full: its words as markdown, at the moment it said them, at the
 * conversation's size in ink, as its answer under the card reads (the log's renderer would set
 * them a size smaller).
 */
function NoteWords({ message }: { readonly message: ChatMessage }) {
  const ctx = use(TimelineRowCtx);
  return (
    <ChangeChipMomentContext value={message.createdAt}>
      <MarkdownFilmsContext value={message.films}>
        <MarkdownPictureSizesContext value={message.pictures}>
          <ChatMarkdown
            className="text-prose text-foreground"
            linkChangeNumbers
            cwd={ctx.markdownCwd}
            headingLevelOffset={MESSAGE_HEADING_LEVEL}
            isStreaming={Boolean(message.streaming)}
            lineBreaks={shouldPreserveAssistantLineBreaks(message.text)}
            onOpenImage={ctx.onImageExpand}
            onRunShellCommand={ctx.onRunShellCommand}
            skills={ctx.skills}
            text={noteText(message.text, Boolean(message.streaming))}
            threadRef={ctx.threadRef ?? undefined}
          />
        </MarkdownPictureSizesContext>
      </MarkdownFilmsContext>
    </ChangeChipMomentContext>
  );
}

/**
 * A stretch of thinking, a paragraph at a time, each keyed where it stands, so
 * the ones written keep their place as the newest grows — the same shape
 * still coming and settled, so it never changes height as it ends.
 */
function ThoughtParagraphs({ messages }: { readonly messages: ReadonlyArray<ChatMessage> }) {
  const ctx = use(TimelineRowCtx);
  const inSlot = use(InSlotContext);
  const paragraphs = messages.flatMap((message) => {
    const said = thoughtParagraphs(message.text);
    return said.map((text, index) => ({
      key: `${message.id}:${index}`,
      text,
      streaming: Boolean(message.streaming) && index === said.length - 1,
    }));
  });
  return (
    <div className="grid gap-2.5">
      {paragraphs.map((paragraph) => (
        <ChatMarkdown
          key={paragraph.key}
          className={inSlot ? THOUGHT_NOW_TEXT : THOUGHT_TEXT}
          cwd={ctx.markdownCwd}
          headingLevelOffset={MESSAGE_HEADING_LEVEL}
          isStreaming={paragraph.streaming}
          skills={ctx.skills}
          text={paragraph.text}
          threadRef={ctx.threadRef ?? undefined}
        />
      ))}
    </div>
  );
}

/**
 * Its words to the person on the way: the chat's bubble in its fullest fill,
 * in its item's box — the newest words in view while they stream, its head
 * in the log and the whole of them a press away.
 */
export function NoteBubble({ message: recorded }: { readonly message: ChatMessage }) {
  const message = useEngineLiveMessage(recorded);
  const inSlot = use(InSlotContext);
  const words = (
    <OpensWhole follows={Boolean(message.streaming)} stood={message.id} what="message" words>
      {/* A crew's card in a note is the card it stays when the note's words are the answer. */}
      <WordsItemContext value={message.id}>
        <NoteWords message={message} />
      </WordsItemContext>
    </OpensWhole>
  );
  // Its answer to another Mate's message went to that Mate: framed as said to it, not the person.
  const bubble =
    message.mateAnswerTo === undefined ? (
      <Bubble kind="note" tone="speech">
        {words}
      </Bubble>
    ) : (
      <MateAnswerFrame to={message.mateAnswerTo}>{words}</MateAnswerFrame>
    );
  if (!inSlot) return bubble;
  // Words still being written say so beside their last line, outside the bubble: the dots follow
  // the words as they do after "Writing", on no text and no edge. Their seat is held while the
  // words stand in the working row, written or not, so the bubble is as wide when they end.
  return (
    <>
      {bubble}
      <span
        aria-hidden="true"
        // A seat the row holds, so the bubble is as wide and as tall when the words end, and as
        // wide as the log draws it: 16 px, what the log keeps for its scrollbar (`RunScroll`).
        // At 27 px a reply took new lines as it landed. The dots' middle is on the last line's
        // x-height.
        className="ms-1 mb-2.25 flex h-[21px] w-3 flex-none items-center self-end *:flex-none *:origin-left *:scale-70"
        data-note-writing={message.streaming ? "" : undefined}
      >
        {message.streaming ? <TypingDots /> : null}
      </span>
    </>
  );
}

/** A thought's words in the log: the card's quiet size, 13 px on 20 px lines, in the muted ink. */
const THOUGHT_TEXT = "chat-markdown-aside text-muted-foreground text-line leading-5";
/** A thought as it is thought, in the working row: the prose size on 22 px lines, in ink. */
const THOUGHT_NOW_TEXT = "chat-markdown-aside text-foreground text-body leading-5.5";

/**
 * An agent's thinking, in its box beside its asterisk, with no name over it: "Working notes" over
 * every note read as a second voice (the audit). On an automated Mate — GLM on OpenCode thinks out loud at
 * length, and people read a task's work for what it did — it stands as one quiet line,
 * "Thinking · 12 s", its words behind it.
 */
export function ThoughtBubble({
  messages: recorded,
}: {
  readonly messages: ReadonlyArray<ChatMessage>;
}) {
  const messages = useEngineLiveMessages(recorded);
  const ctx = use(TimelineRowCtx);
  const knownMate = useKnownMate(ctx.activeThreadEnvironmentId);
  const quiet = useMateRow(knownMate?.projectId).automated;
  const disclosure = useDisclosure();
  const text = messages.map((message) => message.text).join("\n\n");
  if (text.trim().length === 0) return null;
  const words = (
    <OpensWhole
      follows={messages.some((message) => message.streaming)}
      lines="thought"
      what="thought"
    >
      <ThoughtParagraphs messages={messages} />
    </OpensWhole>
  );
  if (!quiet)
    return (
      <Bubble kind="thought" size={META} tone="thought">
        {words}
      </Bubble>
    );
  const line = thinkingLine(messages);
  return (
    <Bubble kind="thought" size={META} tone="thought">
      <DisclosureButton
        label={`${line}. ${disclosure.open ? "Hide" : "Show"} the thought`}
        onToggle={disclosure.toggle}
        open={disclosure.open}
      >
        <span className="flex items-center gap-1.5 text-muted-foreground">
          {line}
          <OpensMark />
        </span>
      </DisclosureButton>
      {disclosure.open ? words : null}
    </Bubble>
  );
}
