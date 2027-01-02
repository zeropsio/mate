import { memo, use } from "react";
import { ConversationWatchContext } from "~/components/chat/conversationWatch";
import { useStartAnswer } from "./useStartAnswer";
import { StartAsk } from "../ask/StartAsk";
import { TimelineRowCtx } from "./timelineContext";
import { ZeropsOperationCard } from "../zerops/ZeropsOperationCard";
import { ProposalCardContainer } from "../zerops/proposal/ProposalCardContainer";
import { GithubSendAskCardContainer } from "../zerops/githubSend/GithubSendAskCardContainer";
import { MirrorAskCardContainer } from "../zerops/mirror/MirrorAskCardContainer";
import { CrewNotTakenLine } from "../zerops/crew/CrewNotTakenLine";
import { BoardAskCardContainer } from "../zerops/board/BoardAskCardContainer";
import { OriginAskCardContainer } from "../zerops/origin/OriginAskCardContainer";
import { VaultRequestCardContainer } from "../zerops/vault/VaultAskContainer";
import { vaultAskOf } from "../zerops/vault/vaultRequest.logic";
import { useOperationCard } from "../zerops/operation/useOperationCard";
import type { AskRow, MessagesTimelineRow as TimelineRow } from "./timelineRows/row";

/** One `ZeropsOperation` card, anchored at the transcript position the reducer gave it. */
export const OperationTimelineRow = memo(function OperationTimelineRow({
  row,
}: {
  row: Extract<TimelineRow, { kind: "operation" }>;
}) {
  const ctx = use(TimelineRowCtx);
  const regions = useOperationCard(
    row.operation,
    ctx.activeThreadEnvironmentId,
    undefined,
    true,
    ctx.threadRef?.threadId ?? null,
  );
  const card = (
    <ZeropsOperationCard operation={row.operation} threadRef={ctx.threadRef} {...regions} />
  );
  return (
    <div className="min-w-0 px-1 py-0.5">
      {/* A request for a vault value is the person's to answer: its card is the ask. */}
      {vaultAskOf(row.operation) === null ? (
        card
      ) : (
        <VaultRequestCardContainer
          environmentId={ctx.activeThreadEnvironmentId}
          fallback={card}
          operation={row.operation}
          threadRef={ctx.threadRef}
        />
      )}
    </div>
  );
});

/**
 * What the Mate asked the person for, after its run: its card under the answer, where it stays.
 * Without the engine's record of a value's ask (older history), the run's own line is all it
 * shows: no frame here.
 */
export const AskTimelineRow = memo(function AskTimelineRow({ row }: { row: AskRow }) {
  return (
    <div className="min-w-0 py-0.5 empty:hidden">
      <AskOfRow row={row} />
    </div>
  );
});

/**
 * The ask a row stands for, each by its kind's container: one card through its life, waiting on the
 * person and once answered, put off or replaced.
 */
function AskOfRow({ row }: { row: AskRow }) {
  const ctx = use(TimelineRowCtx);
  switch (row.kind) {
    case "vault-request":
      return (
        <VaultRequestCardContainer
          environmentId={ctx.activeThreadEnvironmentId}
          fallback={null}
          operation={row.operation}
          threadRef={ctx.threadRef}
        />
      );
    case "origin-request":
      return (
        <OriginAskCardContainer
          environmentId={ctx.activeThreadEnvironmentId}
          requestIds={row.requestIds}
          threadRef={ctx.threadRef}
        />
      );
    case "mirror-request":
      return (
        <MirrorAskCardContainer
          environmentId={ctx.activeThreadEnvironmentId}
          requestId={row.requestId}
          threadRef={ctx.threadRef}
        />
      );
    case "github-send-request":
      return (
        <GithubSendAskCardContainer
          environmentId={ctx.activeThreadEnvironmentId}
          requestId={row.requestId}
          threadRef={ctx.threadRef}
        />
      );
    case "start-request":
      return ctx.startAsk === undefined ? null : (
        <StartRequestAsk
          ask={row.ask}
          mateName={ctx.speaker.name}
          reading={ctx.startAsk}
          threadRef={ctx.threadRef}
        />
      );
    case "board-request": {
      const { threadRef } = ctx;
      // Taken into this conversation's Mate, its card is the task's head here (`taskAskHeads`).
      const head =
        row.task === undefined || threadRef === null
          ? undefined
          : {
              conversationId: threadRef.threadId,
              environmentId: threadRef.environmentId,
              task: row.task.source,
              taskId: row.task.taskId,
            };
      return (
        <BoardAskCardContainer
          crewCard={row.crewCard === true}
          environmentId={ctx.activeThreadEnvironmentId}
          head={head}
          notTaken={
            row.task?.crewRefused === undefined || threadRef === null ? undefined : (
              <CrewNotTakenLine
                mateName={ctx.speaker.name}
                refused={row.task.crewRefused}
                threadRef={threadRef}
              />
            )
          }
          requestId={row.requestId}
          threadRef={threadRef}
        />
      );
    }
    case "proposal":
      return (
        <ProposalCardContainer
          driver={ctx.driver ?? null}
          environmentId={ctx.activeThreadEnvironmentId}
          operation={row.operation}
          threadId={ctx.threadRef?.threadId ?? null}
        />
      );
  }
}

/** Which version the Mate asked to start new work from, as this conversation reads it. */
function StartRequestAsk(start: Omit<Parameters<typeof useStartAnswer>[0], "watching">) {
  return <StartAsk {...useStartAnswer({ ...start, watching: use(ConversationWatchContext) })} />;
}
