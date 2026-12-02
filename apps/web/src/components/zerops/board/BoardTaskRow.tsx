/**
 * A task put on the Board from this conversation, as its put card holds it once it is there: its
 * title, who has it (a pool Mate's face, or a person's face and their Mate), the change it made and,
 * while a pool Mate asks the person who put it, the question with a field to answer it. Where the
 * task stands is the Board's and its head's in a conversation. Its title opens the task beside the
 * conversation. Props only: the card reads its sources.
 */
import { ArrowUpIcon, ArrowUpRightIcon } from "lucide-react";
import { useState, type ReactNode, type Ref } from "react";

import type { BoardFace } from "~/zerops/useBoardTasks";

import type { BoardRow } from "../projectAutomation/taskBoard.logic";
import { Button, InlineButton } from "../../ui/button";
import { Card } from "../../ui/card";
import { ComposerFrame } from "../../ui/composer-frame";
import { Text } from "../../ui/text";
import { Textarea } from "../../ui/textarea";

/** Where its putter's answer stands: sent, on its way, or refused in HQ's words. */
export type BoardAnswerState =
  | { readonly kind: "idle" }
  | { readonly kind: "sending" }
  | { readonly kind: "sent" }
  | { readonly kind: "refused"; readonly words: string };

export function BoardTaskRowView({
  row,
  here = false,
  named = false,
  face,
  question,
  answer,
  onOpenChange,
  onOpen,
}: {
  readonly row: BoardRow;
  /**
   * It was taken into this conversation's own Mate: its head here (the card holding the row, or
   * its chapter) says who has it, its change and where it stands, so the row says its title alone.
   */
  readonly here?: boolean;
  /** Its card's title names it (a Board card's one task): the row says only who has it and its change. */
  readonly named?: boolean;
  /** The face of the Mate that has it, where the reader's list holds it. */
  readonly face: BoardFace | undefined;
  /** What its pool Mate asks, while it waits on an answer; `null`: it asks nothing. */
  readonly question: string | null;
  /** The answer field, offered to its putter while a pool Mate holds it (`answerTaskPermission`). */
  readonly answer?:
    | { readonly state: BoardAnswerState; readonly onSend: (text: string) => void }
    | undefined;
  readonly onOpenChange?: ((href: string) => void) | undefined;
  /** Opens the task beside the conversation; its title is that press where the row names it. */
  readonly onOpen?: (() => void) | undefined;
}) {
  const holder = row.holder;
  // Who has it, in words: the line is read after its title, on the card's words edge, so no face
  // or avatar stands before the title to push it off the edge the other rows' titles keep.
  const who =
    holder === null || here
      ? null
      : holder.kind === "pool"
        ? (face?.name ?? holder.name)
        : holder.mate === null
          ? `Taken by ${holder.name}`
          : holder.name === "you"
            ? `In your ${holder.mate}`
            : `In ${holder.name}’s ${holder.mate}`;
  const standing = who !== null || (!here && row.change !== null);
  if (named && !standing && question === null) return null;
  return (
    <div className="grid min-w-0 gap-2" data-board-task={row.id} data-board-task-lane={row.lane}>
      {named && !standing ? null : (
        <p className="m-0 min-w-0 truncate text-prose">
          {/* A record of what went to the Board, not a heading: the chapter's title is the bold one. */}
          {named ? null : onOpen === undefined ? (
            <span className="text-foreground">{row.title}</span>
          ) : (
            // A name that opens what it names, cut at the line's end as the words were.
            <InlineButton
              aria-label={`Open task ${row.title}`}
              className="max-w-full min-w-0 align-bottom"
              onClick={onOpen}
              tone="plain"
            >
              <span className="truncate">{row.title}</span>
            </InlineButton>
          )}
          {!standing ? null : (
            <Text render={<span />} variant="voice">
              {who === null ? null : `${named ? "" : " · "}${who}`}
              {row.change === null || here ? null : (
                <>
                  {named && who === null ? "" : " · "}
                  {row.change.external ? (
                    <InlineButton
                      render={<a href={row.change.href} rel="noreferrer" target="_blank" />}
                    >
                      {row.change.label}
                      <ArrowUpRightIcon aria-hidden="true" className="ms-0.5" />
                    </InlineButton>
                  ) : onOpenChange === undefined ? (
                    row.change.label
                  ) : (
                    <InlineButton
                      onClick={() => {
                        if (row.change !== null) onOpenChange(row.change.href);
                      }}
                    >
                      {row.change.label}
                    </InlineButton>
                  )}
                </>
              )}
            </Text>
          )}
        </p>
      )}
      {question === null ? null : (
        <BoardTaskQuestion answer={answer} asker={who ?? "Its Mate"} question={question} />
      )}
    </div>
  );
}

/**
 * What a pool Mate asks its task's putter, and, for them, the field that answers it: on a chat's
 * put card for a task put from that chat, in the Board's task panel for one put on the Board itself.
 */
export function BoardTaskQuestion({
  asker,
  asks,
  question,
  answer,
  fieldRef,
  wash = false,
  children,
}: {
  /** Who asks: "Sol". */
  readonly asker: string;
  /** Whom it asks where that is not the reader: "Rhea". */
  readonly asks?: string | undefined;
  readonly question: string;
  readonly answer: Parameters<typeof BoardTaskRowView>[0]["answer"];
  /** The answer field, for a press that brings the person to it. */
  readonly fieldRef?: Ref<HTMLTextAreaElement> | undefined;
  /** In the attention's wash: the one thing a task's panel waits on the reader for. */
  readonly wash?: boolean;
  /** Where it is answered instead, for a reader who answers it elsewhere (its conversation). */
  readonly children?: ReactNode;
}) {
  return (
    <Card size="sm" tone={wash ? "attention" : undefined} variant={wash ? "wash" : "inset"}>
      <Text render={<p />} variant="description">
        <span className="font-medium text-foreground">
          {asker} asks{asks === undefined ? "" : ` ${asks}`}:
        </span>{" "}
        {question}
      </Text>
      {children}
      {answer === undefined ? null : (
        <TaskMessageBox
          fieldRef={fieldRef}
          label="Your answer"
          onSend={answer.onSend}
          placeholder={`Answer ${asker}…`}
          sendLabel="Send the answer"
          sent="Sent. It goes on from your answer."
          state={answer.state}
        />
      )}
    </Card>
  );
}

/**
 * The message box a task's words to its Mate are written in, as a conversation's are: they reach
 * the Mate as a message, so they are written like one. Text only: HQ carries them as words. Enter
 * sends, Shift+Enter starts a new line; then where they stand: sent, or refused in HQ's words.
 */
export function TaskMessageBox({
  label,
  placeholder,
  sendLabel,
  sent,
  state,
  onSend,
  fieldRef,
  autoFocus = false,
  onEscape,
}: {
  readonly label: string;
  readonly placeholder: string;
  readonly sendLabel: string;
  /** What a sent message says under the box. */
  readonly sent: string;
  readonly state: BoardAnswerState;
  readonly onSend: (text: string) => void;
  readonly fieldRef?: Ref<HTMLTextAreaElement> | undefined;
  readonly autoFocus?: boolean;
  /** Esc in the box, where it closes. */
  readonly onEscape?: (() => void) | undefined;
}) {
  const [text, setText] = useState("");
  const sending = state.kind === "sending";
  const ready = !sending && text.trim() !== "";
  const send = () => {
    if (!ready) return;
    onSend(text.trim());
    setText("");
  };
  return (
    <div className="grid min-w-0 gap-1.5">
      <ComposerFrame size="card">
        <Textarea
          aria-label={label}
          autoFocus={autoFocus}
          className="flex-1"
          disabled={sending}
          ref={fieldRef}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape" && onEscape !== undefined) {
              // Esc closes the box and nothing else the page would close on it.
              event.preventDefault();
              event.stopPropagation();
              onEscape();
              return;
            }
            // As in a conversation: Enter sends, Shift+Enter starts a new line.
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              send();
            }
          }}
          placeholder={placeholder}
          rows={1}
          size="line"
          value={text}
        />
        <Button
          aria-label={sendLabel}
          disabled={!ready}
          onClick={send}
          shape="round"
          size="icon-sm"
          variant="send"
        >
          <ArrowUpIcon aria-hidden="true" strokeWidth={2.2} />
        </Button>
      </ComposerFrame>
      {state.kind === "sent" ? (
        <Text render={<p />} variant="note">
          {sent}
        </Text>
      ) : state.kind === "refused" ? (
        <Text render={<p />} role="alert" variant="error">
          {state.words}
        </Text>
      ) : null}
    </div>
  );
}
