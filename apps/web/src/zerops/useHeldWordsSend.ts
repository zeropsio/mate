/**
 * The sending of words held for a Mate (`heldWords`), to the Mate they were written for, whatever
 * the jump box shows by then. `HeldWordsSender` runs it for each from the app's layout.
 */
import { projectGoneAtom } from "@t3tools/client-runtime/data";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { ThreadId } from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import { useEffect } from "react";

import { hqPlacementsAtom, hqPlacementStatusAtom } from "~/state/zerops";
import { sentIn } from "~/composerWordsBack";
import { useAccountOrgId } from "./accountData";
import { mateDecision } from "./mateDecision.logic";
import { endHeldWords } from "./heldWordsEnd";
import {
  heldWordsGoing,
  heldWordsStep,
  mateUnlisted,
  messageWith,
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
  const write = useMateWrite(environmentId, threadId, held.name);
  const readOnly = useMateReadOnly(environmentId);
  const nowMs = useSecondsNowMs(held.sending !== "yes");
  const openMate = useOpenMate();
  const { detail, shell, requests } = write;

  const end = (step: Parameters<typeof endHeldWords>[1]) =>
    endHeldWords(held, step, {
      threadRef,
      failure: write.act.view.failure,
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
  const taken = detail === undefined ? undefined : messageWith(held, detail.messages);
  const step: HeldWordsStep = heldWordsStep({
    held,
    nowMs,
    placed: environmentId !== null,
    gone: deleted || (environmentId === null && unlisted),
    read: detail !== undefined && shell !== undefined,
    live: write.live,
    has: taken !== undefined,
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
        if (write.send(held.text, sent)) heldWordsGoing(held);
        return;
      case "answer":
        if (
          decision?.kind === "question" &&
          write.answer(decision.requestId, decision.questionId, held.text, sent)
        )
          heldWordsGoing(held);
        return;
      case "sent":
        // A reload took the send's answer: its words still come back if they are cancelled.
        if (threadRef !== null && taken !== undefined)
          sentIn(`${threadRef.environmentId}:${threadId}`).add(taken);
        end(step);
        return;
      default:
        end(step);
    }
  });
}
