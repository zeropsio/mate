/**
 * A plan the Mate proposed for the application's Board, as its one card in the conversation draws
 * it: where it goes (the project), how many tasks, their titles in order on one quiet line, each
 * with what it waits for ("after task 1"), and unfolded under its head its tasks in the order they
 * go — each its number, its title and what it waits for ("After task 1") — with one **Put on
 * board** that puts the whole plan, all or nothing, Edit, which opens every title and brief as
 * fields under it, and Not now. Once it is there, the card is a line counting
 * where its tasks stand, each task it became under it (`BoardTaskRowView`). Props only:
 * `BoardAskCardContainer` reads its sources.
 */
import { use, useState } from "react";
import { AskUnderRowContext, ConversationWatchContext } from "~/components/chat/conversationWatch";

import { AskCard, AskFooter } from "../../ask/AskCard";
import { NOT_NOW, type AskState } from "../../ask/ask.logic";
import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { Text } from "../../ui/text";
import { Textarea } from "../../ui/textarea";
import { PUT_ON_BOARD } from "./BoardAskCard";
import { taskPastLimitWords } from "./boardAsk.logic";
import { BoardTaskRowView } from "./BoardTaskRow";

/** One task of the plan as its card draws it. */
export interface BoardPlanCardTask {
  readonly key: string;
  readonly title: string;
  readonly brief: string;
  /** What it waits for, in the plan's numbers (`planNeedsWords`); `null`: nothing. */
  readonly after: string | null;
  /** The task it became, once on the Board and read (`BoardTaskRowView`'s props). */
  readonly task: Parameters<typeof BoardTaskRowView>[0] | null;
}

export function BoardPlanCardView({
  requestId,
  appName,
  mateName,
  tasks,
  state,
  editable: mayEdit,
  ready,
  onTitle,
  onBrief,
  onPut,
  onNotNow,
  put,
  already = false,
}: {
  readonly requestId: string;
  /** The application whose Board it goes on; `null` while not known. */
  readonly appName: string | null;
  readonly mateName: string;
  readonly tasks: ReadonlyArray<BoardPlanCardTask>;
  readonly state: AskState;
  /** Its titles and briefs stand as fields: it waits, its put is under way (held), or failed. */
  readonly editable: boolean;
  /** Put on board may be pressed: every title and brief is written and the application is known. */
  readonly ready: boolean;
  readonly onTitle: (at: number, title: string) => void;
  readonly onBrief: (at: number, brief: string) => void;
  readonly onPut: () => void;
  readonly onNotNow: () => void;
  /**
   * It is on the Board (its tasks' ids are known): its tasks stand as rows, a task the Board has
   * not answered yet by the plan's title over its line's empty room, so the row lands with no text
   * swapped and no height changed.
   */
  readonly put: boolean;
  /** The card made its tasks before this press: the draft stays, beside the way to those tasks. */
  readonly already?: boolean | undefined;
}) {
  const watching = use(ConversationWatchContext);
  const listed = use(AskUnderRowContext);
  const editable = mayEdit && !watching;
  const held = state.kind === "working";
  // Its fields open at Edit, and stand open where its words did not go: the put failed, or the tasks
  // were on the Board before it.
  const [editing, setEditing] = useState(false);
  // The tasks an earlier press made, in place of the draft that did not go.
  const [opened, setOpened] = useState(false);
  const fields = editable && !opened && (editing || state.kind === "failed" || already);
  const told = state.kind === "done" || state.kind === "notNow" || state.kind === "replaced";
  // An unchanged draft has nothing to keep: the tasks themselves stand at once.
  const rows = put && (told || opened || (already && !editable));
  const overs = tasks.map(({ title, brief }) => taskPastLimitWords(title, brief));
  const over = overs.some((words) => words !== null);
  const list = (form: "fields" | "read" | "rows") => (
    <ol className="m-0 grid min-w-0 list-none gap-2 p-0">
      {tasks.map((task, at) => (
        <li
          // Its number in the told line's mark column, its title on that line's words edge.
          className="grid min-w-0 grid-cols-[1.25rem_minmax(0,1fr)] gap-x-2"
          data-board-plan-task={task.key}
          key={task.key}
        >
          <Text className="text-center tabular-nums" render={<span />} variant="voice">
            {at + 1}
          </Text>
          <div className="grid min-w-0 gap-1.5">
            {form === "fields" ? (
              <>
                <Input
                  aria-label={`Title of task ${String(at + 1)}`}
                  disabled={held}
                  onChange={(event) => onTitle(at, event.target.value)}
                  value={task.title}
                />
                <Textarea
                  aria-label={`Brief of task ${String(at + 1)}`}
                  disabled={held}
                  onChange={(event) => onBrief(at, event.target.value)}
                  size="sm"
                  value={task.brief}
                />
                {overs[at] == null ? null : (
                  <Text render={<p />} role="alert" variant="error">
                    {overs[at]}
                  </Text>
                )}
              </>
            ) : form === "rows" && task.task !== null ? (
              <BoardTaskRowView {...task.task} after={task.after} />
            ) : form === "rows" ? (
              // Not read yet, or gone from the Board: its title from the plan at once, and the room
              // of the line its life lands in, empty until the Board says where it stands.
              <div className="grid min-w-0 gap-0.5">
                <p className="m-0 min-w-0 truncate text-prose font-medium text-foreground">
                  {task.title}
                </p>
                <span aria-hidden="true" className="h-5" />
              </div>
            ) : (
              <p className="m-0 min-w-0 truncate text-prose font-medium text-foreground">
                {task.title}
              </p>
            )}
            {task.after === null || form === "rows" ? null : (
              <Text className="-mt-1" render={<p />} variant="voice">
                {task.after}
              </Text>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
  return (
    <div data-board-request={requestId} data-board-request-face={state.kind}>
      <AskCard
        askId={requestId}
        onNotNow={onNotNow}
        footer={
          <AskFooter
            action={
              already ? (
                editable ? (
                  <Button
                    disabled={!put}
                    onClick={() => setOpened((now) => !now)}
                    size="md"
                    variant="secondary"
                  >
                    {opened ? "Back to my draft" : "Open tasks"}
                  </Button>
                ) : undefined
              ) : state.kind === "failed" ? (
                // A refusal that a resend will not change has its way out beside Try again.
                <span className="flex items-center gap-2">
                  <Button disabled={over} onClick={onPut} size="md" variant="secondary">
                    Try again
                  </Button>
                  <Button onClick={onNotNow} size="md" variant="ghost">
                    {NOT_NOW}
                  </Button>
                </span>
              ) : undefined
            }
            also={
              editable && !fields ? (
                <Button
                  className="@max-md:basis-full"
                  onClick={() => setEditing(true)}
                  size="md"
                  variant="ghost"
                >
                  Edit
                </Button>
              ) : undefined
            }
            main={{ label: PUT_ON_BOARD, onPress: onPut, disabled: !ready || over }}
            state={state}
          />
        }
        details={fields || told || already ? undefined : list("read")}
        kind="board"
        label="Plan for the Board"
        note={
          appName === null
            ? "All of it or none. Everyone in the project can read it."
            : `All of it or none. Everyone in ${appName} can read it.`
        }
        state={state.kind}
        title={`Put this plan of ${String(tasks.length)} tasks on the Board`}
        where={{ scope: "project", detail: appName }}
        why={
          // Where its tasks stand as rows, fields or already unfolded, they say their titles.
          rows || fields || listed
            ? null
            : {
                who: mateName,
                // Folded, the line keeps the plan's order: each task says what it waits for.
                words: tasks
                  .map(({ title, after }, at) =>
                    after === null
                      ? `${at + 1} ${title}`
                      : `${at + 1} ${title}, ${after.charAt(0).toLowerCase()}${after.slice(1)}`,
                  )
                  .join(" · "),
              }
        }
      >
        {fields ? list("fields") : rows ? list("rows") : null}
      </AskCard>
    </div>
  );
}
