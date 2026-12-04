import { BOARD_BRIEF_MAX, BOARD_TITLE_MAX, type HqEditTaskRequest } from "@t3tools/shared/hqIntake";
import { ArrowUpRightIcon } from "lucide-react";
import { useState, type KeyboardEvent, type ReactNode } from "react";

import { Button, InlineButton } from "../../ui/button";
import { Collapsible, CollapsiblePanel } from "../../ui/collapsible";
import { Fact, Facts } from "../../ui/facts";
import { Failure } from "../../ui/failure";
import { Input } from "../../ui/input";
import { Row } from "../../ui/row";
import { SectionHeader } from "../../ui/section";
import { Spinner } from "../../ui/spinner";
import { Text } from "../../ui/text";
import { Textarea } from "../../ui/textarea";
import { CrewMeter, PutByMark, TaskLeadMark, TaskStopsNamed, useTaskLife } from "../board/TaskLine";
import { crewPress, faceOfRow, holderName, TaskLead } from "../projectAutomation/BoardList";
import type { BoardVerbs, BoardView } from "../projectAutomation/boardView";
import {
  refLead,
  type BoardNeed,
  type BoardRow,
  type BoardTaskRef,
} from "../projectAutomation/taskBoard.logic";
import { TaskBrief } from "../TaskBrief";

export function useTaskWordsEditor(row: BoardRow, verbs: BoardVerbs | undefined) {
  const words = verbs?.wordsOf(row.id);
  const editable = verbs?.offerOf(row.id)?.words === "edit";
  const editing = words?.kind === "editing" && editable;
  const draft = useWordsDraft(row, editing);
  if (!editing || verbs === undefined) {
    return {
      editing: false,
      action:
        editable && verbs !== undefined ? (
          <Button onClick={() => verbs.onWords(row.id)} size="sm" variant="secondary">
            Edit
          </Button>
        ) : undefined,
    };
  }
  const save = () => {
    if (words.saving || !draft.ready) return;
    const request = draft.request();
    if (request === null) verbs.onWordsClose();
    else verbs.onSaveWords(row.id, request);
  };
  return {
    editing: true,
    title: (
      <Input
        aria-label="Title"
        autoFocus
        disabled={words.saving}
        onChange={(event) => draft.setTitle(event.target.value)}
        onKeyDown={(event) => draft.keys(event, verbs.onWordsClose, save)}
        size="lg"
        value={draft.title}
      />
    ),
    brief: (
      <>
        <Textarea
          aria-label="Brief"
          disabled={words.saving}
          onChange={(event) => draft.setBrief(event.target.value)}
          onKeyDown={(event) => draft.keys(event, verbs.onWordsClose, save)}
          value={draft.brief}
        />
        {draft.over === null ? null : (
          <Text render={<p />} variant="error">
            {draft.over}
          </Text>
        )}
        {words.refused === null ? null : <Failure cause={words.refused} role="alert" size="line" />}
        <div className="flex items-center justify-end gap-2">
          <Button disabled={words.saving} onClick={verbs.onWordsClose} size="sm" variant="ghost">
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
    ),
  };
}

export function TaskDetailsMeta({
  row,
  board,
}: {
  readonly row: BoardRow;
  readonly board: BoardView;
}) {
  const face = faceOfRow(row, board);
  const { life, state, holderWords } = useTaskLife(row, face, null);
  const openCrew = crewPress(row, board);
  const worked = [
    row.time === "" || row.time === "—" ? null : row.time,
    row.worked === null ? null : `worked ${row.worked}`,
    row.cost === "" || row.cost === "—" ? null : row.cost,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <>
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
              state={state}
            />
            <Text render={<span />} truncate variant="remark">
              {[holderWords, worked].filter(Boolean).join(" · ")}
            </Text>
          </span>
        )}
        <Origin board={board} row={row} />
        {row.crew === null || life.crew === null ? null : openCrew === undefined ? (
          <CrewMeter life={life} />
        ) : (
          <InlineButton aria-label="Open its crew" onClick={openCrew} tone="plain">
            <CrewMeter life={life} />
          </InlineButton>
        )}
      </div>
    </>
  );
}

/** The task's recorded result, links, brief and history, below its Work detail. */
export function TaskDetailSections({
  row,
  board,
  rows,
  briefEditor,
}: {
  readonly row: BoardRow;
  readonly board: BoardView;
  readonly rows: ReadonlyMap<string, BoardRow>;
  readonly briefEditor?: ReactNode;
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
        <Part panel title="Brief">
          {briefEditor ??
            (row.brief === null ? null : <TaskBrief surface={false} text={row.brief} />)}
        </Part>
      ) : null}
      {history === null ? null : (
        <Collapsible>
          <SectionHeader folds level={3} size="panel" title="History" />
          <CollapsiblePanel>{history}</CollapsiblePanel>
        </Collapsible>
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
function Part({
  title,
  children,
  panel = false,
}: {
  readonly title: string;
  readonly children: ReactNode;
  readonly panel?: boolean;
}) {
  return (
    <section className="grid min-w-0 gap-2">
      {panel ? (
        <SectionHeader level={3} size="panel" title={title} />
      ) : (
        <Text render={<h3 />} variant="label">
          {title}
        </Text>
      )}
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

/** What Stop asks: who stops, and what of it is lost. */
function stopQuestion(row: BoardRow, holder: string | null): string {
  if (row.lane === "notStarted" || row.status === "held")
    return "Stop this task? Nobody has taken it yet.";
  if (row.holder?.kind === "person") return "Stop this task? It leaves the Board.";
  return `Stop this task? ${holder ?? "Its Mate"} stops where it got to.`;
}
