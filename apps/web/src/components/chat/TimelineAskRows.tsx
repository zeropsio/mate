import { memo, use, useMemo, useRef, useState } from "react";
import { ConversationWatchContext } from "~/components/chat/conversationWatch";
import { ApprovalRequestId, type StartAnswer } from "@t3tools/contracts";
import { threadEnvironment } from "~/state/threads";
import { useAtomCommand } from "~/state/use-atom-command";
import { formatShortTimestamp } from "~/timestampFormat";
import { StartAsk } from "../ask/StartAsk";
import { type StartAskPlace, startAskResponse, startAskRows } from "../ask/startAsk.logic";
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
import type { AskRow, MessagesTimelineRow as TimelineRow } from "./MessagesTimeline.logic";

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
    case "start-request":
      return <StartRequestAsk ask={row.ask} />;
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

/** Which version the Mate asked to start new work from: the choices, then what was chosen. */
/** A start card's two verbs, an answer and the person's Not needed, both on the thread's request. */
const { respondToUserInput, dismissUserInput } = threadEnvironment;

function StartRequestAsk({ ask }: { ask: StartAskPlace }) {
  const watching = use(ConversationWatchContext);
  const { startAsk: reading, threadRef, speaker, timestampFormat } = use(TimelineRowCtx);
  const reply = useAtomCommand(respondToUserInput, { reportFailure: false });
  const dismiss = useAtomCommand(dismissUserInput, { reportFailure: false });
  const sent = useRef(false);
  const [sending, setSending] = useState<StartAnswer>();
  const [dismissing, setDismissing] = useState(false);
  const [failed, setFailed] = useState<"answer" | "notNow">();
  const changes = reading?.changes;
  const choices = useMemo(
    () =>
      startAskRows(
        ask.start,
        changes?.filter(({ repos }) => repos.some(({ repo }) => repo === ask.start.repo)),
      ),
    [ask.start, changes],
  );
  if (reading === undefined) return null;
  const unavailable = watching ? "Waiting for a project operator" : reading.unavailable;
  const open = ask.state === "open";
  const requestId = ApprovalRequestId.make(ask.requestId);
  const answer = async (choice: StartAnswer) => {
    if (threadRef === null || sent.current) return;
    sent.current = true;
    setSending(choice);
    setFailed(undefined);
    const result = await reply({
      environmentId: threadRef.environmentId,
      input: {
        threadId: threadRef.threadId,
        requestId,
        answers: startAskResponse(ask.start.id, choice),
      },
    });
    if (result._tag === "Failure") {
      sent.current = false;
      setSending(undefined);
      setFailed("answer");
    }
  };
  const notNow = async () => {
    if (threadRef === null || sent.current) return;
    sent.current = true;
    setDismissing(true);
    setFailed(undefined);
    const result = await dismiss({
      environmentId: threadRef.environmentId,
      input: { threadId: threadRef.threadId, requestId },
    });
    if (result._tag === "Failure") {
      sent.current = false;
      setDismissing(false);
      setFailed("notNow");
    }
  };
  const answers = open && unavailable === undefined;
  return (
    <StartAsk
      ask={ask.start}
      askId={ask.requestId}
      author={reading.author}
      choices={choices}
      clock={(iso) => formatShortTimestamp(iso, timestampFormat)}
      failure={
        failed === "answer"
          ? "Could not send your answer. Try again if the question is still open."
          : failed === "notNow"
            ? "Could not close the question. Try again if it is still open."
            : undefined
      }
      mateName={speaker.name}
      notNow={answers ? { sending: dismissing, onPress: () => void notNow() } : undefined}
      onAnswer={answers ? (choice) => void answer(choice) : undefined}
      sending={sending}
      standing={
        open
          ? { kind: "open", ...(unavailable === undefined ? {} : { unavailable }) }
          : ask.answer !== undefined
            ? { kind: "answered", answer: ask.answer }
            : ask.state === "dismissed"
              ? { kind: "notNow" }
              : { kind: "closed" }
      }
    />
  );
}
