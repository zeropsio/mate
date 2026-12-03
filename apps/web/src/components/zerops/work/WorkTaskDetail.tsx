import { PHASE_WORDS, WORK_STATE_WORDS } from "@t3tools/client-runtime/zerops";
import { ChevronLeft } from "lucide-react";

import { Button } from "~/components/ui/button";
import { EmptyState } from "~/components/ui/empty";
import { Failure } from "~/components/ui/failure";
import { Loading } from "~/components/ui/loading";
import { PageHeader } from "~/components/ui/page-header";
import { PanelBar } from "~/components/ui/panel-bar";
import { ScrollArea } from "~/components/ui/scroll-area";
import type { WorkTab } from "~/rightPanelStore";
import { taskStatusWords } from "~/zerops/taskStatus";

import { queuePositionWords, whose } from "../board/taskLife.logic";
import { MateFace } from "../primitives";
import {
  faceOfRow,
  holderName,
  OpenPress,
  TakePress,
  VerbPress,
} from "../projectAutomation/BoardList";
import type { BoardView } from "../projectAutomation/boardView";
import { TAKEN_TASK_PRESSES, taskVerbs, type BoardRow } from "../projectAutomation/taskBoard.logic";
import {
  TaskPanelBody,
  TaskPanelQuestion,
  TaskStopConfirmation,
} from "../projectAutomation/TaskPanel";
import { WorkBar } from "./WorkBar";
import { workBar, type WorkBarPress } from "./workBar.logic";

export function WorkTaskDetail({
  board,
  rows,
  row,
  tab,
  onBack,
}: {
  readonly board: BoardView;
  readonly rows: ReadonlyMap<string, BoardRow>;
  readonly row: BoardRow | undefined;
  readonly tab: WorkTab;
  readonly onBack: () => void;
}) {
  const back = (
    <Button className="-ms-1.5 self-start" onClick={onBack} size="sm" variant="ghost-muted">
      <ChevronLeft aria-hidden="true" />
      {PHASE_WORDS[tab]}
    </Button>
  );
  if (row === undefined) {
    const { read } = board;
    return (
      <>
        <PageHeader size="panel" title={undefined} trail={back} />
        <div className="px-4">
          {read.state === "reading" ? (
            <Loading label="The task" shape="lines" />
          ) : read.state === "failed" ? (
            <Failure
              action={
                <Button onClick={board.onReadAgain} size="sm" variant="ghost">
                  Read again
                </Button>
              }
              cause={read.words}
              role="alert"
            />
          ) : (
            <EmptyState size="line">This task is no longer available.</EmptyState>
          )}
        </div>
      </>
    );
  }

  const { verbs } = board;
  const press = verbs?.pressOf(row.id) ?? { kind: "idle" };
  const can = taskVerbs({
    row,
    offer: verbs?.offerOf(row.id),
    press,
    stranded: verbs?.strandedOf(row.id) === true,
  });
  const face = faceOfRow(row, board);
  const mate = holderName(row, face);
  const holder = whose(row, mate);
  const askingYou = row.asks === "you" && row.question !== null;
  const origin = [row.origin.words, row.age].filter(Boolean).join(" · ");
  const standing =
    row.lane === "notStarted"
      ? [
          WORK_STATE_WORDS.notStarted,
          row.position === null ? null : queuePositionWords(row.position),
        ]
          .filter(Boolean)
          .join(" · ")
      : askingYou
        ? "Asks you"
        : (row.state ?? taskStatusWords(row.status, row.linkedStanding));
  const presses: Array<WorkBarPress<() => void>> = [];
  if (verbs !== undefined) {
    if (can.done || can.primary === "done")
      presses.push({
        id: "done",
        label: TAKEN_TASK_PRESSES.done,
        inMenu: true,
        action: () => verbs.onDone(row.id),
      });
    if (can.release)
      presses.push({
        id: "release",
        label: TAKEN_TASK_PRESSES.release,
        inMenu: true,
        action: () => verbs.onRelease(row.id),
      });
    if (can.stop)
      presses.push({
        id: "stop",
        label: "Stop this task",
        inMenu: true,
        destructive: true,
        action: () => verbs.onAsk(row.id),
      });
  }
  const primaryControl =
    can.primary === "take" && verbs !== undefined ? (
      <TakePress label="Take it" row={row} size="sm" variant="primary" verbs={verbs} />
    ) : can.primary === "open" && verbs !== undefined ? (
      <VerbPress board={board} row={row} variant="primary" verb="open" verbs={verbs} />
    ) : askingYou && !can.answerHere && row.route !== null ? (
      <OpenPress
        href={row.route}
        label="Answer in its conversation"
        onOpen={board.onOpen}
        size="sm"
        variant="primary"
      />
    ) : undefined;

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col" data-zerops-surface="work-task-detail">
      <ScrollArea className="min-h-0 flex-1" scrollFade>
        <PageHeader
          line={
            holder === null ? (
              origin
            ) : (
              <span className="inline-flex items-center gap-1.5">
                {face === undefined ? null : (
                  <MateFace shape={face.shape} size={16} state="idle" tint={face.tint} />
                )}
                {holder}
              </span>
            )
          }
          size="panel"
          title={row.title}
          trail={back}
        />
        <div className="grid min-w-0 gap-4 px-4 pt-3 pb-4">
          {row.question === null ? null : (
            <TaskPanelQuestion
              answerHere={can.answerHere}
              asker={mate ?? "Its Mate"}
              board={board}
              frame="work"
              row={row}
            />
          )}
          {row.status === "failed" && row.why !== null ? (
            <Failure cause={row.why} size="line" />
          ) : null}
          <TaskPanelBody board={board} foldHistory row={row} rows={rows} />
        </div>
      </ScrollArea>
      {press.kind === "asking" && verbs !== undefined ? (
        <PanelBar className="h-auto min-h-10" edge="top">
          <div className="my-2">
            <TaskStopConfirmation board={board} row={row} verbs={verbs} />
          </div>
        </PanelBar>
      ) : (
        <WorkBar
          model={workBar({
            presses,
            state:
              press.kind === "working" || press.kind === "refused"
                ? (press.words ?? standing)
                : standing,
            tone: press.kind === "working" ? "busy" : press.kind === "refused" ? "failed" : "quiet",
          })}
          onPress={(intent) => {
            if (intent.kind === "press") intent.action();
          }}
          primaryControl={primaryControl}
        />
      )}
    </div>
  );
}
