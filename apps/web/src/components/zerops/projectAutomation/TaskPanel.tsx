/**
 * A task opened on the Board's page, its head first: its title whole, its life with every stop
 * named under its mark (`TaskStopsNamed`), who has it — the face of its Mate — and who put it,
 * its crew's count (its Mate's Crew tab for a reader that Mate opens for); then what waits on the
 * reader — its Mate's question, answered here where the Board answers it, or a need that broke —
 * or why it failed; then the reader's next act in the primary ink, Edit or Tell beside it and ···
 * with the rest. Under the head: what its Mate said it did, what it needs and what waits on it,
 * its change, its brief in full and its history. It reads the Board's row and nothing more:
 * nothing here is fetched or kept. The Board's page draws it beside its list; a conversation, in
 * its side panel (`TaskBeside`).
 *
 * Its words — the title and the brief — are edited in place by whoever may (`taskEditable`) while no
 * Mate works on it: _Edit_ turns the title into a field and the brief into the field it is written
 * in, each where it stood, Save and Cancel under the brief (⌘Enter saves, Esc cancels), a refusal
 * in HQ's words over them. Once a Mate has it, its putter tells that Mate instead: _Tell ‹Mate›…_
 * opens the message box under its presses.
 */
import { BOARD_BRIEF_MAX, BOARD_TITLE_MAX, type HqEditTaskRequest } from "@t3tools/shared/hqIntake";
import { ArrowUpRightIcon, ChevronRightIcon, EllipsisIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from "react";

import { takeAnswerOnArrival } from "~/zerops/useBoardTasks";

import { Button, InlineButton } from "../../ui/button";
import { Card } from "../../ui/card";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../../ui/collapsible";
import { Fact, Facts } from "../../ui/facts";
import { Failure } from "../../ui/failure";
import { Input } from "../../ui/input";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../../ui/menu";
import { Row } from "../../ui/row";
import { ScrollArea } from "../../ui/scroll-area";
import { Spinner } from "../../ui/spinner";
import { Text } from "../../ui/text";
import { Textarea } from "../../ui/textarea";
import { BoardTaskQuestion, TaskMessageBox } from "../board/BoardTaskRow";
import { CrewMeter, PutByMark, TaskLeadMark, TaskStopsNamed, useTaskLife } from "../board/TaskLine";
import type { BoardVerbs, BoardView } from "./boardView";
import { crewPress, faceOfRow, holderName, OpenPress, TaskLead, VerbPress } from "./BoardList";
import type { RowPress } from "./projectAutomation.logic";
import {
  brokenWords,
  refLead,
  taskVerbs,
  type BoardNeed,
  type BoardRow,
  type BoardTaskRef,
  TAKEN_TASK_PRESSES,
  LANES,
  type TaskVerb,
  type WordsPress,
} from "./taskBoard.logic";
import { TaskBrief } from "../TaskBrief";

const RESTS: RowPress = { kind: "idle" };
const READING: WordsPress = { kind: "reading" };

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
  /** At its head's end, before Close. */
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
  const { life, state: faceState, holder, holderWords } = useTaskLife(row, face, null);
  const asker = holder ?? "Its Mate";
  const route = row.route;
  const openCrew = crewPress(row, board);
  const asking = row.question !== null && row.status === "waiting";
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
  // Its next act and the rest the rules let the reader do, at its head under where it stands.
  const primary = can.primary === "answer" ? null : can.primary;
  const quiet = verbs !== undefined && (can.release || can.done || can.stop);
  const editable = verbs !== undefined && offer?.words === "edit";
  const tellable = verbs !== undefined && tells && words.kind !== "telling";
  return (
    <div
      aria-label={row.title}
      className="flex h-full min-h-0 min-w-0 flex-col"
      data-zerops-surface="board-task-panel"
      role="region"
    >
      <ScrollArea className="min-h-0 flex-1" scrollFade>
        <div className="grid min-w-0 gap-6 px-5 pt-3.5 pb-6">
          <div className="grid min-w-0 gap-4">
            <div className="flex min-w-0 items-start gap-2">
              {editing ? (
                <span className="min-w-0 flex-1">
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
                </span>
              ) : (
                <h2
                  className="m-0 min-w-0 flex-1 pt-0.5 text-title leading-7 font-semibold text-balance text-foreground outline-none"
                  ref={headingRef}
                  tabIndex={-1}
                >
                  {row.title}
                </h2>
              )}
              {headEnd}
              {onClose === undefined ? null : (
                <span className="-me-1.5 flex shrink-0">
                  <Button aria-label="Close" onClick={onClose} size="icon-sm" variant="ghost">
                    <XIcon aria-hidden="true" />
                  </Button>
                </span>
              )}
            </div>
            <TaskStopsNamed life={life} />
            <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
              {row.holder === null ? null : (
                <span className="flex min-w-0 items-center gap-1.5">
                  <TaskLeadMark
                    board="glyph"
                    face={face}
                    holderWords={null}
                    row={{ lane: "making", status: "taken", holder: row.holder }}
                    size={20}
                    state={faceState}
                  />
                  <Text render={<span />} truncate variant="remark">
                    {[
                      `${holderWords ?? ""}${row.time === "" ? "" : ` · ${row.time}`}`,
                      row.worked === null ? null : `worked ${row.worked}`,
                      row.cost === "" || row.cost === "—" ? null : row.cost,
                    ]
                      .filter((said) => said !== null && said !== "")
                      .join(" · ")}
                    {conversation === null ? null : <> · {conversation}</>}
                  </Text>
                </span>
              )}
              <Origin board={board} row={row} />
              {row.holder !== null || conversation === null ? null : (
                <Text render={<span />} variant="remark">
                  {conversation}
                </Text>
              )}
              {row.crew === null || life.crew === null ? null : openCrew === undefined ? (
                <CrewMeter life={life} />
              ) : (
                <InlineButton aria-label="Open its crew" onClick={openCrew} tone="plain">
                  <CrewMeter life={life} />
                </InlineButton>
              )}
            </div>
            {asking ? (
              // What waits on the reader comes first, before any other way to act.
              <TaskPanelQuestion
                asker={asker}
                board={board}
                row={row}
                answerHere={can.answerHere}
              />
            ) : row.status === "failed" && row.why !== null ? (
              // Why it failed, in its Mate's words; its line already says it failed.
              <Card size="sm" tone="failed" variant="wash">
                <Text className="text-foreground" render={<p />} role="alert" variant="description">
                  {row.why}
                </Text>
              </Card>
            ) : row.status === "stopped" && row.why !== null ? (
              <Text render={<p />} variant="description">
                {row.why}
              </Text>
            ) : row.broken.length > 0 ? (
              <Card size="sm" tone="attention" variant="wash">
                <Text render={<p />} variant="description">
                  <span className="text-foreground">{`${brokenWords(row.broken)}.`}</span> Drop the
                  need and it goes on without it, or stop this task.
                </Text>
              </Card>
            ) : null}
            <Presses
              board={board}
              can={can}
              edit={
                editable && !editing ? (
                  <Button
                    onClick={() => {
                      verbs.onWords(row.id, "editing");
                    }}
                    size="sm"
                    variant="secondary"
                  >
                    Edit
                  </Button>
                ) : null
              }
              press={press}
              primary={primary}
              quiet={quiet}
              row={row}
              tell={
                tellable ? (
                  <Button
                    onClick={() => {
                      verbs.onWords(row.id, "telling");
                    }}
                    size="sm"
                    variant="secondary"
                  >
                    {`Tell ${asker}…`}
                  </Button>
                ) : null
              }
              verbs={verbs}
            />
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
          </div>
          <TaskPanelBody
            board={board}
            row={row}
            rows={rows}
            briefEditor={
              editing ? (
                <>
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
                </>
              ) : undefined
            }
          />
        </div>
      </ScrollArea>
    </div>
  );
}

/** The task's recorded result, links, brief and history, shared by both details. */
export function TaskPanelBody({
  row,
  board,
  rows,
  briefEditor,
  foldHistory = false,
}: {
  readonly row: BoardRow;
  readonly board: BoardView;
  readonly rows: ReadonlyMap<string, BoardRow>;
  readonly briefEditor?: ReactNode;
  readonly foldHistory?: boolean;
}) {
  const history =
    row.history.length === 0 ? null : (
      <ol className="m-0 grid list-none gap-1.5 p-0">
        {row.history.map((event) => (
          <li
            className="flex min-w-0 items-baseline justify-between gap-4 text-line leading-5"
            key={event.key}
          >
            <span className="min-w-0 truncate text-foreground">{event.words}</span>
            <Text className="shrink-0" render={<span />} variant="meta">
              {event.at}
            </Text>
          </li>
        ))}
      </ol>
    );
  return (
    <>
      {row.result === null ? null : (
        <Part title="Result">
          <TaskBrief surface={false} text={row.result} />
        </Part>
      )}
      {row.needs.length === 0 && row.waiters.length === 0 && row.change === null ? null : (
        <Facts>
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
      )}
      {briefEditor !== undefined || row.brief !== null ? (
        <Part title="Brief">
          {briefEditor ??
            (row.brief === null ? null : <TaskBrief surface={false} text={row.brief} />)}
        </Part>
      ) : null}
      {history === null ? null : foldHistory ? (
        <Collapsible>
          <CollapsibleTrigger
            render={<Button className="group -ms-1.5" size="sm" variant="ghost" />}
          >
            <ChevronRightIcon aria-hidden="true" className="group-aria-expanded:rotate-90" />
            History
          </CollapsibleTrigger>
          <CollapsiblePanel>{history}</CollapsiblePanel>
        </Collapsible>
      ) : (
        <Part title="History">{history}</Part>
      )}
    </>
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
 * Who put it, beside who has it: their face (or its source's mark), who and from whose chat (back
 * to it where the reader can open that Mate), else its source, linked out; and how long ago.
 */
function Origin({ row, board }: { readonly row: BoardRow; readonly board: BoardView }) {
  const { origin } = row;
  const put = row.history.find((event) => event.kind === "put")?.at;
  const { conversation } = origin;
  const open = board.onOpenConversation;
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <PutByMark putBy={{ kind: "origin", origin }} />
      <Text render={<span />} truncate variant="remark">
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
            {`Put by ${origin.putBy}`}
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
        {put === undefined ? null : <span className="tabular-nums">{` · ${put}`}</span>}
      </Text>
    </span>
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
 * The Mate's question, with the Board's inline answer field when available. For answers in the
 * conversation, the `board` frame shows the link in the box. The Work detail puts the link in its
 * bar for the `work` frame.
 */
export function TaskPanelQuestion({
  row,
  board,
  answerHere,
  asker,
  frame = "board",
}: {
  readonly row: BoardRow;
  readonly board: BoardView;
  readonly answerHere: boolean;
  readonly asker: string;
  readonly frame?: "board" | "work";
}) {
  const verbs = answerHere ? board.verbs : undefined;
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
      asks={frame === "board" && row.asks === "you" ? undefined : (row.asks ?? undefined)}
      fieldRef={field}
      question={row.question}
      wash
    >
      {frame === "work" || verbs !== undefined || row.route === null ? null : (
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
 * Its presses, at its head under where it stands: the reader's next act in the primary ink where
 * the head holds it (Take, Review, Mark done, Drop the need, a stranded Take's conversation; an
 * answer is the question's own), Edit or Tell beside it, and ··· with the rest the rules let them
 * — Put back, Mark done, Stop, which asks first, in place: Keep or Stop. A refusal is said under
 * them in HQ's words; a write under way, in its own.
 */
function Presses({
  row,
  board,
  verbs,
  press,
  can,
  primary,
  quiet,
  edit,
  tell,
}: {
  readonly row: BoardRow;
  readonly board: BoardView;
  readonly verbs: BoardVerbs | undefined;
  readonly press: RowPress;
  readonly can: ReturnType<typeof taskVerbs>;
  readonly primary: TaskVerb | null;
  /** Put back, Mark done or Stop is the reader's: ··· holds them. */
  readonly quiet: boolean;
  readonly edit: ReactNode;
  readonly tell: ReactNode;
}) {
  if (press.kind === "asking" && verbs !== undefined)
    return <TaskStopConfirmation board={board} row={row} verbs={verbs} />;
  if (verbs === undefined || (primary === null && edit === null && tell === null && !quiet))
    return press.kind === "idle" ? null : <PressWords press={press} />;
  return (
    <div className="grid min-w-0 gap-2">
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        {primary === null ? null : (
          <VerbPress board={board} row={row} variant="primary" verb={primary} verbs={verbs} />
        )}
        {edit}
        {tell}
        {quiet ? (
          <Menu>
            <MenuTrigger render={<Button aria-label="More" size="icon-sm" variant="ghost" />}>
              <EllipsisIcon aria-hidden="true" />
            </MenuTrigger>
            <MenuPopup align="start">
              {can.release ? (
                <MenuItem
                  aria-label={TAKEN_TASK_PRESSES.releaseName}
                  onClick={() => {
                    verbs.onRelease(row.id);
                  }}
                >
                  {TAKEN_TASK_PRESSES.release}
                </MenuItem>
              ) : null}
              {can.done ? (
                <MenuItem
                  onClick={() => {
                    verbs.onDone(row.id);
                  }}
                >
                  {TAKEN_TASK_PRESSES.done}
                </MenuItem>
              ) : null}
              {can.stop ? (
                <MenuItem
                  onClick={() => {
                    verbs.onAsk(row.id);
                  }}
                >
                  Stop…
                </MenuItem>
              ) : null}
            </MenuPopup>
          </Menu>
        ) : null}
      </div>
      <PressWords press={press} />
    </div>
  );
}

export function TaskStopConfirmation({
  row,
  board,
  verbs,
}: {
  readonly row: BoardRow;
  readonly board: BoardView;
  readonly verbs: BoardVerbs;
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <Text className="me-auto min-w-0" render={<p />} variant="description">
        {stopQuestion(row, holderName(row, faceOfRow(row, board)))}
      </Text>
      <Button onClick={verbs.onKeep} size="sm" variant="ghost">
        Keep
      </Button>
      <Button onClick={() => verbs.onStop(row.id)} size="sm" variant="destructive">
        Stop
      </Button>
    </div>
  );
}

/** Where the reader's write stands: refused in HQ's words, or under way in its own. */
function PressWords({ press }: { readonly press: RowPress }) {
  if (press.kind === "refused")
    return (
      <Text render={<p />} role="alert" variant="error">
        {press.words}
      </Text>
    );
  if (press.kind === "working")
    return (
      <Text render={<p />} variant="note">
        {press.words ?? "…"}
      </Text>
    );
  return null;
}

/** What Stop asks: who stops, and what of it is lost. */
function stopQuestion(row: BoardRow, holder: string | null): string {
  if (row.lane === "notStarted" || row.status === "held")
    return "Stop this task? Nobody has taken it yet.";
  if (row.holder?.kind === "person") return "Stop this task? It leaves the Board.";
  return `Stop this task? ${holder ?? "Its Mate"} stops where it got to.`;
}
