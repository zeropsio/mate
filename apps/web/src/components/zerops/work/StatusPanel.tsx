import { openChatWork } from "~/zerops/chatWorkLocation";
import type { AppWorkRead, AppWorkRow } from "@t3tools/client-runtime/data";
import { STRANDED_TAKE_WORDS, WORK_STATE_WORDS } from "@t3tools/client-runtime/zerops";
import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import { Link, useRouter } from "@tanstack/react-router";
import { ArrowUpRightIcon } from "lucide-react";
import { Fragment, useState, type ReactNode } from "react";

import { Button, InlineButton } from "~/components/ui/button";
import { Collapsible, CollapsiblePanel } from "~/components/ui/collapsible";
import { Text } from "~/components/ui/text";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import type { WorkPageTarget, WorkSelection } from "~/rightPanelStore";
import { useChangeReviewPress } from "~/zerops/changeActs";
import type { ZeropsMateIdentity } from "~/zerops/mateIdentities";
import { projectBoardLocation } from "~/zerops/projectBoardLocation";
import { useChangePlacement } from "~/zerops/projectFlows";
import { useAppWork } from "~/zerops/useAppWork";
import { useHqAppDetail } from "~/zerops/useHqAppDetail";
import { useHqPersonNames } from "~/zerops/useZeropsMateOwners";
import { useWorkReceipt, type WorkReceipt } from "~/zerops/workReceipts";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";

import { AskAct } from "../AskAct";
import type { BoardView } from "../projectAutomation/boardView";
import { faceOfRow, holderName, TakePress, VerbPress } from "../projectAutomation/BoardList";
import { useAppBoard } from "../projectAutomation/ProjectAutomation";
import { boardQueueWords, taskVerbs, type BoardRow } from "../projectAutomation/taskBoard.logic";
import { boardRows } from "../projectAutomation/boardView";
import { useChangeReviewMetadata } from "../review/reviewReads";
import { useChangeWorkRecovery, useTaskWorkRecovery } from "./useWorkRecovery";
import { workDisconnectedStanding } from "./workActivity.logic";
import { useChangeWorkBarPress, WorkBarPressButton } from "./WorkBar";
import {
  conversationWork,
  workRowLine,
  workStatusGroups,
  workStatusWindow,
  workView,
  type WorkRowLineModel,
} from "./work.logic";
import { changeWorkBar, workRecoveryPress, type ChangeWorkBarInput } from "./workBar.logic";
import { WorkBatchHeadPress, WorkBatchHost, type OpenWorkBatch } from "./WorkBatchStep";
import { workBatchOffer } from "./workBatch.logic";
import { WorkGroupHead } from "./WorkGroupHead";
import { WorkRow } from "./WorkRow";

type Mate = Pick<ZeropsMateIdentity, "name" | "tint" | "shape">;

interface StatusTarget {
  readonly groupId: string;
  readonly mate: Mate;
  readonly mateProjectId: string;
  readonly threadRef: ScopedThreadRef;
}

export function StatusPanel({
  lastMessageAt,
  ...target
}: StatusTarget & {
  readonly lastMessageAt?: string | undefined;
}) {
  const router = useRouter();
  const read = useAppWork(target.groupId);
  const view = workView(read, target.mateProjectId);
  const receipt = useWorkReceipt(
    { ...target, conversationId: target.threadRef.threadId },
    lastMessageAt,
  );
  const empty = view.rows.length === 0 && view.release === undefined;
  const hasTasks = view.rows.some(
    (row) => row.task !== null && (row.change === null || row.state === "notStarted"),
  );
  return (
    <>
      <WorkBatchHost
        back="Your work"
        onOpenWork={({ appId, repo, number }) =>
          openChatWork(router, target.threadRef, {
            groupId: appId,
            work: { repository: repo, number },
          })
        }
      >
        {(onBatch) =>
          empty ? null : hasTasks ? (
            <StatusWithTasks {...target} onBatch={onBatch} read={read} />
          ) : (
            <StatusReading {...target} onBatch={onBatch} read={read} view={view} />
          )
        }
      </WorkBatchHost>
      {receipt === undefined ? null : (
        <WorkReceiptLine groupId={target.groupId} receipt={receipt} />
      )}
    </>
  );
}

export function WorkReceiptLine({
  groupId,
  receipt,
}: {
  readonly groupId: string;
  readonly receipt: WorkReceipt;
}) {
  return (
    <div className="min-w-0 border-b border-rule px-4 py-1.5" role="status">
      <Text className="wrap-anywhere" data-slot="work-receipt" variant="meta">
        {receipt.kind === "dropped"
          ? `Dropped “${receipt.title}” · Undo isn’t possible · `
          : `Removed “${receipt.title}” · it’s in `}
        <InlineButton render={<Link {...projectBoardLocation(groupId)} />}>
          {receipt.kind === "dropped" ? (
            <>
              Board <ArrowUpRightIcon aria-hidden="true" />
            </>
          ) : (
            "Board › Done"
          )}
        </InlineButton>
      </Text>
    </div>
  );
}

interface StatusReadingTarget extends StatusTarget {
  readonly read: AppWorkRead;
  readonly onBatch: (batch: OpenWorkBatch) => void;
}

function StatusWithTasks({ read, ...target }: StatusReadingTarget) {
  const { board } = useAppBoard(target.groupId);
  const tasks = boardRows(board);
  const view = workView(read, target.mateProjectId, {
    queuedHere: (task) =>
      tasks.get(task)?.origin.conversation?.conversationId === target.threadRef.threadId,
    stranded: board.verbs?.strandedOf,
  });
  return <StatusReading {...target} board={board} read={read} tasks={tasks} view={view} />;
}

function StatusReading({
  groupId,
  mate,
  mateProjectId,
  onBatch,
  threadRef,
  board,
  read,
  tasks,
  view,
}: StatusReadingTarget & {
  readonly board?: BoardView;
  readonly tasks?: ReadonlyMap<string, BoardRow>;
  readonly view: ReturnType<typeof workView>;
}) {
  const router = useRouter();
  const changes = useHqAppDetail(groupId).changes;
  const placement = useChangePlacement(groupId, mateProjectId);
  const session = useZeropsSessionOptional();
  const person = useHqPersonNames(session?.activeOrganization?.id);
  const reader = { mateName: mate.name, userId: session?.user?.id, person };
  const bound = conversationWork(read, mateProjectId, threadRef.threadId);
  const open = (target: WorkPageTarget) => openChatWork(router, threadRef, target);

  return (
    <StatusPanelView
      groupId={groupId}
      mate={mate}
      onBatch={onBatch}
      openRelease={() => open({ groupId, mergedStep: "release" })}
      stale={read.unavailable || read.reconnecting}
      view={view}
    >
      {(row) => {
        const { change, task } = row;
        const work: WorkSelection | undefined =
          change !== null
            ? { repository: change.repo, number: change.number }
            : task === null
              ? undefined
              : { taskId: task };
        const openDetail = work === undefined ? undefined : () => open({ groupId, work });
        const taskRow = task === null ? undefined : tasks?.get(task);
        const stranded = task !== null && board?.verbs?.strandedOf(task) === true;
        const published = changes?.find(
          ({ repo, number }) => repo === change?.repo && number === change?.number,
        );
        const input = {
          reader,
          placement,
          row,
          change: published,
        };
        // The detail uses the same read and receipt for its first offer.
        const hasPress =
          row.ask !== null ||
          workRecoveryPress(row.failed[0], mate.name) !== undefined ||
          (published !== undefined &&
            changeWorkBar({ ...input, change: published }).primary !== undefined);
        return (
          <WorkRow
            action={
              change !== null && hasPress ? (
                <StatusChangePress
                  environmentId={threadRef.environmentId}
                  groupId={groupId}
                  input={input}
                  target={change}
                />
              ) : change === null &&
                board !== undefined &&
                taskRow !== undefined &&
                openDetail !== undefined ? (
                <StatusTaskPress
                  board={board}
                  openDetail={openDetail}
                  row={taskRow}
                  stranded={stranded}
                  work={row}
                />
              ) : null
            }
            compact
            current={row.key === bound?.key}
            line={statusLine(row, taskRow, stranded, mate.name, published)}
            mate={mate}
            number={change === null ? undefined : `#${change.number}`}
            onOpen={openDetail}
            title={row.title}
          />
        );
      }}
    </StatusPanelView>
  );
}

function statusLine(
  row: AppWorkRow,
  task: BoardRow | undefined,
  stranded: boolean,
  mate: string,
  change: ChangeWorkBarInput["change"] | undefined,
): WorkRowLineModel {
  const { words, time, activity } = workRowLine(row);
  if (stranded) return { activity: { words: STRANDED_TAKE_WORDS, tone: "failed" } };
  const disconnected = change === undefined ? undefined : workDisconnectedStanding(change);
  if (disconnected !== undefined) return { words: disconnected.words, time };
  const queue = task === undefined ? null : boardQueueWords(task, mate);
  if (queue === null) return { words, time, activity };
  return {
    words: row.state === "notStarted" ? `${WORK_STATE_WORDS.notStarted} · ${queue}` : queue,
    time,
  };
}

function StatusChangePress({
  environmentId,
  groupId,
  input,
  target,
}: {
  readonly environmentId: EnvironmentId;
  readonly groupId: string;
  readonly input: Omit<ChangeWorkBarInput, "change"> & {
    readonly change: ChangeWorkBarInput["change"] | undefined;
  };
  readonly target: NonNullable<AppWorkRow["change"]>;
}) {
  const { read, readAgain } = useChangeReviewMetadata({ appId: groupId, ...target });
  const operation = useChangeReviewPress(read, readAgain, groupId);
  const change = read.kind === "read" ? read.detail.change : input.change;
  const recover = useChangeWorkRecovery(
    read.kind === "gone" ? undefined : change,
    input.row,
    environmentId,
  );
  const press = useChangeWorkBarPress((intent) => {
    if (intent.kind === "retry") void operation.retry?.();
    else void operation.press(intent.action);
  }, recover);
  if (read.kind === "gone" || change === undefined) return null;
  const { primary, pending } = changeWorkBar({
    ...input,
    blocked: operation.blocked,
    canRecover: recover !== undefined,
    change,
    request: operation.request,
  });
  const control =
    operation.reread !== undefined ? (
      <Button onClick={operation.reread} size="xs" variant="secondary">
        Read again
      </Button>
    ) : primary === undefined ? null : (
      <WorkBarPressButton busy={pending === primary.id} onPress={press} press={primary} size="xs" />
    );
  if (operation.reason === undefined) return control;
  return (
    <span className="flex items-center gap-2">
      <Text className="max-w-24" role="status" truncate variant="error">
        {operation.reason}
      </Text>
      {control}
    </span>
  );
}

function StatusTaskPress({
  board,
  openDetail,
  row,
  stranded,
  work,
}: {
  readonly board: BoardView;
  readonly openDetail: () => void;
  readonly row: BoardRow;
  readonly stranded: boolean;
  readonly work: AppWorkRow;
}) {
  const { verbs } = board;
  const { press: recovery } = useTaskWorkRecovery(
    row,
    work,
    holderName(row, faceOfRow(row, board)),
  );
  if (recovery !== undefined)
    return (
      <Button onClick={recovery.action} size="xs">
        {recovery.label}
      </Button>
    );
  const act = row.act;
  if (act?.kind === "conversation") return <AskAct act={act} variant="primary" />;
  if (act?.kind === "answer")
    return (
      <Button onClick={openDetail} size="xs">
        Answer
      </Button>
    );
  if (verbs === undefined) return null;
  const press = verbs.pressOf(row.id);
  const { primary } = taskVerbs({ row, offer: verbs.offerOf(row.id), press, stranded });
  if (primary === "take")
    return <TakePress label="Take it" row={row} size="xs" variant="primary" verbs={verbs} />;
  return primary === "open" ? (
    <VerbPress board={board} row={row} size="xs" variant="primary" verb="open" verbs={verbs} />
  ) : null;
}

export function StatusPanelView({
  children,
  view,
  groupId,
  mate,
  onBatch,
  openRelease,
  stale,
}: {
  readonly children: (row: AppWorkRow) => ReactNode;
  readonly view: ReturnType<typeof workView>;
  readonly groupId: string;
  readonly mate: Mate;
  readonly onBatch: (batch: OpenWorkBatch) => void;
  readonly openRelease: () => void;
  readonly stale?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const narrow = useMediaQuery("max-sm");
  const { rows, making, checked, notStarted, waiting, release } = view;
  if (rows.length === 0 && release === undefined) return null;
  const window = workStatusWindow(view, narrow);
  const grouped = expanded || window.more === undefined;
  const waits = waiting.size;
  const counts = [
    making > 0 ? `Working on ${making}` : null,
    checked > 0 ? `Checked ${checked}` : null,
    making + checked === 0 && notStarted > 0 ? `Not started ${notStarted}` : null,
    waits > 0 ? `${waits} ${waits === 1 ? "waits" : "wait"} for you` : null,
    stale === true ? "not up to date" : null,
  ].filter(Boolean);
  return (
    <section
      aria-label={`Your work with ${mate.name}`}
      className="min-w-0 border-b border-rule px-2 py-1.5"
      data-slot="work-status-panel"
    >
      <div className="flex flex-wrap items-baseline gap-x-1.5 px-2 pb-1">
        <Text render={<h2 />} variant="meta" className="font-medium text-foreground">
          Your work with {mate.name}
        </Text>
        {counts.length === 0 ? null : <Text variant="meta">· {counts.join(" · ")}</Text>}
        <InlineButton className="ms-auto" render={<Link {...projectBoardLocation(groupId)} />}>
          Board <ArrowUpRightIcon aria-hidden="true" />
        </InlineButton>
      </div>
      <div className={expanded ? "max-h-[40dvh] overflow-y-auto" : undefined}>
        {grouped
          ? workStatusGroups(rows).map((group) => {
              if (group.kind === "row")
                return <Fragment key={group.row.key}>{children(group.row)}</Fragment>;
              const offer =
                group.action === undefined ? undefined : workBatchOffer(group.action, group.rows);
              return (
                <Collapsible defaultOpen key={group.label}>
                  <WorkGroupHead
                    action={<WorkBatchHeadPress offer={offer} onOpen={onBatch} />}
                    count={group.rows.length}
                    group={{ key: group.label, label: group.label, fold: "open" }}
                    nested
                  />
                  <CollapsiblePanel>
                    {group.rows.map((row) => (
                      <Fragment key={row.key}>{children(row)}</Fragment>
                    ))}
                  </CollapsiblePanel>
                </Collapsible>
              );
            })
          : window.rows.map((row) => <Fragment key={row.key}>{children(row)}</Fragment>)}
      </div>
      {window.more !== undefined ? (
        <Button
          aria-expanded={expanded}
          className="ms-2"
          onClick={() => setExpanded(!expanded)}
          size="xs"
          variant="ghost-muted"
        >
          {expanded ? "Show fewer" : window.more}
        </Button>
      ) : null}
      {release === undefined ? null : (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 border-t border-rule px-2 py-1">
          <Text truncate variant="meta">
            Release {release.tag} · {release.count} merged {release.count === 1 ? "work" : "works"}
          </Text>
          <Button onClick={openRelease} size="xs" variant="primary">
            Review release
          </Button>
        </div>
      )}
    </section>
  );
}
