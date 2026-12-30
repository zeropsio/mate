import type { ModelCapabilities, ModelSelection, ScopedThreadRef } from "@t3tools/contracts";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { useEffect, useMemo, useRef } from "react";

import { useComposerDraftStore } from "../composerDraftStore";
import {
  draftPicksKey,
  modelSelectionKey,
  type SeenThread,
  seeThread,
  selectionToWrite,
} from "./threadModelSelection.logic.ts";

/**
 * One model selection per thread. The thread's stored selection wins: on
 * opening and whenever it changes, the tab drops its own pick, so every tab
 * shows and sends the thread's selection. A pick made here goes to the thread
 * at once; one the thread did not take is dropped, so the composer shows the
 * selection in force and the same pick goes again. Draft text stays per tab.
 */
export function useThreadModelSelection(input: {
  /** A thread the server holds; null for a local draft, which keeps its own pick. */
  readonly threadRef: ScopedThreadRef | null;
  /** The thread's stored selection; null while the thread loads. */
  readonly threadSelection: ModelSelection | null;
  /** Whether the thread is open here: until then it takes no pick. */
  readonly open: boolean;
  /** Whether the thread took it; where it did not, `write` says why. */
  readonly write: (selection: ModelSelection) => Promise<boolean>;
  /** What a model takes, so a pick of the thread's own model keeps the thread's options. */
  readonly capabilitiesFor?: (selection: ModelSelection) => ModelCapabilities | null;
}): void {
  const { threadRef, threadSelection, open, write, capabilitiesFor } = input;
  const clearModelSelection = useComposerDraftStore((store) => store.clearModelSelection);
  // Only the draft's picks: read whole, the draft made the conversation's view render for every
  // key typed into its composer. A draft with no pick reads as no draft: the first key of a draft
  // makes one, and the view rendered to learn that nothing was picked.
  const modelSelectionByProvider = useComposerDraftStore((store) => {
    const picks = threadRef
      ? store.getComposerDraft(threadRef)?.modelSelectionByProvider
      : undefined;
    return picks !== undefined && Object.keys(picks).length > 0 ? picks : undefined;
  });
  const activeProvider = useComposerDraftStore((store) =>
    threadRef ? (store.getComposerDraft(threadRef)?.activeProvider ?? null) : null,
  );
  const draft = useMemo(
    () => ({ modelSelectionByProvider, activeProvider }),
    [activeProvider, modelSelectionByProvider],
  );
  const threadKey = modelSelectionKey(threadSelection);

  const seen = useRef<SeenThread>({
    refKey: null,
    threadKey: null,
    written: [],
    picksAtOpen: null,
  });
  useEffect(() => {
    const refKey = threadRef ? scopedThreadKey(threadRef) : null;
    const picks = draftPicksKey(draft);
    const { foreign, ...now } = seeThread(seen.current, {
      refKey,
      threadKey,
      open,
      picks,
    });
    seen.current = now;
    if (!threadRef || !threadSelection || now.threadKey === null) return;
    if (foreign) {
      // The thread's selection wins over this tab's pick.
      clearModelSelection(threadRef);
      return;
    }
    const next = selectionToWrite({
      threadChanged: false,
      draft,
      threadSelection,
      capabilitiesFor,
    });
    if (next === null) return;
    const stillCurrent = () =>
      draftPicksKey(useComposerDraftStore.getState().getComposerDraft(threadRef)) === picks;
    if (next === "clear") {
      if (now.written.length === 0 && stillCurrent()) clearModelSelection(threadRef);
      return;
    }
    const nextKey = modelSelectionKey(next);
    if (nextKey === null || nextKey === now.written.at(-1)?.key) return;
    const pending = { key: nextKey };
    seen.current = { ...now, written: [...now.written, pending] };
    void write(next).then((taken) => {
      if (taken || seen.current.refKey !== refKey) return;
      const { written } = seen.current;
      const index = written.indexOf(pending);
      if (index === -1) return;
      seen.current = { ...seen.current, written: written.filter((pick) => pick !== pending) };
      if (index === written.length - 1 && stillCurrent()) clearModelSelection(threadRef);
    });
  }, [
    capabilitiesFor,
    clearModelSelection,
    draft,
    open,
    threadKey,
    threadRef,
    threadSelection,
    write,
  ]);
}
