import { useMemo } from "react";
import type { ApprovalRequestId } from "@t3tools/contracts";
import type { PendingUserInput } from "@t3tools/client-runtime/pending-requests";
import {
  buildPendingUserInputAnswers,
  derivePendingUserInputProgress,
  type PendingUserInputDraftAnswer,
} from "../pendingUserInput";
import type { useQuestionAttachments } from "./chat/useQuestionAttachments";

const EMPTY_PENDING_USER_INPUT_ANSWERS: Record<string, PendingUserInputDraftAnswer> = {};

export function draftsWithAttachments(
  questions: ReadonlyArray<{ readonly id: string }>,
  drafts: Readonly<Record<string, PendingUserInputDraftAnswer>>,
  { entries, pending, uploads }: ReturnType<typeof useQuestionAttachments>,
): Record<string, PendingUserInputDraftAnswer> {
  return Object.fromEntries(
    questions.map(({ id }) => {
      const files = entries.filter((entry) => entry.questionId === id);
      return [
        id,
        {
          ...drafts[id],
          attachmentCount: files.length,
          attachmentsBlocked:
            pending > 0 ||
            files.some(({ attachment }) => uploads[attachment.id]?.status !== "ready"),
        },
      ];
    }),
  );
}

/** How far the person has answered the agent's open question: what its card shows (`ConversationView`). */
export function useActivePendingUserInputProgress({
  activePendingUserInput,
  pendingUserInputAnswersByRequestId,
  pendingUserInputQuestionIndexByRequestId,
  respondingRequestIds,
  questionAttachments,
}: {
  activePendingUserInput: PendingUserInput | null;
  pendingUserInputAnswersByRequestId: Record<string, Record<string, PendingUserInputDraftAnswer>>;
  pendingUserInputQuestionIndexByRequestId: Record<string, number>;
  respondingRequestIds: ReadonlyArray<ApprovalRequestId>;
  questionAttachments: ReturnType<typeof useQuestionAttachments>;
}) {
  const activePendingDraftAnswers = useMemo(
    () =>
      activePendingUserInput
        ? draftsWithAttachments(
            activePendingUserInput.questions,
            pendingUserInputAnswersByRequestId[activePendingUserInput.requestId] ??
              EMPTY_PENDING_USER_INPUT_ANSWERS,
            questionAttachments,
          )
        : EMPTY_PENDING_USER_INPUT_ANSWERS,
    [activePendingUserInput, pendingUserInputAnswersByRequestId, questionAttachments],
  );
  const activePendingQuestionIndex = activePendingUserInput
    ? (pendingUserInputQuestionIndexByRequestId[activePendingUserInput.requestId] ?? 0)
    : 0;
  const activePendingProgress = useMemo(
    () =>
      activePendingUserInput
        ? derivePendingUserInputProgress(
            activePendingUserInput.questions,
            activePendingDraftAnswers,
            activePendingQuestionIndex,
          )
        : null,
    [activePendingDraftAnswers, activePendingQuestionIndex, activePendingUserInput],
  );
  const activePendingResolvedAnswers = useMemo(
    () =>
      activePendingUserInput
        ? buildPendingUserInputAnswers(activePendingUserInput.questions, activePendingDraftAnswers)
        : null,
    [activePendingDraftAnswers, activePendingUserInput],
  );
  const activePendingIsResponding = activePendingUserInput
    ? respondingRequestIds.includes(activePendingUserInput.requestId)
    : false;
  return {
    activePendingDraftAnswers,
    activePendingQuestionIndex,
    activePendingProgress,
    activePendingResolvedAnswers,
    activePendingIsResponding,
  };
}
