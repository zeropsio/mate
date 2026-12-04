import type { AppWorkRow } from "@t3tools/client-runtime/data";
import { workStep, type TaskWorkVerb } from "@t3tools/client-runtime/zerops/work/workStep";

import { Button, InlineButton } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { EmptyState } from "~/components/ui/empty";
import { Failure } from "~/components/ui/failure";
import { Loading } from "~/components/ui/loading";
import { PanelBar } from "~/components/ui/panel-bar";
import { Text } from "~/components/ui/text";
import { taskStatusWords } from "~/zerops/taskStatus";

import { queuePositionWords, taskHandoffWords, whose } from "../board/taskLife.logic";
import { BoardTaskQuestion } from "../board/BoardTaskRow";
import { MateFace } from "../primitives";
import { faceOfRow, holderName, TakePress, VerbPress } from "../projectAutomation/BoardList";
import type { BoardView } from "../projectAutomation/boardView";
import {
  brokenWords,
  TAKEN_TASK_PRESSES,
  taskVerbs,
  type BoardRow,
} from "../projectAutomation/taskBoard.logic";
import {
  TaskDetailSections,
  TaskDetailsMeta,
  TaskStopConfirmation,
  useTaskWordsEditor,
} from "./TaskDetailSections";
import { workActivity } from "./ActivityLine";
import { useTaskWorkRecovery } from "./useWorkRecovery";
import { WorkBar } from "./WorkBar";
import { WorkDetailFrame } from "./WorkDetailFrame";
import { WorkRowLine } from "./WorkRow";
import { workRowLine } from "./work.logic";
import { workBar, type WorkBarPress } from "./workBar.logic";

type TaskDetailProps = {
  readonly board: BoardView;
  readonly rows: ReadonlyMap<string, BoardRow>;
  readonly row: BoardRow | undefined;
  readonly work?: AppWorkRow | undefined;
  readonly onBack: () => void;
  readonly openInChat?: (() => void) | undefined;
};

export function WorkTaskDetail({ row, ...props }: TaskDetailProps) {
  return row === undefined ? (
    <MissingTaskDetail {...props} />
  ) : (
    <HeldTaskDetail row={row} {...props} />
  );
}

function MissingTaskDetail({ board, work, onBack }: Omit<TaskDetailProps, "row">) {
  const { read } = board;
  return (
    <WorkDetailFrame
      line={
        work === undefined ? undefined : <WorkRowLine {...workRowLine(work, { detail: true })} />
      }
      onBack={onBack}
      title={work?.title}
    >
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

function HeldTaskDetail({
  board,
  rows,
  row,
  work,
  onBack,
  openInChat,
}: Omit<TaskDetailProps, "row"> & { readonly row: BoardRow }) {
  const line =
    work === undefined ? undefined : <WorkRowLine {...workRowLine(work, { detail: true })} />;
  const face = faceOfRow(row, board);
  const mate = holderName(row, face);
  const { failure, press: recovery } = useTaskWorkRecovery(row, work, mate);
  const { verbs } = board;
  const editor = useTaskWordsEditor(row, verbs);
  const press = verbs?.pressOf(row.id) ?? { kind: "idle" };
  const can = taskVerbs({
    row,
    offer: verbs?.offerOf(row.id),
    press,
    stranded: verbs?.strandedOf(row.id) === true,
  });
  const asker = row.holder?.kind === "pool" ? (row.holder.name ?? mate) : mate;
  const holder = whose(row, mate);
  const origin = [row.origin.words, row.age].filter(Boolean).join(" · ");
  const need = row.broken[0];
  const taskOffers: Array<TaskWorkVerb> = [];
  if (can.primary === "take") taskOffers.push("take");
  if (can.primary === "open") taskOffers.push("send");
  if (can.primary === "drop") taskOffers.push("drop-need");
  if (can.primary === "review") taskOffers.push("review");
  if (can.done || can.primary === "done") taskOffers.push("done");
  if (can.release) taskOffers.push("put-back");
  if (can.stop) taskOffers.push("stop");
  if (can.remove !== undefined) taskOffers.push("remove");
  if (row.act?.kind === "answer" || row.act?.kind === "conversation") taskOffers.push("answer");
  if (need !== undefined && board.onPick !== undefined) taskOffers.push("open-need");
  const step =
    work === undefined
      ? undefined
      : workStep(
          {
            ...work,
            state: row.briefQueued ? "notStarted" : work.state,
            taskStanding: {
              offers: taskOffers,
              position: work.mate == null ? undefined : (row.position ?? undefined),
              reason: row.why ?? undefined,
              stranded: can.primary === "open",
              need:
                need?.title == null
                  ? undefined
                  : { title: need.title, ended: need.ended !== null && need.ended !== "failed" },
            },
          },
          {},
          {
            mateName: mate ?? "the Mate",
            person: () => undefined,
            canRecover: recovery !== undefined,
          },
        );
  const run = failure === undefined ? undefined : workActivity({ busy: [], failed: [failure] });
  const activity =
    run === undefined || step?.tone === "quiet"
      ? undefined
      : { ...run, words: step?.word ?? run.words };
  const taskStatus =
    row.lane === "notStarted"
      ? ["Not started", row.position === null ? null : queuePositionWords(row.position)]
          .filter(Boolean)
          .join(" · ")
      : row.briefQueued
        ? taskHandoffWords(mate)
        : (row.state ?? taskStatusWords(row.status, row.linkedStanding));
  const standing = step !== undefined && work?.state !== "ended" ? step.word : taskStatus;
  const presses: Array<WorkBarPress<() => void>> = [];
  if (recovery !== undefined && (step === undefined || step.primary?.id === "recover"))
    presses.push(recovery);
  if (step?.primary?.id === "open-need" && need !== undefined)
    presses.push({
      id: step.primary.id,
      label: step.primary.label,
      action: () => board.onPick?.(need.taskId),
    });
  const has = (id: TaskWorkVerb) => step === undefined || step.menu.some((item) => item.id === id);
  const { remove } = can;
  if (verbs !== undefined) {
    if ((can.done || can.primary === "done") && has("done"))
      presses.push({
        id: "done",
        label: TAKEN_TASK_PRESSES.done,
        inMenu: true,
        action: () => verbs.onDone(row.id),
      });
    if (can.release && has("put-back"))
      presses.push({
        id: "release",
        label: TAKEN_TASK_PRESSES.release,
        inMenu: true,
        action: () => verbs.onRelease(row.id),
      });
    if (can.stop && has("stop"))
      presses.push({
        id: "stop",
        label: "Stop this task",
        inMenu: true,
        destructive: true,
        action: () => verbs.onAsk(row.id),
      });
    if (remove !== undefined && has("remove"))
      presses.push({
        id: "remove",
        label: "Remove",
        inMenu: true,
        destructive: true,
        action: () => verbs.onStop(row.id, remove),
      });
  }
  const primaryControl = presses.some(({ inMenu }) => !inMenu) ? undefined : can.primary ===
      "take" && verbs !== undefined ? (
    step === undefined || step.primary?.id === "take" ? (
      <TakePress
        label={step?.primary?.label ?? "Take it"}
        row={row}
        size="sm"
        variant="primary"
        verbs={verbs}
      />
    ) : undefined
  ) : can.primary !== null && can.primary !== "done" && verbs !== undefined ? (
    <VerbPress board={board} row={row} variant="primary" verb={can.primary} verbs={verbs} />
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
            (press.kind === "idle" ? step?.tone : undefined) ??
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
      actions={editor.action}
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
      link={
        !can.conversation || openInChat === undefined ? null : (
          <InlineButton className="justify-self-end" onClick={openInChat}>
            Open in chat ›
          </InlineButton>
        )
      }
      surface="work-task-detail"
      title={work?.title ?? row.title}
      titleEditor={editor.title}
    >
      <TaskDetailsMeta board={board} row={row} />
      {step?.explain === undefined ? null : (
        <Text render={<p />} variant="description">
          {step.explain}
        </Text>
      )}
      <BoardTaskQuestion
        act={row.act}
        asker={asker ?? "A Mate"}
        asks={row.asks}
        question={row.question}
      />
      {row.status === "failed" && row.why !== null ? (
        <Failure cause={row.why} size="line" />
      ) : row.status === "stopped" && row.why !== null ? (
        <Text render={<p />} variant="description">
          {row.why}
        </Text>
      ) : row.broken.length > 0 ? (
        <Card size="sm" tone="attention" variant="wash">
          <Text render={<p />} variant="description">
            {brokenWords(row.broken)}. Drop the need and it goes on without it, or stop this task.
          </Text>
        </Card>
      ) : null}
      <TaskDetailSections board={board} briefEditor={editor.brief} row={row} rows={rows} />
    </WorkDetailFrame>
  );
}
