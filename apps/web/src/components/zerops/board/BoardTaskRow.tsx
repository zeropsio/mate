import type { BoardFace } from "~/zerops/useBoardTasks";

import { Card } from "../../ui/card";
import { InlineButton } from "../../ui/button";
import { Text } from "../../ui/text";
import { AskAct } from "../AskAct";
import type { BoardRow } from "../projectAutomation/taskBoard.logic";
import type { AskAction } from "~/zerops/waiting.logic";
import { TaskLine, useTaskLife } from "./TaskLine";

export function BoardTaskRowView({
  row,
  face,
  onOpen,
}: {
  readonly row: BoardRow;
  /** The face of the Mate that has it, where the reader's list holds it. */
  readonly face: BoardFace | undefined;
  /** Opens the task beside the conversation; its title is that press. */
  readonly onOpen?: (() => void) | undefined;
}) {
  const { life, holder } = useTaskLife(row, face, null);
  return (
    <div className="grid min-w-0 gap-2" data-board-task={row.id} data-board-task-lane={row.lane}>
      <div className="grid min-w-0 gap-0.5">
        <p className="m-0 min-w-0 truncate text-prose">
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
        <span className="flex h-5 min-w-0 items-center">
          <TaskLine life={life} putBy={{ kind: "origin", origin: row.origin }} />
        </span>
      </div>
      <BoardTaskQuestion
        act={row.act}
        asker={holder ?? "Its Mate"}
        asks={row.asks}
        question={row.question}
      />
    </div>
  );
}

/** The words of a task's question and the act HQ gives its recipient. */
export function BoardTaskQuestion({
  act,
  asker,
  asks,
  question,
}: {
  readonly act: AskAction | undefined;
  readonly asker: string;
  readonly asks?: string | null | undefined;
  readonly question: string | null;
}) {
  if (act === undefined) return null;
  if (act.kind === "press") return <AskAct act={act} />;
  return (
    <Card size="sm" tone="attention" variant="wash">
      <Text render={<p />} variant="description">
        <span className="font-medium text-foreground">
          {asker} asks{asks == null ? "" : ` ${asks}`}
          {question === null ? "" : ":"}
        </span>{" "}
        {question}
      </Text>
      <div className="mt-2">
        <AskAct act={act} variant="primary" />
      </div>
    </Card>
  );
}
