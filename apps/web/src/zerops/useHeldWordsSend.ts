/**
 * The sending of words held for a Mate (`heldWords`), to the Mate they were written for, whatever
 * the jump box shows by then. `HeldWordsSender` runs it for each from the app's layout.
 */
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { ThreadId, type ScopedThreadRef } from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import { useEffect } from "react";

import { mateDecision } from "./mateDecision.logic";
import { useComposerDraftStore } from "~/composerDraftStore";
import { noticeDoor } from "~/lib/notices";
import {
  boxWritingTo,
  conversationHas,
  dropHeldWords,
  heldWordsGoing,
  heldWordsStep,
  useHeldWords,
  type HeldWordsStep,
} from "./heldWords";
import type { HeldWords } from "./draftStorage";
import { useMateReadOnly } from "./useMateReadOnly";
import { useMateWrite } from "./useMateWrite";
import { useSecondsNowMs } from "./useNowMs";
import { notSentBesideDraft } from "./useAskMate";
import { useOpenMate } from "./useOpenMate";
import { mateEnvironmentOf } from "./useZeropsMates";

/** Words that did not go wait in their Mate's composer, after anything typed there. */
function keepInComposer(threadRef: ScopedThreadRef, held: Pick<HeldWords, "text">): void {
  const drafts = useComposerDraftStore.getState();
  const typed = drafts.getComposerDraft(threadRef)?.prompt.trim() ?? "";
  if (typed.endsWith(held.text)) return;
  drafts.setPrompt(threadRef, typed === "" ? held.text : `${typed}\n\n${held.text}`);
}

const WHY: Record<"choice" | "read-only" | "late" | "first", string> = {
  choice: "It asks you to pick an answer.",
  "read-only": "Only the person who signed it in writes to it.",
  late: "Its conversation could not be read.",
  first: "A first message is sent from its conversation.",
};

/** Sends one Mate's held words once its conversation is read, or says why they do not go. */
export function useHeldWordsSend(held: HeldWords): void {
  // Read by its project, not kept with the words: right after a page load it is not known yet.
  const environmentId = useAtomValue(mateEnvironmentOf(held.projectId)) ?? null;
  const threadId = ThreadId.make(held.threadId);
  const threadRef = environmentId === null ? null : scopeThreadRef(environmentId, threadId);
  const write = useMateWrite(environmentId, threadId, held.name);
  const readOnly = useMateReadOnly(environmentId);
  const nowMs = useSecondsNowMs(held.sending !== "yes");
  const openMate = useOpenMate();
  const { detail, shell, requests } = write;

  const open = () => {
    openMate({ projectId: held.projectId });
  };
  const sent = () => {
    if (!dropHeldWords(held)) return;
    boxWritingTo(held.projectId)?.();
    noticeDoor.add(
      noticeDoor.stacked({
        type: "success",
        title: `Sent to ${held.name}`,
        timeout: 5_000,
        actionProps: { children: "Open", onClick: open },
        data: { hideCopyButton: true },
      }),
    );
  };
  const kept = (title: string, why: string) => {
    if (!dropHeldWords(held)) return;
    if (threadRef !== null) keepInComposer(threadRef, held);
    boxWritingTo(held.projectId)?.();
    noticeDoor.add(
      noticeDoor.stacked({
        type: "error",
        title,
        description:
          threadRef === null
            ? `${why} You wrote: ${held.text}`
            : `${why} Your words wait in its composer.`,
        timeout: 0,
        actionProps: { children: "Open", onClick: open },
        data: { hideCopyButton: true },
      }),
    );
  };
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
  const step: HeldWordsStep = heldWordsStep({
    held,
    nowMs,
    placed: environmentId !== null,
    read: detail !== undefined && shell !== undefined,
    live: write.live,
    has: detail !== undefined && conversationHas(held, detail.messages),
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
        sent();
        return;
      case "failed":
      case "unsure":
        // The box still writing to this Mate says it under its field, with the words in it.
        if (held.sending === "yes" && boxWritingTo(held.projectId) !== null) {
          dropHeldWords(held);
          return;
        }
        if (step === "failed") kept(`Not sent to ${held.name}`, write.act.view.failure ?? WHY.late);
        else kept(`${held.name} may have your words`, "Its answer was lost.");
        return;
      case "choice": {
        // Picked an answer in its conversation: the box opens it, the words waiting there.
        const close = boxWritingTo(held.projectId);
        if (close === null || threadRef === null)
          return kept(`Not sent to ${held.name}`, WHY.choice);
        dropHeldWords(held);
        keepInComposer(threadRef, held);
        close();
        open();
        return;
      }
      case "first": {
        const close = boxWritingTo(held.projectId);
        if (close === null || threadRef === null)
          return kept(`Not sent to ${held.name}`, WHY.first);
        dropHeldWords(held);
        const asked = useComposerDraftStore.getState().requestSend(threadRef, held.text);
        close();
        open();
        if (!asked) noticeDoor.add(notSentBesideDraft(held.name));
        return;
      }
      default:
        kept(`Not sent to ${held.name}`, WHY[step]);
    }
  });
}
