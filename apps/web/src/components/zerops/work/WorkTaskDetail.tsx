import type { AppWorkRow } from "@t3tools/client-runtime/data";
import { WORK_STATE_WORDS } from "@t3tools/client-runtime/zerops";

import { Button } from "~/components/ui/button";
import { EmptyState } from "~/components/ui/empty";
import { Failure } from "~/components/ui/failure";
import { Loading } from "~/components/ui/loading";
import { PanelBar } from "~/components/ui/panel-bar";
import type { WorkTab } from "~/rightPanelStore";
import { taskStatusWords } from "~/zerops/taskStatus";

import { queuePositionWords, taskHandoffWords, whose } from "../board/taskLife.logic";
import { BoardTaskQuestion } from "../board/BoardTaskRow";
import { MateFace } from "../primitives";
import { faceOfRow, holderName, TakePress, VerbPress } from "../projectAutomation/BoardList";
import type { BoardView } from "../projectAutomation/boardView";
import { TAKEN_TASK_PRESSES, taskVerbs, type BoardRow } from "../projectAutomation/taskBoard.logic";
import { TaskPanelBody, TaskStopConfirmation } from "../projectAutomation/TaskPanel";
import { workActivity } from "./ActivityLine";
import { useWorkRecovery } from "./useWorkRecovery";
import { WorkBar } from "./WorkBar";
import { WorkDetailFrame } from "./WorkDetailFrame";
import { WorkRowLine } from "./WorkRow";
import { workRowLine } from "./work.logic";
import { workBar, workRecoveryPress, type WorkBarPress } from "./workBar.logic";

export function WorkTaskDetail({
  board,
  rows,
  row,
  work,
  tab,
  onBack,
}: {
  readonly board: BoardView;
  readonly rows: ReadonlyMap<string, BoardRow>;
  readonly row: BoardRow | undefined;
  readonly work?: AppWorkRow | undefined;
  readonly tab: WorkTab;
  readonly onBack: () => void;
}) {
  const line =
    work === undefined ? undefined : <WorkRowLine {...workRowLine(work, { detail: true })} />;
  const failure =
    work?.failed[0] ?? row?.failure ?? (row?.status === "failed" ? "task" : undefined);
  const projectId = work?.mate ?? row?.holder?.projectId;
  const recover = useWorkRecovery(
    failure === undefined || projectId === undefined || row === undefined
      ? undefined
      : {
          projectId,
          title: work?.title ?? row.title,
          threadId: work?.conversationId,
          environmentId: work?.conversationEnvironmentId,
          error: row.why ?? undefined,
        },
  );
  if (row === undefined) {
    const { read } = board;
    return (
      <WorkDetailFrame line={line} onBack={onBack} tab={tab} title={work?.title}>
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
      </WorkDetailFrame>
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
  const asker = row.holder?.kind === "pool" ? (row.holder.name ?? mate) : mate;
  const holder = whose(row, mate);
  const origin = [row.origin.words, row.age].filter(Boolean).join(" · ");
  const activity =
    failure === undefined ? undefined : workActivity({ busy: [], failed: [failure] });
  const recovery = workRecoveryPress(failure, work?.holderName ?? mate ?? "the Mate");
  const standing =
    row.lane === "notStarted"
      ? [
          WORK_STATE_WORDS.notStarted,
          row.position === null ? null : queuePositionWords(row.position),
        ]
          .filter(Boolean)
          .join(" · ")
      : row.briefQueued
        ? taskHandoffWords(mate)
        : (row.state ?? taskStatusWords(row.status, row.linkedStanding));
  const presses: Array<WorkBarPress<() => void>> = [];
  if (recovery !== undefined && recover !== undefined) {
    const { action, ...button } = recovery;
    presses.push({ ...button, action: () => recover(action) });
  }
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
  const primaryControl = presses.some(({ inMenu }) => !inMenu) ? undefined : can.primary ===
      "take" && verbs !== undefined ? (
    <TakePress label="Take it" row={row} size="sm" variant="primary" verbs={verbs} />
  ) : can.primary === "open" && verbs !== undefined ? (
    <VerbPress board={board} row={row} variant="primary" verb="open" verbs={verbs} />
  ) : undefined;

  const bar =
    press.kind === "asking" && verbs !== undefined ? (
      <PanelBar className="h-auto min-h-10" edge="top">
        <div className="my-2">
          <TaskStopConfirmation board={board} row={row} verbs={verbs} />
        </div>
      </PanelBar>
    ) : (
      <WorkBar
        model={workBar({
          presses,
          activity,
          state:
            press.kind === "working" || press.kind === "refused"
              ? (press.words ?? standing)
              : (activity?.words ?? standing),
          tone:
            activity?.tone ??
            (press.kind === "working" ? "busy" : press.kind === "refused" ? "failed" : "quiet"),
        })}
        onPress={(intent) => {
          if (intent.kind === "press") intent.action();
        }}
        primaryControl={primaryControl}
      />
    );
  return (
    <WorkDetailFrame
      bar={bar}
      line={
        line ??
        (holder === null ? (
          origin
        ) : (
          <span className="inline-flex items-center gap-1.5">
            {face === undefined ? null : (
              <MateFace shape={face.shape} size={16} state="idle" tint={face.tint} />
            )}
            {holder}
          </span>
        ))
      }
      onBack={onBack}
      surface="work-task-detail"
      tab={tab}
      title={work?.title ?? row.title}
    >
      <BoardTaskQuestion
        act={row.act}
        asker={asker ?? "A Mate"}
        asks={row.asks}
        question={row.question}
      />
      {row.status === "failed" && row.why !== null ? <Failure cause={row.why} size="line" /> : null}
      <TaskPanelBody board={board} foldHistory row={row} rows={rows} />
    </WorkDetailFrame>
  );
}
