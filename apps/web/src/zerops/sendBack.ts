/**
 * HQ's Send back of a change its person asked its Mate to change, once their message is out: kept
 * going on its own, since the page that asked for it may be gone by then.
 *
 * @module zerops/sendBack
 */
import { RegistryContext } from "@effect/atom-react";
import { shownHqNavigationAtom, type OperationProgress } from "@t3tools/client-runtime/data";
import { changeReviewReceipt, type ReviewAction } from "@t3tools/client-runtime/zerops";
import { CHANGE_PRESS_WORDS } from "@t3tools/client-runtime/zerops/work/changePress";
import { useCallback, useContext, useEffect, useRef } from "react";
import { create } from "zustand";

import type { ChangeSendBack } from "~/composerDraftStore";
import { noticeDoor } from "~/lib/notices";

import { captureAccountLifetime, onAccountLifetimeClose } from "./accountLifetime";
import { useAccountOperationsOptional } from "./accountOperations";

/** What a change's offers hold beside the person's words, as its surfaces hand it on. */
export type OfferedBack = ReviewAction;

/** The Send back an offer holds, as the message keeps it until it is out. */
export function sendBackOf(
  offer: OfferedBack | undefined,
  orgId: string | null | undefined,
): ChangeSendBack | undefined {
  if (orgId == null || offer === undefined || !("write" in offer)) return undefined;
  const { write } = offer;
  if (write.kind !== "send-back-draft") return undefined;
  const { kind, link, expectedHeads, expectedText } = write;
  const { appId, number } = link;
  return { kind, orgId, link: { appId, number }, expectedHeads, expectedText };
}

export const useSendBackNotes = create<ReadonlyMap<string, { readonly text: string }>>(
  () => new Map(),
);
onAccountLifetimeClose(() => useSendBackNotes.setState(new Map(), true));

export function sendBackNoteKey(offer: OfferedBack | undefined, orgId: string | null) {
  if (offer === undefined || !("write" in offer) || offer.write.kind !== "send-back-draft")
    return undefined;
  const { link, expectedHeads, expectedText } = offer.write;
  const heads = Object.entries(expectedHeads).sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify([orgId, link.appId, link.number, heads, expectedText]);
}

export function setSendBackNote(key: string, text: string) {
  const notes = new Map(useSendBackNotes.getState());
  if (text === "") notes.delete(key);
  else notes.set(key, { text });
  useSendBackNotes.setState(notes, true);
}

export function sendBackAnswer(offer: OfferedBack, orgId: string | null | undefined) {
  if (!("write" in offer) || offer.write.kind !== "send-back-draft" || orgId == null)
    return undefined;
  const key = sendBackNoteKey(offer, orgId);
  if (key === undefined) return undefined;
  const draft = useSendBackNotes.getState().get(key);
  if (draft === undefined || draft.text.trim() !== offer.write.note) return undefined;
  return (progress: OperationProgress) => {
    if (progress.stage !== "accepted" && changeReviewReceipt(progress).kind !== "read") return;
    if (useSendBackNotes.getState().get(key) === draft) setSendBackNote(key, "");
  };
}

/** The change moved on, or was sent back already (from another tab, before a reload): nothing to say. */
const OVER = new Set(["revision_moved", "draft_not_ready"]);

/** Sends one change back until HQ answers; answers why HQ refused it, where the person should know. */
export async function sendBackUntilAnswered(input: {
  /** Whether the account it is sent for is still open. */
  readonly open: () => boolean;
  /** Whether HQ can be written to now. */
  readonly ready: () => boolean;
  readonly press: () => Promise<{ readonly progress: OperationProgress }>;
  readonly pause: (ms: number) => Promise<void>;
}): Promise<string | undefined> {
  while (input.open()) {
    if (!input.ready()) {
      await input.pause(1_000);
      continue;
    }
    const { progress } = await input.press();
    const receipt = changeReviewReceipt(progress);
    if (receipt.kind === "refused") {
      if (progress.stage === "refused" && OVER.has(progress.code ?? "")) return undefined;
      return receipt.reason ?? CHANGE_PRESS_WORDS.noReason;
    }
    if (receipt.kind === "moved" || receipt.kind === "read" || progress.stage === "accepted")
      return undefined;
    await input.pause(5_000);
  }
  return undefined;
}

/** Sends a change back as its message lands; a refusal is said as a notice. */
export function useSendBack(): (change: ChangeSendBack, answered: () => void) => void {
  const registry = useContext(RegistryContext);
  const operations = useAccountOperationsOptional();
  const latest = useRef(operations);
  useEffect(() => {
    latest.current = operations;
  }, [operations]);
  return useCallback(
    (change, answered) => {
      const open = captureAccountLifetime();
      void sendBackUntilAnswered({
        open,
        ready: () => {
          const { orgId, writesHeld } = registry.get(shownHqNavigationAtom);
          return latest.current !== null && orgId === change.orgId && !writesHeld;
        },
        press: () => {
          if (latest.current === null) throw new Error("The account has no operations");
          return latest.current.press(change);
        },
        pause: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      })
        .then((why) => {
          if (open()) answered();
          return why;
        })
        .catch(() => CHANGE_PRESS_WORDS.unanswered)
        .then((why) => {
          if (!open() || why === undefined) return;
          noticeDoor.add(
            noticeDoor.stacked({
              type: "error",
              title: `#${String(change.link.number)} wasn't sent back`,
              description: why,
            }),
          );
        });
    },
    [registry],
  );
}
