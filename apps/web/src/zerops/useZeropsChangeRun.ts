/**
 * The run that made a change, found in its Mate's conversation (pass 16, R3): the review's way back
 * to it. Its words are never quoted: a reply may be about other changes too.
 *
 * A Mate writes its change's address at HQ into its answer (`changeLinks.ts`), so the run that
 * made it is the Mate's newest answer that links it at the organization's official HQ. Its main
 * conversation is read while the review is open: often already held, since the person was just in
 * it. A Mate that is not connected, or never linked the change, has no run to go back to.
 * A failed Draft also reads the change's branch conversation, where its Preview notice may land.
 */
import { changeRunMessage } from "@t3tools/client-runtime/zerops";
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { leaseMayBeOf, type HqChange } from "@t3tools/shared/hqChanges";
import { conversationOfBranch } from "@t3tools/shared/primaryConversation";
import { useMemo } from "react";

import { useThreadMessages, useThreadShells } from "../state/entities";
import type { ChatMessage } from "../types";
import { useHqAddress } from "./projectFlows";
import { askMateThread } from "./useAskMate";
import { useZeropsDetailCandidates } from "./useZeropsCandidates";

interface ZeropsChangeRun {
  /** Where "The run that made it" goes: only where one of its answers links the change. */
  readonly threadRef: ScopedThreadRef | undefined;
  readonly previewFailureMessages: ReadonlyArray<ReadonlyArray<ChatMessage>> | undefined;
}

export function useZeropsChangeRun(
  change: Pick<
    HqChange,
    "mateProjectId" | "appId" | "repo" | "number" | "branch" | "standing"
  > | null,
): ZeropsChangeRun {
  const hqAddress = useHqAddress();
  const { listing } = useZeropsDetailCandidates();
  const shells = useThreadShells();
  const mateProjectId = change?.mateProjectId;
  const environmentId = useMemo(
    () =>
      mateProjectId === undefined
        ? undefined
        : heldCandidates(listing).rows.find((row) => row.project.id === mateProjectId)
            ?.environmentId,
    [listing, mateProjectId],
  );
  const { appId, repo } = change ?? {};
  const failed = change?.standing?.draft?.kind === "failed";
  const branch = failed ? change.branch : undefined;
  const [mainRef, branchRef] = useMemo(() => {
    if (environmentId === undefined) return [];
    const chats = shells.filter((shell) => shell.environmentId === environmentId);
    const main = askMateThread(chats, undefined);
    const branchChat =
      branch == null || appId === undefined || repo === undefined
        ? undefined
        : conversationOfBranch(chats, branch, (leased) => leaseMayBeOf(leased, { appId, repo }));
    return [
      main === undefined ? undefined : scopeThreadRef(environmentId, main.id),
      branchChat === undefined || branchChat.id === main?.id
        ? undefined
        : scopeThreadRef(environmentId, branchChat.id),
    ] as const;
  }, [appId, branch, environmentId, repo, shells]);
  const mainMessages = useThreadMessages(mainRef ?? null);
  const branchMessages = useThreadMessages(branchRef ?? null);
  const linked =
    change === null || hqAddress === undefined
      ? undefined
      : changeRunMessage(mainMessages, change, hqAddress);
  return {
    threadRef: linked === undefined ? undefined : mainRef,
    // Delivery can fall back to the main conversation when the branch has no usable chat.
    previewFailureMessages: failed ? [branchMessages, mainMessages] : undefined,
  };
}
