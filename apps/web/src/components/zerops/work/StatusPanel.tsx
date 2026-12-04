import { useAtomValue } from "@effect/atom-react";
import { useRouter } from "@tanstack/react-router";
import type { AppWorkRead } from "@t3tools/client-runtime/data";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { productionProjectOf, WORK_PRESS_WORDS } from "@t3tools/client-runtime/zerops";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { ArrowUpRightIcon, XIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button, InlineButton } from "~/components/ui/button";
import { Collapsible, CollapsiblePanel } from "~/components/ui/collapsible";
import { Text } from "~/components/ui/text";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import type { WorkPageTarget } from "~/rightPanelStore";
import { openChatWork } from "~/zerops/chatWorkLocation";
import type { ZeropsMateIdentity } from "~/zerops/mateIdentities";
import { useChangePlacement, useCompactProjectFlows } from "~/zerops/projectFlows";
import { putLiveAddress, putLiveOf } from "~/zerops/putLive.logic";
import { REVIEW_ALL_LABEL } from "~/zerops/reviewQueue.logic";
import { useAppWork } from "~/zerops/useAppWork";
import { strandedTakesAtom } from "~/zerops/useBoardTasks";
import { applicationOperationAtom } from "~/zerops/useEnvironmentOperation";
import { useHqAppDetail } from "~/zerops/useHqAppDetail";
import { useMateConversationOffers } from "~/zerops/useMateReadOnly";
import { usePlaceAddresses } from "~/zerops/usePlaceAddresses";
import { useAppTaskSource } from "~/zerops/useTaskSourceSettings";
import { useHqPersonNames, useHqProjectPerson } from "~/zerops/useZeropsMateOwners";
import { useWorkReceipt, type WorkReceipt } from "~/zerops/workReceipts";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";

import { ChangeGlyph } from "../board/ChangeGlyph";
import { TaskGlyph } from "../board/TaskGlyph";
import { MateFace } from "../primitives";
import {
  conversationWork,
  workReleaseFacts,
  workStatusGroups,
  workStatusHeading,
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
            key={scopedThreadKey(target.threadRef)}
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
      onDismiss={dismiss}
      onOpen={row === undefined ? undefined : () => onOpen(row)}
      receipt={pressed.receipt}
      word={row?.step.word}
    />
  );
}

export function WorkReceiptLine({
  onDismiss,
  onOpen,
  receipt,
  word,
}: {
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
          `Dropped “${receipt.title}” · Undo isn’t possible`
        ) : (
          `Removed “${receipt.title}”`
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
  const hasChanges = mateRows.some((row) => row.change !== null);
  const hasRelease = mateRows.some((row) => row.state === "merged");
  const { changes } = useHqAppDetail(hasChanges || hasRelease ? groupId : null);
  const { flows } = useCompactProjectFlows(hasRelease ? [groupId] : []);
  const flow = flows.get(groupId);
  const setup = putLiveOf(useAtomValue(applicationOperationAtom(groupId)));
  const matePerson = useHqProjectPerson(mateProjectId);
  const { write } = useMateConversationOffers(threadRef.environmentId, matePerson?.entry);

  const view = workView(read, mateProjectId, {
    changes,
    reader: { mateName: mate.name, userId, person, canRecover: write },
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
  onOpen,
}: {
  readonly current?: string | undefined;
  readonly item: WorkStatusRow;
  readonly onOpen: OpenStatusRow;
}) {
  const { step } = item;
  if (item.kind === "release") {
    const release = item.tag === undefined ? "Release" : `Release ${item.tag}`;
    const count = `${item.count} merged ${item.count === 1 ? "work" : "works"}`;
    const running = step.tone === "busy";
    return (
      <WorkRow
        compact
        lead={<ChangeGlyph className={running ? "text-status-busy" : undefined} state="merged" />}
        meta={
          <StatusRowMeta
            next={
              running
                ? undefined
                : item.destination === "release"
                  ? WORK_PRESS_WORDS.review
                  : step.primary?.label
            }
            word={running ? step.word : count}
          />
        }
        onOpen={() => onOpen(item)}
        title={release}
      />
    );
  }
  const { row } = item;
  const attention = step.tone === "failed" || (step.cell === "C8" && step.tone !== "busy");
  const ink = attention
    ? "text-status-attention"
    : step.tone === "busy"
      ? "text-status-busy"
      : step.waits
        ? "text-foreground"
        : "text-muted-foreground";
  return (
    <WorkRow
      compact
      current={row.key === current}
      lead={
        row.change === null ? (
          <TaskGlyph className={ink} glyph={step.cell === "T1" ? "queued" : "held"} />
        ) : (
          <ChangeGlyph
            className={ink}
            state={row.state === "merged" || row.state === "live" ? "merged" : "open"}
          />
        )
      }
      meta={
        <StatusRowMeta
          attention={attention}
          next={step.primary?.label}
          number={row.change?.number}
          word={step.word}
        />
      }
      onOpen={() => onOpen(item)}
      title={row.title}
    />
  );
}

function StatusRowMeta({
  attention,
  next,
  number,
  word,
}: {
  readonly attention?: boolean;
  readonly next?: string | undefined;
  readonly number?: number | undefined;
  readonly word: string;
}) {
  return (
    <Text truncate variant="meta">
      <span className={attention === true ? "text-status-attention-text" : undefined}>
        {number === undefined ? null : `#${number} · `}
        {word}
        {next === undefined ? null : <span className="max-sm:hidden"> · {next}</span>}
      </span>
    </Text>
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
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(() => new Set());
  const narrow = useMediaQuery("max-sm");
  if (view.rows.length === 0) return null;
  const presented = view.rows.map(({ key, step }) => JSON.stringify([key, step.cell, step.waits]));
  if (presented.every((state) => dismissed.has(state))) return null;
  const { rows, more, moreWaiting } = workStatusWindow(view, narrow, current);
  return (
    <section
      aria-label={`Your work with ${mate.name}`}
      className="min-w-0 border-b border-rule pt-3 pe-2.5 pb-2 ps-3"
      data-slot="work-status-panel"
    >
      <div className="grid grid-cols-[32px_minmax(0,1fr)_auto_24px] items-center gap-x-2">
        <span className="justify-self-center">
          <MateFace
            shape={mate.shape}
            size={24}
            state={view.waiting.size > 0 ? "needs" : "idle"}
            tint={mate.tint}
          />
        </span>
        <Text render={<h2 />} truncate variant="heading">
          {workStatusHeading(view.rows, mate.name)}
          {stale === true ? <Text variant="meta"> · not up to date</Text> : null}
        </Text>
        <Button onClick={onOpenList} size="xs" variant="primary">
          {REVIEW_ALL_LABEL}
        </Button>
        <Button
          aria-label="Dismiss work banner"
          onClick={() => setDismissed(new Set(presented))}
          size="icon-xs"
          variant="ghost-muted"
        >
          <XIcon aria-hidden="true" />
        </Button>
      </div>
      <ul className="mt-1 grid list-none gap-0.5 p-0">
        {rows.map((item) => (
          <li key={item.key}>
            <StatusRow current={current} item={item} onOpen={onOpen} />
          </li>
        ))}
      </ul>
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
        <WorkDetailFrame onBack={onClose} surface="work-status-list" title={title}>
          <div className="grid gap-1">
            {rows.length === 0 ? <Text variant="meta">No work to show</Text> : null}
            {workStatusGroups(rows).map((group) => {
              if (group.kind === "row")
                return <StatusRow item={group.row} key={group.row.key} onOpen={open} />;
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
                      <StatusRow item={item} key={item.key} onOpen={open} />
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
