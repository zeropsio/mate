/**
 * The sending of words held for a Mate (`heldWords`), to the Mate they were written for, whatever
 * the jump box shows by then. `HeldWordsSender` runs it for each from the app's layout.
 */
import { mateEngineHostAtom, projectGoneAtom } from "@t3tools/client-runtime/data";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { ThreadId, type EnvironmentId } from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import * as Effect from "effect/Effect";
import * as Schedule from "effect/Schedule";
import { useEffect, useState } from "react";

import { hqPlacementsAtom, hqPlacementStatusAtom } from "~/state/zerops";
import { sendEndWords } from "~/components/chat/savedSendRecovery";
import { sentIn } from "~/composerWordsBack";
import { useAccountOrgId } from "./accountData";
import { mateDecision } from "./mateDecision.logic";
import { endHeldWords, heldWordsFailure } from "./heldWordsEnd";
import {
  heldWordsGoing,
  heldWordsStep,
  mateUnlisted,
  useHeldWords,
  type HeldWordsStep,
} from "./heldWords";
import type { HeldWords } from "./draftStorage";
import { useZeropsSessionOptional } from "./sessionContext";
import { useMateReadOnly } from "./useMateReadOnly";
import { useMateWrite } from "./useMateWrite";
import { useSecondsNowMs } from "./useNowMs";
import { useOpenMate } from "./useOpenMate";
import { mateEnvironmentOf } from "./useZeropsMates";

type Ended = Parameters<typeof heldWordsStep>[0]["ended"];

/** How long a Mate is asked what became of words sent before this page. */
const ASKED_FOR_MS = 60_000;

/**
 * What became of words whose page went before their answer came: their Mate says it by the id they
 * went under, as it does for the composer's (`useSavedSendRecovery`). The words themselves prove
 * nothing: somebody else may have written the same.
 */
function useHeldWordsEnded(held: HeldWords, environmentId: EnvironmentId | null): Ended {
  const operations = useAtomValue(mateEngineHostAtom)?.operations;
  const { commandId, threadId: conversationId } = held;
  const asks = held.sending === "lost" && commandId !== undefined;
  const [said, setSaid] = useState<{ readonly id: string; readonly ended: Ended } | null>(null);
  useEffect(() => {
    if (!asks || environmentId === null) return;
    const says = (ended: Ended) => setSaid({ id: commandId, ended });
    const timer = setTimeout(() => says("unsaid"), ASKED_FOR_MS);
    const asked = new AbortController();
    if (operations !== undefined)
      void Effect.runPromise(
        operations
          .messageEnd({ environmentId, conversationId, messageId: commandId })
          .pipe(Effect.retry(Schedule.spaced("5 seconds"))),
        { signal: asked.signal },
      ).then(
        (ended) => {
          if (!asked.signal.aborted) says(ended);
        },
        () => undefined,
      );
    return () => {
      clearTimeout(timer);
      asked.abort();
    };
  }, [asks, commandId, conversationId, environmentId, operations]);
  if (!asks) return "unsaid";
  return said?.id === commandId ? said.ended : "asking";
}

/** Sends one Mate's held words once its conversation is read, or says why they do not go. */
export function useHeldWordsSend(held: HeldWords): void {
  // Read by its project, not kept with the words: right after a page load it is not known yet.
  const environmentId = useAtomValue(mateEnvironmentOf(held.projectId)) ?? null;
  const threadId = ThreadId.make(held.threadId);
  const threadRef = environmentId === null ? null : scopeThreadRef(environmentId, threadId);
  const deleted = useAtomValue(projectGoneAtom(held.projectId));
  const session = useZeropsSessionOptional();
  const unlisted = mateUnlisted(held, {
    orgId: useAccountOrgId(),
    organizations: session?.status === "signed-in" ? session.organizations.map(({ id }) => id) : [],
    placements: useAtomValue(hqPlacementsAtom),
    status: useAtomValue(hqPlacementStatusAtom),
  });
  const write = useMateWrite(environmentId, threadId, held.name, heldWordsFailure);
  const readOnly = useMateReadOnly(environmentId);
  const nowMs = useSecondsNowMs(held.sending !== "yes");
  const openMate = useOpenMate();
  const { detail, shell, requests } = write;

  const end = (step: Parameters<typeof endHeldWords>[1]) =>
    endHeldWords(held, step, {
      threadRef,
      failure:
        write.act.view.failure ??
        (ended === "never-arrived" || ended === "other-words"
          ? (sendEndWords(ended) ?? null)
          : null),
      open: () => {
        openMate({ projectId: held.projectId });
      },
    });
  const sent = () => end("sent");
  const decision =
    detail === undefined || requests.approvals.length > 0 || requests.userInputs.length === 0
      ? undefined
      : mateDecision({
          name: held.name,
          kind: "input",
          read: true,
          approvals: requests.approvals,
          userInputs: requests.userInputs,
          failure: undefined,
        });
  const ended = useHeldWordsEnded(held, environmentId);
  const going = (commandId: string) => heldWordsGoing(held, commandId);
  const step: HeldWordsStep = heldWordsStep({
    held,
    nowMs,
    placed: environmentId !== null,
    gone: deleted || (environmentId === null && unlisted),
    read: detail !== undefined && shell !== undefined,
    ended,
    act: { ...write.act.view, pressed: write.act.which !== null },
    readOnly,
    started: shell?.latestUserMessageAt !== null,
    decision,
  });

  useEffect(() => {
    // Read from the store: one press, whatever renders again before it draws.
    if (useHeldWords.getState().byProject[held.projectId] !== held) return;
    switch (step) {
      case "wait":
        return;
      case "send":
        write.send(held.text, sent, undefined, undefined, going);
        return;
      case "answer":
        if (decision?.kind === "question")
          write.answer(decision.requestId, decision.questionId, held.text, sent, undefined, going);
        return;
      case "sent":
        // A reload took the send's answer: its words still come back if they are cancelled.
        if (threadRef !== null && held.commandId !== undefined)
          sentIn(`${threadRef.environmentId}:${threadId}`).add(held.commandId);
        end(step);
        return;
      default:
        end(step);
    }
  });
}
