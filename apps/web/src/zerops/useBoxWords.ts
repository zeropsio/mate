/**
 * What is typed to a Mate in the jump box, told to `boxWords` while the box is open, so it waits at
 * that Mate when the box goes away by itself. If the Mate leaves the menu, a notice shows the words.
 *
 * @module zerops/useBoxWords
 */
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { ThreadId } from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import { useEffect } from "react";

import { closeBoxWords, hideBoxWords, keepBoxWords, setBoxWords } from "./boxWords";
import { useHeldWords, wordsGoingTo } from "./heldWords";
import { mateEnvironmentOf } from "./useZeropsMates";

/** A Mate as the jump box lists it. */
interface BoxMate {
  readonly projectId: string;
  readonly name: string;
  readonly conversation: { readonly threadId: string } | undefined;
}

export function useBoxWords(
  {
    draft,
    setDraft,
    targetId,
    setTargetId,
  }: {
    readonly draft: { readonly projectId: string; readonly text: string } | null;
    readonly setDraft: (draft: null) => void;
    readonly targetId: string | null;
    readonly setTargetId: (targetId: null) => void;
  },
  at: {
    readonly open: boolean;
    readonly close: () => void;
    readonly target: BoxMate | undefined;
    readonly words: string;
    /** The menu's Mates, once it named them. */
    readonly listed: ReadonlyArray<BoxMate> | null;
  },
): void {
  const { open, close, target, words, listed } = at;
  const projectId = target?.projectId;
  const name = target?.name ?? "";
  const threadId = target?.conversation?.threadId;
  const environmentId = useAtomValue(mateEnvironmentOf(projectId ?? "")) ?? null;
  const writtenTo = draft?.projectId;
  // Pressed Send, and the box left the Mate: `useHeldWordsSend` sees to them, whatever comes of it.
  const sent = useHeldWords(
    ({ byProject }) =>
      projectId === undefined &&
      writtenTo !== undefined &&
      wordsGoingTo(byProject, writtenTo)?.text === draft?.text.trim(),
  );
  useEffect(() => {
    if (!open) closeBoxWords();
    else if (sent) {
      setBoxWords(null);
      setDraft(null);
    } else if (projectId === undefined) hideBoxWords();
    else
      setBoxWords({
        projectId,
        name,
        threadRef:
          environmentId === null || threadId === undefined
            ? null
            : scopeThreadRef(environmentId, ThreadId.make(threadId)),
        text: words,
        close,
      });
  }, [close, environmentId, name, open, projectId, sent, setDraft, threadId, words]);
  useEffect(() => closeBoxWords, []);

  const gone =
    writtenTo !== undefined &&
    listed !== null &&
    !listed.some((mate) => mate.projectId === writtenTo);
  useEffect(() => {
    if (!gone) return;
    keepBoxWords("gone");
    setDraft(null);
    if (targetId === writtenTo) setTargetId(null);
  }, [gone, setDraft, setTargetId, targetId, writtenTo]);
}
