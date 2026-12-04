import { useAtomValue } from "@effect/atom-react";
import { Link, useRouter } from "@tanstack/react-router";
import type { AppWorkRead } from "@t3tools/client-runtime/data";
import { productionProjectOf } from "@t3tools/client-runtime/zerops";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { ArrowUpRightIcon, ChevronRightIcon, XIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button, InlineButton } from "~/components/ui/button";
import { Collapsible, CollapsiblePanel } from "~/components/ui/collapsible";
import { Text } from "~/components/ui/text";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import type { WorkPageTarget } from "~/rightPanelStore";
import { openChatWork } from "~/zerops/chatWorkLocation";
import type { ZeropsMateIdentity } from "~/zerops/mateIdentities";
import { projectBoardLocation } from "~/zerops/projectBoardLocation";
import { useChangePlacement, useCompactProjectFlows } from "~/zerops/projectFlows";
import { putLiveAddress, putLiveOf } from "~/zerops/putLive.logic";
import { useAppWork } from "~/zerops/useAppWork";
import { strandedTakesAtom } from "~/zerops/useBoardTasks";
import { applicationOperationAtom } from "~/zerops/useEnvironmentOperation";
import { useHqAppDetailHold } from "~/zerops/useHqAppDetail";
import { usePlaceAddresses } from "~/zerops/usePlaceAddresses";
import { useAppTaskSource } from "~/zerops/useTaskSourceSettings";
import { useHqPersonNames } from "~/zerops/useZeropsMateOwners";
import { useWorkReceipt, type WorkReceipt } from "~/zerops/workReceipts";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";

import {
  conversationWork,
  workReleaseFacts,
  workRowLine,
  workStatusGroups,
  workStatusLiveReceipt,
  workStatusReceipt,
  workStatusSelection,
  workStatusWindow,
  workView,
  type WorkStatusRow,
} from "./work.logic";
import { workBatchOffer } from "./workBatch.logic";
import { WorkBatchHeadPress, WorkBatchHost } from "./WorkBatchStep";
import { WorkDetailFrame } from "./WorkDetailFrame";
import { WorkGroupHead } from "./WorkGroupHead";
import { WorkRow } from "./WorkRow";

export type WorkStatusMate = Pick<ZeropsMateIdentity, "name" | "tint" | "shape">;

interface StatusTarget {
  readonly groupId: string;
  readonly mate: WorkStatusMate;
  readonly mateProjectId: string;
  readonly threadRef: ScopedThreadRef;
}

type StatusView = ReturnType<typeof workView>;
type OpenStatusRow = (row: WorkStatusRow) => void;

export function StatusPanel({
  lastMessageAt,
  ...target
}: StatusTarget & { readonly lastMessageAt?: string | undefined }) {
  const router = useRouter();
  const open = (next: WorkPageTarget) => openChatWork(router, target.threadRef, next);
  return (
    <ConversationWorkStatus {...target}>
      {(view, read) => (
        <>
          <StatusPanelView
            current={conversationWork(read, target.mateProjectId, target.threadRef.threadId)?.key}
            mate={target.mate}
            onOpen={(row) => openStatusRow(target.groupId, row, open)}
            onOpenList={() => open({ groupId: target.groupId, list: true })}
            stale={read.unavailable || read.reconnecting}
            view={view}
          />
          <StatusReceipt
            groupId={target.groupId}
            lastMessageAt={lastMessageAt}
            mateProjectId={target.mateProjectId}
            onOpen={(row) => openStatusRow(target.groupId, row, open)}
            read={read}
            threadRef={target.threadRef}
            view={view}
          />
        </>
      )}
    </ConversationWorkStatus>
  );
}

function StatusReceipt({
  groupId,
  lastMessageAt,
  mateProjectId,
  onOpen,
  read,
  threadRef,
  view,
}: Pick<StatusTarget, "groupId" | "mateProjectId" | "threadRef"> & {
  readonly lastMessageAt: string | undefined;
  readonly onOpen: OpenStatusRow;
  readonly read: AppWorkRead;
  readonly view: StatusView;
}) {
  const { receipt, dismiss, dismissedLiveAt, dismissLive } = useWorkReceipt(
    { groupId, mateProjectId, conversationId: threadRef.threadId },
    lastMessageAt,
  );
  const pressed = workStatusReceipt(view, receipt);
  const live = workStatusLiveReceipt(read, view, lastMessageAt);
  const { environments } = useChangePlacement(live === undefined ? undefined : groupId);
  const address = putLiveAddress(usePlaceAddresses(productionProjectOf(environments ?? [])));
  if (
    live !== undefined &&
    live.at !== dismissedLiveAt &&
    (pressed === undefined || Date.parse(live.at) >= (receipt?.at ?? 0))
  ) {
    return (
      <WorkReceiptLine
        groupId={groupId}
        onDismiss={() => dismissLive(live.at)}
        receipt={{
          kind: "live",
          title: `${live.count} ${live.count === 1 ? "work" : "works"} live in ${live.tag}`,
          url: address?.url,
        }}
      />
    );
  }
  if (pressed === undefined) return null;
  const { row } = pressed;
  return (
    <WorkReceiptLine
      groupId={groupId}
      onDismiss={dismiss}
      onOpen={row === undefined ? undefined : () => onOpen(row)}
      receipt={pressed.receipt}
      word={row?.step.word}
    />
  );
}

export function WorkReceiptLine({
  groupId,
  onDismiss,
  onOpen,
  receipt,
  word,
}: {
  readonly groupId: string;
  readonly onDismiss?: (() => void) | undefined;
  readonly onOpen?: (() => void) | undefined;
  readonly receipt: WorkReceipt;
  readonly word?: string | undefined;
}) {
  return (
    <div
      className="flex min-w-0 items-center gap-1.5 border-b border-rule px-4 py-1.5"
      role="status"
    >
      <Text className="flex-1 wrap-anywhere" data-slot="work-receipt" variant="meta">
        {receipt.kind === "live" ? (
          <>
            {receipt.title}
            {receipt.url === undefined ? null : (
              <>
                {" · "}
                <InlineButton render={<a href={receipt.url} rel="noreferrer" target="_blank" />}>
                  Open <ArrowUpRightIcon aria-hidden="true" />
                </InlineButton>
              </>
            )}
          </>
        ) : receipt.kind === "changed" ? (
          <InlineButton onClick={onOpen}>
            {receipt.title} · {word}
          </InlineButton>
        ) : receipt.kind === "dropped" ? (
          `Dropped “${receipt.title}” · Undo isn’t possible · `
        ) : (
          `Removed “${receipt.title}” · it’s in `
        )}
        {receipt.kind === "live" ? null : (
          <>
            {" "}
            <InlineButton render={<Link {...projectBoardLocation(groupId)} />}>
              {receipt.kind === "removed" ? (
                "Board › Done"
              ) : (
                <>
                  Board <ArrowUpRightIcon aria-hidden="true" />
                </>
              )}
            </InlineButton>
          </>
        )}
      </Text>
      {onDismiss === undefined ? null : (
        <Button
          aria-label="Dismiss receipt"
          onClick={onDismiss}
          size="icon-xs"
          variant="ghost-muted"
        >
          <XIcon aria-hidden="true" />
        </Button>
      )}
    </div>
  );
}

type StatusReader = StatusTarget & {
  readonly children: (view: StatusView, read: AppWorkRead) => ReactNode;
};

/** The composer and the right-panel step read the same Mate's work. */
export function ConversationWorkStatus({
  children,
  groupId,
  mate,
  mateProjectId,
  threadRef,
}: StatusReader) {
  const read = useAppWork(groupId);
  const session = useZeropsSessionOptional();
  const userId = session?.user?.id;
  const person = useHqPersonNames(session?.activeOrganization?.id);
  const mateRows = [...read.rows.values()].filter((row) => row.mate === mateProjectId);
  const hasTasks = mateRows.some((row) => row.task !== null);
  const tasks = useAppTaskSource("hqAppTasks", hasTasks ? groupId : null).read.setting;
  const byId = new Map(tasks.state === "known" ? tasks.held.map((task) => [task.id, task]) : []);
  const stranded = useAtomValue(strandedTakesAtom);
  const hasRelease = mateRows.some((row) => row.state === "merged");
  useHqAppDetailHold(!hasRelease && mateRows.some((row) => row.change !== null) ? [groupId] : []);
  const { flows } = useCompactProjectFlows(hasRelease ? [groupId] : []);
  const flow = flows.get(groupId);
  const setup = putLiveOf(useAtomValue(applicationOperationAtom(groupId)));

  const view = workView(read, mateProjectId, {
    reader: { mateName: mate.name, userId, person },
    taskFacts: (taskId) => {
      const task = byId.get(taskId);
      const source = task?.source;
      return {
        queuedHere:
          source?.kind === "conversation" &&
          source.mateProjectId === mateProjectId &&
          source.conversationId === threadRef.threadId,
        position: task?.position,
        stranded: stranded.some(
          (take) => take.taskId === taskId && take.mateProjectId === mateProjectId,
        ),
      };
    },
    app: { ...read, ...workReleaseFacts(flow, read.answer, setup, userId, person) },
  });
  return children(view, read);
}

export function openStatusRow(
  groupId: string,
  item: WorkStatusRow,
  open: (target: WorkPageTarget) => void,
  fromList?: true,
) {
  const origin = fromList === true ? { fromList } : {};
  if (item.kind === "release") {
    open({ groupId, mergedStep: item.destination, ...origin });
  } else {
    const work = workStatusSelection(item.row);
    if (work !== undefined) open({ groupId, work, ...origin });
  }
}

function StatusRow({
  current,
  item,
  mate,
  onOpen,
}: {
  readonly current?: string | undefined;
  readonly item: WorkStatusRow;
  readonly mate: WorkStatusMate;
  readonly onOpen: OpenStatusRow;
}) {
  if (item.kind === "release") {
    const release = item.tag === undefined ? "Release" : `Release ${item.tag}`;
    return (
      <WorkRow
        compact
        line={
          item.step.tone === "quiet"
            ? { words: item.step.word }
            : { activity: { words: item.step.word, tone: item.step.tone } }
        }
        onOpen={() => onOpen(item)}
        title={`${release} · ${item.count} merged ${item.count === 1 ? "work" : "works"}`}
      />
    );
  }
  const { row, step } = item;
  return (
    <WorkRow
      compact
      current={row.key === current}
      line={workRowLine(row, { step })}
      mate={mate}
      number={row.change === null ? undefined : `#${row.change.number}`}
      onOpen={() => onOpen(item)}
      title={row.title}
    />
  );
}

export function StatusPanelView({
  current,
  mate,
  onOpen,
  onOpenList,
  stale,
  view,
}: {
  readonly current?: string | undefined;
  readonly mate: WorkStatusMate;
  readonly onOpen: OpenStatusRow;
  readonly onOpenList: () => void;
  readonly stale?: boolean;
  readonly view: Pick<StatusView, "rows" | "waiting">;
}) {
  const narrow = useMediaQuery("max-sm");
  const { rows, more, moreWaiting } = workStatusWindow(view, narrow);
  if (rows.length === 0) return null;
  return (
    <section
      aria-label={`Your work with ${mate.name}`}
      className="min-w-0 border-b border-rule px-2 py-1.5"
      data-slot="work-status-panel"
    >
      <div className="flex flex-wrap items-baseline gap-x-1.5 px-2 pb-1">
        <h2 className="min-w-0">
          <InlineButton onClick={onOpenList}>
            Your work with {mate.name} <ChevronRightIcon aria-hidden="true" />
          </InlineButton>
        </h2>
        {stale === true ? <Text variant="meta">· not up to date</Text> : null}
      </div>
      {rows.map((item) => (
        <StatusRow current={current} item={item} key={item.key} mate={mate} onOpen={onOpen} />
      ))}
      {more === 0 ? null : (
        <Button className="ms-2" onClick={onOpenList} size="xs" variant="ghost-muted">
          {narrow ? `+${more} more` : `Show ${more} more`}
          {moreWaiting === more
            ? " waiting for you"
            : moreWaiting === 0
              ? null
              : ` · ${moreWaiting} waiting for you`}
        </Button>
      )}
    </section>
  );
}

export function WorkStatusList({
  groupId,
  mate,
  onClose,
  onOpen,
  rows,
}: {
  readonly groupId: string;
  readonly mate: WorkStatusMate;
  readonly onClose: () => void;
  readonly onOpen: (target: WorkPageTarget) => void;
  readonly rows: ReadonlyArray<WorkStatusRow>;
}) {
  const title = `Your work with ${mate.name}`;
  function open(item: WorkStatusRow) {
    openStatusRow(groupId, item, onOpen, true);
  }
  return (
    <WorkBatchHost
      back={title}
      onOpenWork={({ appId, repo, number }) =>
        onOpen({ groupId: appId, work: { repository: repo, number }, fromList: true })
      }
    >
      {(onBatch) => (
        <WorkDetailFrame
          actions={
            <InlineButton render={<Link {...projectBoardLocation(groupId)} />}>
              Board <ArrowUpRightIcon aria-hidden="true" />
            </InlineButton>
          }
          onBack={onClose}
          surface="work-status-list"
          title={title}
        >
          <div className="grid gap-1">
            {rows.length === 0 ? <Text variant="meta">No work to show</Text> : null}
            {workStatusGroups(rows).map((group) => {
              if (group.kind === "row")
                return <StatusRow item={group.row} key={group.row.key} mate={mate} onOpen={open} />;
              const offer =
                group.action === undefined
                  ? undefined
                  : workBatchOffer(group.action, group.batchRows);
              return (
                <Collapsible defaultOpen key={group.key}>
                  <WorkGroupHead
                    action={<WorkBatchHeadPress offer={offer} onOpen={onBatch} />}
                    count={group.rows.length}
                    group={{ key: group.key, label: group.label, fold: "open" }}
                    nested
                  />
                  <CollapsiblePanel>
                    {group.rows.map((item) => (
                      <StatusRow item={item} key={item.key} mate={mate} onOpen={open} />
                    ))}
                  </CollapsiblePanel>
                </Collapsible>
              );
            })}
          </div>
        </WorkDetailFrame>
      )}
    </WorkBatchHost>
  );
}
