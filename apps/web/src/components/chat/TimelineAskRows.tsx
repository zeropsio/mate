import { memo, use, useMemo, useRef, useState } from "react";
import { ConversationWatchContext } from "~/components/chat/conversationWatch";
import { ApprovalRequestId, type StartAnswer } from "@t3tools/contracts";
import { threadEnvironment } from "~/state/threads";
import { useAtomCommand } from "~/state/use-atom-command";
import { formatShortTimestamp } from "~/timestampFormat";
import { StartAsk } from "../ask/StartAsk";
import { startAskResponse, startAskRows } from "../ask/startAsk.logic";
import { ProposedPlanCard } from "./ProposedPlanCard";
import { TimelineRowCtx } from "./timelineContext";
import { ZeropsOperationCard } from "../zerops/ZeropsOperationCard";
import { ProposalCardContainer } from "../zerops/proposal/ProposalCardContainer";
import { MirrorAskCardContainer } from "../zerops/mirror/MirrorAskCardContainer";
import { BoardAskCardContainer } from "../zerops/board/BoardAskCardContainer";
import { OriginAskCardContainer } from "../zerops/origin/OriginAskCardContainer";
import { VaultRequestCardContainer } from "../zerops/vault/VaultAskContainer";
import { vaultAskOf } from "../zerops/vault/vaultRequest.logic";
import { useOperationCard } from "../zerops/operation/useOperationCard";
import type { MessagesTimelineRow as TimelineRow } from "./MessagesTimeline.logic";

export function ProposedPlanTimelineRow({
  row,
}: {
  row: Extract<TimelineRow, { kind: "proposed-plan" }>;
}) {
  const ctx = use(TimelineRowCtx);

  return (
    <div className="min-w-0 py-0.5">
      <ProposedPlanCard
        planMarkdown={row.proposedPlan.planMarkdown}
        environmentId={ctx.activeThreadEnvironmentId}
        threadRef={ctx.threadRef ?? undefined}
        cwd={ctx.markdownCwd}
        workspaceRoot={ctx.workspaceRoot}
      />
    </div>
  );
}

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

/** A value the Mate asked the person for, after its run: the card that takes it into the vault. */
export const VaultRequestTimelineRow = memo(function VaultRequestTimelineRow({
  row,
}: {
  row: Extract<TimelineRow, { kind: "vault-request" }>;
}) {
  const ctx = use(TimelineRowCtx);
  // Without the engine's record (older history) the run's own line is all it shows: no frame here.
  return (
    <div className="min-w-0 py-0.5 empty:hidden">
      <VaultRequestCardContainer
        environmentId={ctx.activeThreadEnvironmentId}
        fallback={null}
        operation={row.operation}
        threadRef={ctx.threadRef}
      />
    </div>
  );
});

/** An origin the Mate asked the person for, after its run: the card that connects it. */
export const OriginRequestTimelineRow = memo(function OriginRequestTimelineRow({
  row,
}: {
  row: Extract<TimelineRow, { kind: "origin-request" }>;
}) {
  const ctx = use(TimelineRowCtx);
  return (
    <div className="min-w-0 py-0.5">
      <OriginAskCardContainer
        environmentId={ctx.activeThreadEnvironmentId}
        requestIds={row.requestIds}
        threadRef={ctx.threadRef}
      />
    </div>
  );
});

/** A repository the Mate asked the person to connect to GitHub, after its run: the card that does. */
export const MirrorRequestTimelineRow = memo(function MirrorRequestTimelineRow({
  row,
}: {
  row: Extract<TimelineRow, { kind: "mirror-request" }>;
}) {
  const ctx = use(TimelineRowCtx);
  return (
    <div className="min-w-0 py-0.5">
      <MirrorAskCardContainer
        environmentId={ctx.activeThreadEnvironmentId}
        requestId={row.requestId}
        threadRef={ctx.threadRef}
      />
    </div>
  );
});

export const StartRequestTimelineRow = memo(function StartRequestTimelineRow({
  row,
}: {
  row: Extract<TimelineRow, { kind: "start-request" }>;
}) {
  const watching = use(ConversationWatchContext);
  const { startAsk: reading, threadRef, speaker, timestampFormat } = use(TimelineRowCtx);
  const reply = useAtomCommand(threadEnvironment.respondToUserInput, { reportFailure: false });
  const sent = useRef(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const { ask } = row;
  const changes = reading?.changes;
  const choices = useMemo(
    () =>
      startAskRows(
        ask.start,
        changes?.filter(({ repo }) => repo === ask.start.repo),
      ),
    [ask.start, changes],
  );
  if (reading === undefined) return null;
  const unavailable = watching ? "Waiting for a project operator" : reading.unavailable;
  const open = ask.state === "open";
  const answer = async (choice: StartAnswer) => {
    if (threadRef === null || sent.current) return;
    sent.current = true;
    setBusy(true);
    setFailed(false);
    const result = await reply({
      environmentId: threadRef.environmentId,
      input: {
        threadId: threadRef.threadId,
        requestId: ApprovalRequestId.make(ask.requestId),
        answers: startAskResponse(ask.start.id, choice),
      },
    });
    if (result._tag === "Failure") {
      sent.current = false;
      setBusy(false);
      setFailed(true);
    }
  };
  return (
    <div className="min-w-0 py-0.5">
      <StartAsk
        askId={ask.requestId}
        author={reading.author}
        busy={busy}
        choices={choices}
        clock={(iso) => formatShortTimestamp(iso, timestampFormat)}
        failure={
          failed
            ? "Could not send your answer. Try again if the question is still open."
            : undefined
        }
        mateName={speaker.name}
        onAnswer={open && unavailable === undefined ? (choice) => void answer(choice) : undefined}
        standing={
          open
            ? { kind: "open", ...(unavailable === undefined ? {} : { unavailable }) }
            : ask.answer === undefined
              ? { kind: "closed" }
              : { kind: "answered", answer: ask.answer }
        }
      />
    </div>
  );
});

/** Work the Mate proposed for the Board, after its run: the card that puts it there. */
export const BoardRequestTimelineRow = memo(function BoardRequestTimelineRow({
  row,
}: {
  row: Extract<TimelineRow, { kind: "board-request" }>;
}) {
  const ctx = use(TimelineRowCtx);
  return (
    <div className="min-w-0 py-0.5">
      <BoardAskCardContainer
        environmentId={ctx.activeThreadEnvironmentId}
        requestId={row.requestId}
        threadRef={ctx.threadRef}
      />
    </div>
  );
});

/** What the organization's Mate proposes, after its run: the card the person decides it on. */
export const ProposalTimelineRow = memo(function ProposalTimelineRow({
  row,
}: {
  row: Extract<TimelineRow, { kind: "proposal" }>;
}) {
  const ctx = use(TimelineRowCtx);
  return (
    <div className="min-w-0 py-0.5">
      <ProposalCardContainer
        driver={ctx.driver ?? null}
        environmentId={ctx.activeThreadEnvironmentId}
        operation={row.operation}
        threadId={ctx.threadRef?.threadId ?? null}
      />
    </div>
  );
});
