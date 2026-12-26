/**
 * The first words of a Mate nobody has written to, written before its link is made
 * (`matePageOpening`): HQ said it has no conversation, and until the Mate's own list says so too,
 * their Send waits. One begun meanwhile elsewhere takes them into its box, never sent there.
 */
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { MATE_VOICE_QUIET_MS } from "@t3tools/client-runtime/zerops/environments";
import type {
  EnvironmentId,
  ProjectId,
  ScopedProjectRef,
  ScopedThreadRef,
} from "@t3tools/contracts";
import { createContext, useEffect } from "react";

import { composerDraftHasUserContent, useComposerDraftStore } from "../composerDraftStore";
import { DraftId } from "../composerDraftId";
import { mateNoticeVoice, settlesQuietly, type WebMateVoice } from "./mateNoticeVoice";
import { useStandingVoice } from "./mateVoiceContext";
import { isProjectAhead, PROJECT_AHEAD } from "./projectAhead";
import { useHeldFor } from "./useHeldFor";

/** Whether the first conversation on screen still waits for the Mate's list before it sends. */
export const FirstWordsWait = createContext(false);

/** Puts what a first conversation holds into the one that was begun elsewhere, after what is typed there. */
export function moveFirstWords(draftId: DraftId, to: ScopedThreadRef): void {
  const drafts = useComposerDraftStore.getState();
  drafts.setHeldPress(draftId, null);
  if (!composerDraftHasUserContent(drafts.getComposerDraft(draftId))) return;
  const typed = drafts.getComposerDraft(to)?.prompt.trim() ?? "";
  drafts.moveComposerPromptAndImages(draftId, to);
  if (typed !== "")
    drafts.setPrompt(to, `${typed}\n\n${drafts.getComposerDraft(to)?.prompt ?? ""}`);
}

/** Where first words are kept: in the Mate's project, or ahead of it until the Mate names one. */
export const firstWordsProject = (
  environmentId: EnvironmentId,
  projectId: ProjectId | undefined,
): ScopedProjectRef => scopeProjectRef(environmentId, projectId ?? PROJECT_AHEAD);

/** A draft found again stays in the project the Mate named, where the page knows none yet. */
export const keptProject = (asked: ScopedProjectRef, kept: ScopedProjectRef): ScopedProjectRef =>
  isProjectAhead(asked.projectId) ? scopeProjectRef(kept.environmentId, kept.projectId) : asked;

/** The draft kept as an environment's first conversation, not yet sent. */
export function firstDraftIn(environmentId: EnvironmentId) {
  const { logicalProjectDraftThreadKeyByLogicalProjectKey: kept, getDraftSession } =
    useComposerDraftStore.getState();
  for (const key of Object.values(kept)) {
    const draftId = DraftId.make(key);
    const session = getDraftSession(draftId);
    if (session?.environmentId === environmentId && session.promotedTo == null)
      return { draftId, ...session };
  }
  return null;
}

/**
 * Whether the first conversation on screen may send. Where the Mate turns out to have one begun
 * elsewhere, its words move there and `opens` shows it.
 */
export function useFirstWords(input: {
  readonly draftId: DraftId | null;
  /** Nobody else could have begun one: the Mate was just born here. */
  readonly fromBirth: boolean;
  /** The Mate's own list is read. */
  readonly listed: boolean;
  /** The conversation the Mate or HQ names as its own. */
  readonly main: ScopedThreadRef | null;
  readonly opens: (thread: ScopedThreadRef) => void;
}): { readonly goes: boolean } {
  const { draftId, fromBirth, listed, main, opens } = input;
  const ownThreadId = useComposerDraftStore((state) =>
    draftId === null || fromBirth || state.getComposerDraft(draftId)?.pendingSends?.length
      ? undefined
      : state.getDraftSession(draftId)?.threadId,
  );
  const elsewhere =
    ownThreadId !== undefined && main !== null && main.threadId !== ownThreadId ? main : null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- moves the words in the render where the Mate's own list named another conversation
  useEffect(() => {
    if (draftId === null || elsewhere === null) return;
    moveFirstWords(draftId, elsewhere);
    opens(elsewhere);
  }, [draftId, elsewhere, opens]);
  return { goes: fromBirth || (listed && elsewhere === null) };
}

/**
 * What stands over the composer of a first conversation: a link not up yet is as quiet there as
 * over a conversation that stands.
 */
export function useFirstWordsVoice(
  facts: Omit<Parameters<typeof mateNoticeVoice>[0], "conversationShown" | "linkHeld">,
): WebMateVoice {
  const settles = facts.reachability !== null && settlesQuietly(facts.reachability);
  const linkHeld = useHeldFor(settles, MATE_VOICE_QUIET_MS);
  return useStandingVoice(mateNoticeVoice({ ...facts, conversationShown: true, linkHeld }));
}
