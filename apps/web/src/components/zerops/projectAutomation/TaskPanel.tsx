/**
 * A task opened on the Board's page: its head (who has it, wearing its state, and its lane's word
 * in that lane's tone, `laneState`), its title whole, what it waits on the reader for — its Mate's question, answered here
 * where the Board answers it, or a need that broke — or, done, what its Mate said it did; then where it came from, who has it, its
 * crew where a person's Mate works it with one (its Mate's Crew tab for a reader that Mate opens
 * for), what it needs and what waits on it, its change, its brief in full and its history, and at its foot every
 * press the reader may make, their next act in the primary ink. It reads the Board's row and nothing
 * more: nothing here is fetched or kept. The Board's page draws it beside its list; a conversation,
 * in its side panel (`TaskBeside`).
 *
 * Its words — the title and the brief — are edited in place by whoever may (`taskEditable`) while no
 * Mate works on it: _Edit_ beside the title turns the title into a field and the brief into the
 * field it is written in, each where it stood, Save and Cancel under the brief (⌘Enter saves, Esc
 * cancels), a refusal in HQ's words over them. Once a Mate has it, its putter tells that Mate
 * instead: _Tell ‹Mate›…_ opens the message box under the title.
 */
import type { TaskTone } from "~/zerops/taskStatus";
import { BOARD_BRIEF_MAX, BOARD_TITLE_MAX, type HqEditTaskRequest } from "@t3tools/shared/hqIntake";
import { ArrowUpRightIcon, PenLineIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from "react";

import { takeAnswerOnArrival } from "~/zerops/useBoardTasks";
import { cn } from "~/lib/utils";

import { Button, InlineButton } from "../../ui/button";
import { Card } from "../../ui/card";
import { Fact, Facts } from "../../ui/facts";
import { Failure } from "../../ui/failure";
import { Input } from "../../ui/input";
import { Row } from "../../ui/row";
import { ScrollArea } from "../../ui/scroll-area";
import { Separator } from "../../ui/separator";
import { Spinner } from "../../ui/spinner";
import { Text } from "../../ui/text";
import { Textarea } from "../../ui/textarea";
import { BoardTaskQuestion, TaskMessageBox } from "../board/BoardTaskRow";
import type { BoardVerbs, BoardView } from "./boardView";
import { crewPress, faceOfRow, holderName, OpenPress, TaskLead, VerbPress } from "./BoardList";
import type { RowPress } from "./projectAutomation.logic";
import {
  brokenWords,
  isEndedLane,
  refLead,
  rowLead,
  laneState,
  taskVerbs,
  type BoardNeed,
  type BoardRow,
  type BoardTaskRef,
  TAKEN_TASK_PRESSES,
  LANES,
  type WordsPress,
} from "./taskBoard.logic";
import { TaskBrief } from "../TaskBrief";

const RESTS: RowPress = { kind: "idle" };
const READING: WordsPress = { kind: "reading" };

/** The ink a state's word stands in, by what it means. */
const TONE_INK: Readonly<Record<TaskTone, string>> = {
  working: "text-status-ok-text",
  needs: "text-status-attention-text",
  review: "text-status-busy-text",
  finished: "text-status-ok-text",
  failed: "text-status-failed-text",
  quiet: "text-muted-foreground",
};

/** Every row of the Board, by its task. */
export function boardRows(board: BoardView): ReadonlyMap<string, BoardRow> {
  if (board.read.state !== "known") return new Map();
  const { lanes } = board.read.board;
  return new Map(LANES.flatMap((lane) => lanes[lane.id].map((row) => [row.id, row] as const)));
}

export function TaskPanel({
  row,
  board,
  rows,
  onClose,
  headEnd,
  headingRef,
}: {
  readonly row: BoardRow;
  readonly board: BoardView;
  /** Every row of the Board by its task, for the tasks it needs and those waiting on it. */
  readonly rows: ReadonlyMap<string, BoardRow>;
  /** Its head's Close; absent where its holder closes it (a side panel's tab). */
  readonly onClose?: (() => void) | undefined;
  /** At its head's end, before Close: beside a conversation, the way to the Board. */
  readonly headEnd?: ReactNode;
  /** Its title, which takes the focus as a sheet opens it, so no press lights a ring unasked. */
  readonly headingRef?: Ref<HTMLHeadingElement> | undefined;
}) {
  const { verbs } = board;
  const face = faceOfRow(row, board);
  const words = verbs?.wordsOf(row.id) ?? READING;
  // Its words' own fields say where their save stands; the foot says nothing of it meanwhile.
  const press = words.kind === "editing" ? RESTS : (verbs?.pressOf(row.id) ?? RESTS);
  const offer = verbs?.offerOf(row.id);
  const can = taskVerbs({ row, offer, press, stranded: verbs?.strandedOf(row.id) === true });
  const state = laneState(row.lane, row.status, row.briefQueued, row.linkedStanding);
  const asker = holderName(row, face) ?? "Its Mate";
  const answersHere =
    verbs !== undefined && row.answeredHere && row.question !== null && offer?.answer === true;
  const route = row.route;
  const openCrew = crewPress(row, board);
  const asking = row.question !== null && row.lane === "waiting";
  const editing = words.kind === "editing" && verbs !== undefined && offer?.words === "edit";
  // Its putter tells its Mate where no question already holds a box for them.
  const tells = offer?.words === "tell" && !asking;
  const draft = useWordsDraft(row, editing);
  const save = () => {
    if (!editing || words.saving || !draft.ready) return;
    const request = draft.request();
    // Nothing changed: the words close as they were.
    if (request === null) verbs.onWordsClose();
    else verbs.onSaveWords(row.id, request);
  };
  // The way to its conversation stands beside who has it: the foot holds what acts on the task.
  const conversation =
    can.conversation && route !== null ? (
      <InlineButton
        onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
          event.preventDefault();
          board.onOpen(route);
        }}
        render={<a href={route} />}
      >
        Open conversation
      </InlineButton>
    ) : null;
  return (
    <div
      aria-label={row.title}
      className="flex h-full min-h-0 min-w-0 flex-col"
      data-zerops-surface="board-task-panel"
      role="region"
    >
      <div className="flex min-h-13 shrink-0 items-center gap-2.5 ps-5 pe-3">
        <span className="grid size-5 place-items-center">
          <TaskLead face={face} lead={rowLead(row)} size={20} />
        </span>
        <span className={cn("min-w-0 flex-1 truncate text-body font-medium", TONE_INK[state.tone])}>
          {state.words}
        </span>
        {headEnd}
        {onClose === undefined ? null : (
          <Button aria-label="Close" onClick={onClose} size="icon-sm" variant="ghost">
            <XIcon aria-hidden="true" />
          </Button>
        )}
      </div>
      <ScrollArea className="min-h-0 flex-1" scrollFade>
        <div className="grid min-w-0 gap-6 px-5 pt-1 pb-6">
          {editing ? (
            <Input
              aria-label="Title"
              autoFocus
              disabled={words.saving}
              onChange={(event) => draft.setTitle(event.target.value)}
              onKeyDown={(event) => {
                draft.keys(event, () => verbs.onWordsClose(), save);
              }}
              size="lg"
              value={draft.title}
            />
          ) : (
            <div className="flex min-w-0 items-start gap-3">
              <h2
                className="m-0 min-w-0 flex-1 text-title leading-7 font-semibold text-balance text-foreground outline-none"
                ref={headingRef}
                tabIndex={-1}
              >
                {row.title}
              </h2>
              {verbs !== undefined && offer?.words === "edit" ? (
                <Button
                  aria-label="Edit its title and brief"
                  className="mt-0.5 shrink-0"
                  onClick={() => {
                    verbs.onWords(row.id, "editing");
                  }}
                  size="xs"
                  variant="ghost-muted"
                >
                  <PenLineIcon aria-hidden="true" />
                  Edit
                </Button>
              ) : verbs !== undefined && tells && words.kind !== "telling" ? (
                <Button
                  className="mt-0.5 shrink-0"
                  onClick={() => {
                    verbs.onWords(row.id, "telling");
                  }}
                  size="xs"
                  variant="ghost-muted"
                >
                  {`Tell ${asker}…`}
                </Button>
              ) : null}
            </div>
          )}
          {verbs !== undefined && tells && words.kind === "telling" ? (
            <TaskMessageBox
              autoFocus
              label={`Tell ${asker}`}
              onEscape={verbs.onWordsClose}
              onSend={(text) => {
                verbs.onAnswer(row.id, text);
              }}
              placeholder={`Tell ${asker}…`}
              sendLabel={`Send it to ${asker}`}
              sent={`Sent. ${asker} reads it next.`}
              state={verbs.answerOf(row.id)}
            />
          ) : null}
          {asking ? (
            <Question
              asker={asker}
              board={board}
              row={row}
              verbs={answersHere ? verbs : undefined}
            />
          ) : row.status === "failed" && row.why !== null ? (
            // Why it failed, in its Mate's words; the head already says it failed.
            <Card size="sm" tone="failed" variant="wash">
              <Text className="text-foreground" render={<p />} role="alert" variant="description">
                {row.why}
              </Text>
            </Card>
          ) : row.status === "stopped" && row.why !== null ? (
            <Text render={<p />} variant="description">
              {row.why}
            </Text>
          ) : row.result !== null ? (
            // What its Mate said it did, for everyone: what a reader opens a finished task for.
            <Part title="Result">
              <TaskBrief surface={false} text={row.result} />
            </Part>
          ) : row.broken.length > 0 ? (
            <Card size="sm" tone="attention" variant="wash">
              <Text render={<p />} variant="description">
                <span className="text-foreground">{`${brokenWords(row.broken)}.`}</span> Drop the
                need and it goes on without it, or stop this task.
              </Text>
            </Card>
          ) : null}
          <Facts>
            <Origin board={board} row={row} />
            {row.holder === null ? null : (
              <Fact label={isEndedLane(row.lane) ? "Had it" : "Has it"}>
                <span className="inline-flex max-w-full items-center gap-2 align-top">
                  <span className="grid size-5 shrink-0 place-items-center">
                    <TaskLead
                      face={face}
                      // Its Mate at rest: the head's face already wears the task's state.
                      lead={{ kind: "mate", projectId: row.holder.projectId, state: "idle" }}
                      size={20}
                    />
                  </span>
                  <span className="min-w-0 tabular-nums">
                    {[
                      holderWords(row, face),
                      row.time,
                      row.worked === null ? null : `worked ${row.worked}`,
                      row.cost,
                    ]
                      .filter((said) => said !== null && said !== "")
                      .join(" · ")}
                  </span>
                  {conversation}
                </span>
              </Fact>
            )}
            {row.holder !== null || conversation === null ? null : (
              <Fact label="Conversation">{conversation}</Fact>
            )}
            {row.crew === null ? null : (
              <Fact label="Progress">
                {openCrew === undefined ? (
                  row.crew.words
                ) : (
                  <InlineButton onClick={openCrew} tone="plain">
                    {row.crew.words}
                  </InlineButton>
                )}
              </Fact>
            )}
            {row.needs.length === 0 ? null : (
              <Fact label="Needs">
                <Refs board={board} refs={row.needs} rows={rows} />
              </Fact>
            )}
            {row.waiters.length === 0 ? null : (
              <Fact label="Waiting on it">
                <Refs board={board} refs={row.waiters} rows={rows} />
              </Fact>
            )}
            {row.change === null ? null : (
              <Fact label="Change">
                <ChangeLink board={board} change={row.change} />
              </Fact>
            )}
          </Facts>
          {editing ? (
            <Part title="Brief">
              <Textarea
                aria-label="Brief"
                disabled={words.saving}
                onChange={(event) => draft.setBrief(event.target.value)}
                onKeyDown={(event) => {
                  draft.keys(event, () => verbs.onWordsClose(), save);
                }}
                value={draft.brief}
              />
              {draft.over === null ? null : (
                <Text render={<p />} variant="error">
                  {draft.over}
                </Text>
              )}
              {words.refused === null ? null : (
                <Failure cause={words.refused} role="alert" size="line" />
              )}
              <div className="flex items-center justify-end gap-2">
                <Text className="me-auto" render={<p />} variant="remark">
                  ⌘Enter saves · Esc cancels
                </Text>
                <Button
                  disabled={words.saving}
                  onClick={verbs.onWordsClose}
                  size="sm"
                  variant="ghost"
                >
                  Cancel
                </Button>
                <Button
                  disabled={words.saving || !draft.ready}
                  onClick={save}
                  size="sm"
                  variant="primary"
                >
                  {words.saving ? <Spinner size="xs" /> : null}
                  Save
                </Button>
              </div>
            </Part>
          ) : row.brief === null ? null : (
            <Part title="Brief">
              {/* Markdown, as it was written for whoever takes it, as a change's description is. */}
              <TaskBrief surface={false} text={row.brief} />
            </Part>
          )}
          {row.history.length === 0 ? null : (
            <Part title="History">
              <ol className="m-0 grid list-none gap-1.5 p-0">
                {row.history.map((event, index) => (
                  <li
                    className="flex min-w-0 items-baseline justify-between gap-4 text-line leading-5"
                    key={`${event.kind}:${index}`}
                  >
                    <span className="min-w-0 truncate text-foreground">{event.words}</span>
                    <Text className="shrink-0" render={<span />} variant="meta">
                      {event.at}
                    </Text>
                  </li>
                ))}
              </ol>
            </Part>
          )}
        </div>
      </ScrollArea>
      <Actions board={board} can={can} press={press} row={row} verbs={verbs} />
    </div>
  );
}

/**
 * The words being edited, from the task's as they stood when its fields opened; none kept once they
 * close. `request` is what changed, trimmed (`null`: nothing); `over` says a field past what HQ keeps.
 */
function useWordsDraft(row: BoardRow, open: boolean) {
  const [draft, setDraft] = useState<{ readonly title: string; readonly brief: string } | null>(
    null,
  );
  if (open && draft === null) setDraft({ title: row.title, brief: row.brief ?? "" });
  if (!open && draft !== null) setDraft(null);
  const title = (draft?.title ?? row.title).trim();
  const brief = (draft?.brief ?? row.brief ?? "").trim();
  const past = (length: number, max: number, what: string) =>
    `${(length - max).toLocaleString("en")} characters past the ${max.toLocaleString("en")} a ${what} holds.`;
  const over =
    title.length > BOARD_TITLE_MAX
      ? past(title.length, BOARD_TITLE_MAX, "title")
      : brief.length > BOARD_BRIEF_MAX
        ? past(brief.length, BOARD_BRIEF_MAX, "brief")
        : null;
  return {
    title: draft?.title ?? row.title,
    brief: draft?.brief ?? row.brief ?? "",
    over,
    // A task read without its brief has only its title to edit.
    ready: title !== "" && (brief !== "" || row.brief === null) && over === null,
    setTitle: (next: string) => {
      setDraft((now) => (now === null ? now : { ...now, title: next }));
    },
    setBrief: (next: string) => {
      setDraft((now) => (now === null ? now : { ...now, brief: next }));
    },
    request: (): HqEditTaskRequest | null => {
      const changed = {
        ...(title === row.title ? {} : { title }),
        ...(row.brief === null || brief === row.brief ? {} : { brief }),
      };
      return Object.keys(changed).length === 0 ? null : changed;
    },
    /** Esc cancels; ⌘Enter or Ctrl+Enter saves, and Enter in the title's one line. */
    keys: (
      event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
      cancel: () => void,
      save: () => void,
    ) => {
      if (event.key === "Escape") {
        // Esc leaves the fields and nothing else the page would close on it.
        event.preventDefault();
        event.stopPropagation();
        cancel();
        return;
      }
      if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
      if (event.metaKey || event.ctrlKey || event.currentTarget instanceof HTMLInputElement) {
        event.preventDefault();
        save();
      }
    },
  };
}

/** Who has it, in the panel's words: a pool Mate by name, a person and their Mate. */
function holderWords(row: BoardRow, face: Parameters<typeof holderName>[1]): string | null {
  const { holder } = row;
  if (holder === null) return null;
  if (holder.kind === "pool") return holderName(row, face);
  const whose = holder.name === "you" ? "Your" : `${holder.name}’s`;
  return holder.mate === null ? holder.name : `${whose} ${holder.mate}`;
}

/** A labelled part of the panel: its label 8 px over what it holds. */
function Part({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <section className="grid min-w-0 gap-2">
      <Text render={<h3 />} variant="label">
        {title}
      </Text>
      {children}
    </section>
  );
}

/**
 * Where it came from: who put it, from whose chat (back to it where the reader can open that
 * Mate), else its source, linked out; and how long ago.
 */
function Origin({ row, board }: { readonly row: BoardRow; readonly board: BoardView }) {
  const { origin } = row;
  const put = row.history.find((event) => event.kind === "put")?.at;
  const { conversation } = origin;
  const open = board.onOpenConversation;
  return (
    <Fact label={origin.putBy === null ? "Came from" : "Put on board"}>
      {origin.putBy === null ? (
        origin.url === null ? (
          origin.words
        ) : (
          <InlineButton render={<a href={origin.url} rel="noreferrer" target="_blank" />}>
            {origin.words}
            <ArrowUpRightIcon aria-hidden="true" />
          </InlineButton>
        )
      ) : (
        <>
          {origin.putBy === "you" ? "You" : origin.putBy}
          {origin.chat === null ? null : (
            <>
              {", in "}
              {conversation !== null && open !== undefined ? (
                <InlineButton
                  onClick={() => {
                    open(conversation);
                  }}
                >
                  {origin.chat}’s chat
                </InlineButton>
              ) : (
                `${origin.chat}’s chat`
              )}
            </>
          )}
        </>
      )}
      {put === undefined ? null : (
        <span className="text-muted-foreground tabular-nums">{` · ${put}`}</span>
      )}
    </Fact>
  );
}

/** Its change: its pull request on GitHub, out; its change in Mate, in place. */
function ChangeLink({
  change,
  board,
}: {
  readonly change: NonNullable<BoardRow["change"]>;
  readonly board: BoardView;
}) {
  if (change.external)
    return (
      <InlineButton render={<a href={change.href} rel="noreferrer" target="_blank" />}>
        {change.label}
        <ArrowUpRightIcon aria-hidden="true" />
      </InlineButton>
    );
  return (
    <InlineButton
      onClick={() => {
        board.onOpen(change.href);
      }}
    >
      {change.label}
    </InlineButton>
  );
}

/**
 * Tasks named beside this one, each by its mark and title: one the Board holds opens its own panel;
 * one it no longer holds is only named.
 */
function Refs({
  refs,
  rows,
  board,
}: {
  readonly refs: ReadonlyArray<BoardNeed | BoardTaskRef>;
  readonly rows: ReadonlyMap<string, BoardRow>;
  readonly board: BoardView;
}) {
  return (
    <ul className="-mx-1.5 m-0 grid list-none gap-0.5 p-0">
      {refs.map((ref) => {
        const row = rows.get(ref.taskId);
        const pick = board.onPick;
        const title = ref.title ?? "A task that ended";
        const lead = (
          <TaskLead
            face={row === undefined ? undefined : faceOfRow(row, board)}
            lead={refLead("state" in ref ? ref : {}, row)}
            size={20}
          />
        );
        return (
          <li className="min-w-0" key={ref.taskId}>
            {row === undefined || pick === undefined ? (
              <Row lead={lead} size="xs" title={title} />
            ) : (
              <Row
                lead={lead}
                onClick={() => {
                  pick(row.id);
                }}
                pressable
                render={<button type="button" />}
                size="xs"
                title={title}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * What its Mate asks, in the attention's wash: with the field that answers it where the Board
 * answers it (a task put on the Board itself, to the person who put it), else the way to its
 * conversation, where it is answered.
 */
function Question({
  row,
  board,
  verbs,
  asker,
}: {
  readonly row: BoardRow;
  readonly board: BoardView;
  /** The reader's presses, where they answer it here; absent: answered in its conversation. */
  readonly verbs: BoardVerbs | undefined;
  readonly asker: string;
}) {
  const field = useRef<HTMLTextAreaElement | null>(null);
  // The press that opened this task to answer it asked for the field once: it is taken only once
  // the field stands (the Board read may draw the question a moment after the panel), and given
  // after the frame, so the panel's own opening focus never takes it back.
  useEffect(() => {
    const answerField = field.current;
    if (verbs === undefined || row.question === null || answerField === null) return;
    if (!takeAnswerOnArrival(row.id)) return;
    // Never cancelled: the request is spent, and focusing a field that left is harmless.
    requestAnimationFrame(() => answerField.focus());
  }, [verbs, row.id, row.question]);
  if (row.question === null) return null;
  return (
    <BoardTaskQuestion
      answer={
        verbs === undefined
          ? undefined
          : {
              state: verbs.answerOf(row.id),
              onSend: (text) => {
                verbs.onAnswer(row.id, text);
              },
            }
      }
      asker={asker}
      asks={row.asks === null || row.asks === "you" ? undefined : row.asks}
      fieldRef={field}
      question={row.question}
      wash
    >
      {verbs !== undefined || row.route === null ? null : (
        <div>
          <OpenPress
            href={row.route}
            label="Answer in its conversation"
            onOpen={board.onOpen}
            size="sm"
            variant="secondary"
          />
        </div>
      )}
    </BoardTaskQuestion>
  );
}

/**
 * The panel's foot: Stop on its own at the start (asked first, in place: Keep or Stop), the rest at
 * the end — Put back, Mark done, its conversation — and the reader's next act last, in the primary
 * ink, where the foot holds it (Take, Review, Mark done, Drop the need, a stranded Take's conversation); where
 * the body holds it (an answer), every press here is secondary. A refusal is said over them in HQ's
 * words; a write under way, in its own.
 */
function Actions({
  row,
  board,
  verbs,
  press,
  can,
}: {
  readonly row: BoardRow;
  readonly board: BoardView;
  readonly verbs: BoardVerbs | undefined;
  readonly press: RowPress;
  readonly can: ReturnType<typeof taskVerbs>;
}) {
  // The answer is the question's own: its field, or its way to the conversation.
  const primary = can.primary === "answer" ? null : can.primary;
  const asking = press.kind === "asking";
  const nothing = primary === null && !can.release && !can.done && !can.stop;
  if (nothing && press.kind === "idle") return null;
  return (
    <div className="shrink-0">
      <Separator />
      <div className="grid gap-2 px-5 py-3">
        {press.kind === "refused" ? (
          <Text render={<p />} role="alert" variant="error">
            {press.words}
          </Text>
        ) : press.kind === "working" ? (
          <Text render={<p />} variant="note">
            {press.words ?? "…"}
          </Text>
        ) : null}
        {asking && verbs !== undefined ? (
          <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
            <Text className="me-auto min-w-0" render={<p />} variant="description">
              {stopQuestion(row, holderName(row, faceOfRow(row, board)))}
            </Text>
            <Button onClick={verbs.onKeep} size="sm" variant="ghost">
              Keep
            </Button>
            <Button
              onClick={() => {
                verbs.onStop(row.id);
              }}
              size="sm"
              variant="destructive"
            >
              Stop
            </Button>
          </div>
        ) : (
          // The kit's foot: the quiet press on its edge, then what else the rules allow, the one
          // press last.
          <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
            {verbs !== undefined && can.stop ? (
              <Button
                className="me-auto"
                onClick={() => {
                  verbs.onAsk(row.id);
                }}
                size="sm"
                variant="ghost"
              >
                Stop…
              </Button>
            ) : null}
            {verbs !== undefined && can.release ? (
              <Button
                aria-label={TAKEN_TASK_PRESSES.releaseName}
                onClick={() => {
                  verbs.onRelease(row.id);
                }}
                size="sm"
                variant="secondary"
              >
                {TAKEN_TASK_PRESSES.release}
              </Button>
            ) : null}
            {verbs !== undefined && can.done ? (
              <Button
                onClick={() => {
                  verbs.onDone(row.id);
                }}
                size="sm"
                variant="secondary"
              >
                {TAKEN_TASK_PRESSES.done}
              </Button>
            ) : null}
            {verbs === undefined || primary === null ? null : (
              <VerbPress board={board} row={row} variant="primary" verb={primary} verbs={verbs} />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** What Stop asks: who stops, and what of it is lost. */
function stopQuestion(row: BoardRow, holder: string | null): string {
  if (row.lane === "queued" || row.status === "held")
    return "Stop this task? Nobody has taken it yet.";
  if (row.holder?.kind === "person") return "Stop this task? It leaves the Board.";
  return `Stop this task? ${holder ?? "Its Mate"} stops where it got to.`;
}
