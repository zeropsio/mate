/**
 * Where held words end (`heldWordsStep`): taken by the Mate, or waiting in the Mate's message. The
 * jump box says so under its field while it still shows them, a notice otherwise. No end loses them.
 *
 * @module zerops/heldWordsEnd
 */
import type { ScopedThreadRef } from "@t3tools/contracts";

import { useComposerDraftStore } from "~/composerDraftStore";
import { noticeDoor } from "~/lib/notices";
import { boxSaysFailed, takeFromBox } from "./boxWords";
import type { HeldWords } from "./draftStorage";
import {
  dropHeldWords,
  handToDraft,
  placeInComposer,
  stillHeld,
  type HeldWordsStep,
} from "./heldWords";
import { notSentBesideDraft } from "./useAskMate";

const WHY = {
  choice: "It asks you to pick an answer.",
  "read-only": "Only the person who signed it in writes to it.",
  late: "Its conversation could not be read.",
  first: "A first message is sent from its conversation.",
} as const;

interface EndAt {
  /** The Mate's conversation, once its environment is known. */
  readonly threadRef: ScopedThreadRef | null;
  /** Why their send failed. */
  readonly failure: string | null;
  /** Opens the Mate's conversation. */
  readonly open: () => void;
}

export function endHeldWords(
  held: HeldWords,
  step: Exclude<HeldWordsStep, "wait" | "send" | "answer">,
  { threadRef, failure, open }: EndAt,
): void {
  if (!stillHeld(held)) return;
  const kept = (title: string, why: string) => {
    // No message to wait in yet: they stay held.
    if (threadRef === null) return;
    handToDraft(held, () => placeInComposer(threadRef, held.text));
    takeFromBox(held)?.();
    noticeDoor.add(
      noticeDoor.stacked({
        type: "error",
        title,
        description: `${why} Your words wait in its composer.`,
        timeout: 0,
        actionProps: { children: "Open", onClick: open },
        data: { hideCopyButton: true },
      }),
    );
  };
  switch (step) {
    case "sent":
      dropHeldWords(held, "taken");
      takeFromBox(held)?.();
      noticeDoor.add(
        noticeDoor.stacked({
          type: "success",
          title: `Sent to ${held.name}`,
          timeout: 5_000,
          actionProps: { children: "Open", onClick: open },
          data: { hideCopyButton: true },
        }),
      );
      return;
    case "gone":
      dropHeldWords(held, "mate gone");
      takeFromBox(held)?.();
      noticeDoor.add(
        noticeDoor.stacked({
          type: "error",
          title: `${held.name} is no longer among your Mates`,
          description: `You wrote: ${held.text}`,
          timeout: 0,
        }),
      );
      return;
    case "failed":
    case "unsure":
      if (held.sending === "yes" && boxSaysFailed(held, threadRef, failure)) return;
      if (step === "failed") kept(`Not sent to ${held.name}`, failure ?? held.refused ?? WHY.late);
      else kept(`${held.name} may have your words`, "Its answer was lost.");
      return;
    case "choice":
    case "first": {
      const close = threadRef === null ? null : takeFromBox(held);
      if (close === null || threadRef === null) return kept(`Not sent to ${held.name}`, WHY[step]);
      // Picked an answer in its conversation: the box opens it, the words waiting there.
      const asked = handToDraft(held, () =>
        step === "choice"
          ? placeInComposer(threadRef, held.text)
          : useComposerDraftStore.getState().requestSend(threadRef, held.text),
      );
      close();
      open();
      if (asked === false) noticeDoor.add(notSentBesideDraft(held.name));
      return;
    }
    default:
      kept(`Not sent to ${held.name}`, WHY[step]);
  }
}
