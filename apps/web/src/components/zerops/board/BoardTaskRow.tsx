import type { TaskAnswer } from "~/zerops/waiting.logic";
import { useTaskAnswer } from "~/zerops/useTaskSourceSettings";
import { boardAnswerState, pastLimitWords } from "./boardAsk.logic";
/**
 * A task put on the Board from this conversation, as a plan's card holds it once it is there: its
 * title, which opens the task beside the conversation, its life drawn under it (`TaskLine`) and,
 * while its Mate asks the person who put it, the question with a field to answer it
 * (`BoardTaskQuestion`); and the box a task's words to its Mate are written in (`AnswerField`).
 */
import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import type { CrewOnTask } from "@t3tools/client-runtime/zerops/crew/crews";
import { ArrowUpIcon } from "lucide-react";
import { useEffect, type ReactNode, type Ref } from "react";

import { useAccountOrgId } from "~/zerops/accountData";
import type { BoardFace } from "~/zerops/useBoardTasks";

import type { BoardRow } from "../projectAutomation/taskBoard.logic";
import { Button, InlineButton } from "../../ui/button";
import { Card } from "../../ui/card";
import { ComposerFrame } from "../../ui/composer-frame";
import { Text } from "../../ui/text";
import { Textarea } from "../../ui/textarea";
import { TaskRowState, useTaskLife } from "./TaskLine";
import { planTaskLife } from "./taskLife.logic";

/** Where its putter's answer stands: sent, on its way, or refused in HQ's words. */
export type BoardAnswerState =
  | { readonly kind: "idle" }
  | { readonly kind: "sending" }
  | { readonly kind: "sent" }
  | { readonly kind: "refused"; readonly words: string };

export function BoardTaskRowView({
  row,
  face,
  question,
  answer,
  onOpen,
  after = null,
  crewOn,
}: {
  readonly row: BoardRow;
  /** The face of the Mate that has it, where the reader's list holds it. */
  readonly face: BoardFace | undefined;
  /** What its Mate asks, while it waits on an answer; `null`: it asks nothing. */
  readonly question: string | null;
  /** The answer field, offered to its putter while a pool Mate holds it (`answerTaskPermission`). */
  readonly answer?: TaskAnswer | undefined;
  /** Opens the task beside the conversation; its title is that press. */
  readonly onOpen?: (() => void) | undefined;
  /** What it waits for in its plan's own numbers ("After task 1"), said as its wait (`planTaskLife`). */
  readonly after?: string | null;
  /** The crew of its Mate that holds it, where the reader reads that Mate's crews. */
  readonly crewOn?: CrewOnTask | null | undefined;
}) {
  const told = useTaskLife(row, face, null, undefined, crewOn);
  const { holder } = told;
  const life = planTaskLife(told.life, after, row);
  return (
    <div className="grid min-w-0 gap-2" data-board-task={row.id} data-board-task-lane={row.lane}>
      <div className="grid min-w-0 gap-0.5">
        {/* The title's press keeps its finger's room inside the line's clip. */}
        <p className="m-0 min-w-0 truncate text-prose pointer-coarse:-my-2 pointer-coarse:py-2">
          {onOpen === undefined ? (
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
        </p>
        <span className="flex min-h-5 min-w-0 items-center">
          <TaskRowState
            life={life}
            number={row.change?.work === undefined ? undefined : row.change.said}
          />
        </span>
      </div>
      {question === null ? null : (
        <BoardTaskQuestion answer={answer} asker={holder ?? "Its Mate"} question={question} />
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
  readonly answer: TaskAnswer | undefined;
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
      {answer === undefined ? null : <TaskAnswer asker={asker} wait={answer} fieldRef={fieldRef} />}
    </Card>
  );
}

function TaskAnswer({
  asker,
  wait,
  fieldRef,
}: {
  readonly asker: string;
  readonly wait: TaskAnswer;
  readonly fieldRef?: Ref<HTMLTextAreaElement> | undefined;
}) {
  const { action, max, send } = useTaskAnswer(wait);
  if (send === null) return null;
  return (
    <AnswerField
      key={wait.at}
      wait={wait}
      fieldRef={fieldRef}
      label="Your answer"
      max={max}
      onSend={send}
      placeholder={`Answer ${asker}…`}
      sendLabel="Send the answer"
      sent="Sent. It goes on from your answer."
      state={boardAnswerState(action, wait.at)}
    />
  );
}

const answerDraft = Atom.family((_question: string) => Atom.make("").pipe(Atom.keepAlive));

/**
 * The message box a task's words to its Mate are written in, as a conversation's are: they reach
 * the Mate as a message, so they are written like one. Text only: HQ carries them as words. Enter
 * sends, Shift+Enter starts a new line; then where they stand: sent, or refused in HQ's words.
 */
export function AnswerField({
  wait,
  label,
  placeholder,
  sendLabel,
  sent,
  state,
  max,
  onSend,
  fieldRef,
  autoFocus = false,
  onEscape,
}: {
  readonly wait: TaskAnswer;
  readonly label: string;
  readonly placeholder: string;
  readonly sendLabel: string;
  /** What a sent message says under the box. */
  readonly sent: string;
  readonly state: BoardAnswerState;
  /** The most characters HQ takes. */
  readonly max: number;
  readonly onSend: (text: string) => void;
  readonly fieldRef?: Ref<HTMLTextAreaElement> | undefined;
  readonly autoFocus?: boolean;
  /** Esc in the box, where it closes. */
  readonly onEscape?: (() => void) | undefined;
}) {
  const orgId = useAccountOrgId();
  const draft = answerDraft(JSON.stringify([orgId, wait.appId, wait.taskId, wait.at]));
  const text = useAtomValue(draft);
  const setText = useAtomSet(draft);
  // One question takes one answer: once HQ has it, the box is empty and closed.
  const taken = state.kind === "sent";
  useEffect(() => {
    if (taken) setText("");
  }, [taken, setText]);
  const closed = taken || state.kind === "sending";
  const over = taken ? null : pastLimitWords(text.trim().length, max, "an answer");
  const ready = !closed && text.trim() !== "" && over === null;
  const send = () => {
    if (!ready) return;
    onSend(text.trim());
  };
  return (
    <div className="grid min-w-0 gap-1.5">
      <ComposerFrame size="card">
        <Textarea
          aria-label={label}
          autoFocus={autoFocus}
          className="flex-1"
          disabled={closed}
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
          value={taken ? "" : text}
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
      {over !== null ? (
        <Text render={<p />} role="alert" variant="error">
          {over}
        </Text>
      ) : taken ? (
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
