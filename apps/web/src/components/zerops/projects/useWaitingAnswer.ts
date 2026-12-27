/**
 * What a Mate's Needs you row opens to: the ask or the plan it waits on, read from its
 * conversation while the row is open, and the presses that answer it (`useMateWrite`). The row's
 * body (`NeedsYouAnswer`) draws what these hooks answer and derives nothing of its own.
 */
import {
  VAULT_ASK_ACTIVITY_KIND,
  type VaultAskActivityPayload,
} from "@t3tools/client-runtime/data";
import type { PendingUserInput } from "@t3tools/client-runtime/pending-requests";
import { scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  EnvironmentId,
  ThreadId,
  type OrchestrationThreadActivity,
  type ScopedThreadRef,
  type UserInputQuestion,
} from "@t3tools/contracts";
import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
} from "react";

import { startAskPlaces, startAskPlacesKey } from "~/components/ask/startAsk.logic";
import { usePendingUserInputDraft } from "~/components/chat/usePendingUserInputDraft";
import { useZeropsMateStanding } from "~/components/zerops/SidebarProjectReview.logic";
import type { VaultAskHome } from "~/components/zerops/vault/VaultAskContainer";
import {
  buildPendingUserInputAnswers,
  setPendingUserInputCustomAnswer,
  togglePendingUserInputOptionSelection,
  type PendingUserInputDraftAnswer,
} from "~/pendingUserInput";
import { buildPlanImplementationPrompt } from "~/proposedPlan";
import { findLatestProposedPlan } from "~/session-logic";
import { useProject } from "~/state/entities";

import { useMateConversationOffers } from "~/zerops/useMateReadOnly";
import { useMateWrite } from "~/zerops/useMateWrite";
import { useStartAnswer } from "~/components/chat/useStartAnswer";
import { useHqProjectPerson } from "~/zerops/useZeropsMateOwners";
import { useKnownMate } from "~/zerops/useZeropsMates";
import type { WaitingMateItem } from "~/zerops/waiting.logic";
import { waitingAskOf, type WaitingAsk } from "~/zerops/waitingAsk";

type VaultAskRecorded = ComponentProps<typeof VaultAskHome>["asked"];
type WaitingWrite = ReturnType<typeof useMateWrite>;

export function useWaitingAnswer(mate: WaitingMateItem["mate"]): {
  readonly threadRef: ScopedThreadRef | null;
  readonly write: WaitingWrite;
  /** The ask to draw: the open one, else the one last open here, until its row goes. */
  readonly ask: WaitingAsk | null;
  /** The drawn ask was answered. */
  readonly closed: boolean;
  /** Its conversation is not read as it stands now: what it asks is not known to be nothing. */
  readonly reading: boolean;
  /** The person only watches this Mate: its cards say so and take no press. */
  readonly watching: boolean;
  /** How a vault ask stands now, for its card once another is drawn in its place. */
  readonly vaultRecordNow: (requestId: string) => VaultAskRecorded["record"] | null;
} {
  const environmentId = mate.environmentId;
  const threadId = mate.threadId;
  const threadRef = useMemo(
    () =>
      environmentId === undefined || threadId === undefined
        ? null
        : scopeThreadRef(EnvironmentId.make(environmentId), ThreadId.make(threadId)),
    [environmentId, threadId],
  );
  const write = useMateWrite(
    threadRef?.environmentId ?? null,
    threadRef?.threadId ?? null,
    mate.name,
  );
  const offers = useMateConversationOffers(
    threadRef?.environmentId ?? null,
    useHqProjectPerson(mate.projectId)?.entry,
  );
  const activities = write.detail?.activities;
  const turnId = write.detail?.latestTurn?.turnId ?? null;
  const open = useMemo(
    () => (activities === undefined ? null : waitingAskOf(activities, turnId)),
    [activities, turnId],
  );
  // Answered here, an ask stays until its row goes, so the press never leaves an empty place; a
  // new one takes its room.
  const [shown, setShown] = useState<WaitingAsk | null>(null);
  if (open !== null && open !== shown) setShown(open);
  const latest = useRef(activities);
  useLayoutEffect(() => {
    latest.current = activities;
  }, [activities]);
  const vaultRecordNow = useCallback(
    (requestId: string) => vaultAsked(latest.current ?? [], requestId)?.record ?? null,
    [],
  );
  return {
    threadRef,
    write,
    ask: open ?? shown,
    closed: open === null,
    reading: threadRef !== null && !write.live,
    watching: offers.read && !offers.write,
    vaultRecordNow,
  };
}

const NO_ANSWERS: Readonly<Record<string, PendingUserInputDraftAnswer>> = {};

/**
 * A question's half-answer and its send. One question with one answer goes with the press of its
 * choice; several, or one that takes several choices, go together once each has its answer. The
 * half-answer is the conversation's own (`usePendingUserInputDraft`): it stays where a send fails
 * and is there in the chat.
 */
export function useWaitingQuestion({
  asked,
  closed,
  threadRef,
  write,
}: {
  readonly asked: PendingUserInput;
  readonly closed: boolean;
  readonly threadRef: ScopedThreadRef;
  readonly write: WaitingWrite;
}) {
  const draft = usePendingUserInputDraft({
    environmentId: threadRef.environmentId,
    threadId: threadRef.threadId,
    activePendingUserInput: asked,
  });
  const [taken, setTaken] = useState(false);
  const { questions, requestId } = asked;
  const answers = draft.pendingUserInputAnswersByRequestId[requestId] ?? NO_ANSWERS;
  const atOnce = questions.length === 1 && questions[0]?.multiSelect !== true;
  const answered = closed || taken;
  const held = answered || write.act.view.busy;
  const put = (questionId: string, next: PendingUserInputDraftAnswer) =>
    draft.setPendingUserInputAnswersByRequestId((existing) => ({
      ...existing,
      [requestId]: { ...existing[requestId], [questionId]: next },
    }));
  const send = (drafts: Readonly<Record<string, PendingUserInputDraftAnswer>>, which: string) => {
    const whole = buildPendingUserInputAnswers(questions, drafts);
    if (whole === null || held) return;
    write.answerAll(
      requestId,
      whole,
      () => {
        draft.forget(requestId);
        setTaken(true);
      },
      which,
    );
  };
  return {
    atOnce,
    answered,
    held,
    ready: !held && buildPendingUserInputAnswers(questions, answers) !== null,
    typed: (question: UserInputQuestion) => answers[question.id]?.customAnswer ?? "",
    selected: (question: UserInputQuestion, value: string) =>
      atOnce && held
        ? write.act.which === `pick:${value}`
        : !answers[question.id]?.customAnswer?.trim() &&
          answers[question.id]?.selectedOptionValues?.includes(value) === true,
    type: (question: UserInputQuestion, words: string) =>
      put(question.id, setPendingUserInputCustomAnswer(answers[question.id], words)),
    pick: (question: UserInputQuestion, value: string) => {
      const next = togglePendingUserInputOptionSelection(question, answers[question.id], value);
      // A choice that goes at once leaves the typed words where they are.
      if (atOnce) send({ [question.id]: next }, `pick:${value}`);
      else put(question.id, next);
    },
    submit: () => send(answers, "send"),
  };
}

/** Every start question of the conversation, as its rows read them. */
export function useWaitingStart(write: WaitingWrite, requestId: string) {
  const activities = write.detail?.activities;
  return useMemo(
    () =>
      startAskPlaces(startAskPlacesKey(activities ?? [])).find(
        (place) => place.requestId === requestId,
      ) ?? null,
    [activities, requestId],
  );
}

/** A start question's card as the Mate's owner answers it here. */
export function useWaitingStartCard({
  ask,
  name,
  threadRef,
  watching,
  write,
}: {
  readonly ask: NonNullable<ReturnType<typeof useWaitingStart>>;
  readonly name: string;
  readonly threadRef: ScopedThreadRef;
  readonly watching: boolean;
  readonly write: WaitingWrite;
}) {
  const mate = useKnownMate(threadRef.environmentId);
  const standing = useZeropsMateStanding(mate);
  const mine = useHqProjectPerson(mate?.projectId ?? "")?.mine === true;
  const unavailable = !mine
    ? "Waiting for the Mate’s owner"
    : write.live
      ? undefined
      : "The Mate is offline";
  return useStartAnswer({
    ask,
    mateName: name,
    reading: {
      changes: standing.hqLive ? standing.changes : undefined,
      author: standing.person,
      unavailable,
    },
    threadRef,
    watching,
  });
}

/** A vault or secret ask as its card takes it; `null` where it is not held. */
export function useWaitingVault(write: WaitingWrite, requestId: string) {
  const activities = write.detail?.activities;
  return useMemo(() => vaultAsked(activities ?? [], requestId), [activities, requestId]);
}

function vaultAsked(
  activities: ReadonlyArray<OrchestrationThreadActivity>,
  requestId: string,
): VaultAskRecorded | null {
  for (const { createdAt, kind, payload } of activities) {
    if (kind !== VAULT_ASK_ACTIVITY_KIND) continue;
    const record = payload as VaultAskActivityPayload;
    if (record.requestId !== requestId) continue;
    const { key, label, scope, sensitive, reason, environment, restart, generate } = record;
    return {
      requestId,
      record,
      ask: {
        key,
        label,
        scope,
        sensitive,
        reason,
        askedAt: createdAt,
        ...(environment === undefined ? {} : { environment }),
        ...(restart === undefined || restart.length === 0 ? {} : { restart }),
        ...(generate === undefined ? {} : { generate }),
      },
    };
  }
  return null;
}

/** The plan the Mate waits to hear about, its Accept and its way back with what to change. */
export function useWaitingPlan(threadRef: ScopedThreadRef, write: WaitingWrite) {
  const { detail } = write;
  const [sent, setSent] = useState(false);
  const project = useProject(
    detail === undefined ? null : scopeProjectRef(threadRef.environmentId, detail.projectId),
  );
  const plan =
    detail === undefined
      ? null
      : findLatestProposedPlan(detail.proposedPlans, detail.latestTurn?.turnId ?? null);
  if (plan === null) return null;
  const done = () => setSent(true);
  return {
    held: sent || write.act.view.busy,
    card: {
      cwd: detail?.worktreePath ?? project?.workspaceRoot,
      environmentId: threadRef.environmentId,
      planMarkdown: plan.planMarkdown,
      threadRef,
      workspaceRoot: project?.workspaceRoot,
    },
    accept: () => write.send(buildPlanImplementationPrompt(plan.planMarkdown), done, "approve"),
    change: (words: string) =>
      write.send(
        `Revise the proposed plan using the changes below. Present the revised plan for approval before implementing it.\n\n${words}`,
        done,
        "reply",
      ),
  };
}
