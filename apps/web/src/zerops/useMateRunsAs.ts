/**
 * What a Mate may do without asking, as its settings set it: one mode over its open conversations.
 * The mode is each conversation's own (the composer picks it for one); the settings say it where they
 * agree and write it to all. A new conversation takes the mode of the one it is opened from.
 */
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, RuntimeMode } from "@t3tools/contracts";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { failureWords } from "@t3tools/shared/failureWords";
import { AsyncResult } from "effect/reactivity";
import { useCallback, useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";

import { useComposerDraftStore } from "~/composerDraftStore";
import { useEnvironmentConversationsRead, useThreadShells } from "~/state/entities";
import { threadEnvironment } from "~/state/threads";

import { useMateCommand } from "./accountEnvironments";
import { accessConversations, nextAccess, sharedAccess } from "./mateRunsAs.logic";

export interface MateAccess {
  /** `null` where the conversations do not agree on one. */
  readonly mode: RuntimeMode | null;
  readonly pick: (mode: RuntimeMode) => void;
  /** Why the last pick did not reach every conversation, in words; `null` where it did. */
  readonly refusal: string | null;
}

/** `null` until the conversations are read, and where the Mate has none to set. */
export function useMateRunsAs(environmentId: EnvironmentId): MateAccess | null {
  const read = useEnvironmentConversationsRead(environmentId);
  const shells = useThreadShells();
  const conversations = useMemo(
    () => accessConversations(shells, environmentId),
    [environmentId, shells],
  );
  const setMode = useMateCommand(threadEnvironment.setRuntimeMode, { reportFailure: false });
  const [refusal, setRefusal] = useState<string | null>(null);
  // A mode picked in a chat goes with its next message, so it is what that chat runs as next.
  const held = useComposerDraftStore(
    useShallow((store) =>
      conversations.map(
        ({ id }) => store.getComposerDraft(scopeThreadRef(environmentId, id))?.runtimeMode ?? null,
      ),
    ),
  );
  const pick = useCallback(
    (runtimeMode: RuntimeMode) => {
      const { getComposerDraft, settleRuntimeMode } = useComposerDraftStore.getState();
      setRefusal(null);
      for (const { id, runtimeMode: current } of conversations) {
        // A pick this browser holds for the next message would win over what is set here. A chat that
        // refuses the change keeps both (its background work would end with it).
        // One picked there after this one is newer, and holds.
        const chat = scopeThreadRef(environmentId, id);
        const over = getComposerDraft(chat)?.runtimeMode ?? null;
        const drop = () => {
          if (over !== null) settleRuntimeMode(chat, over);
        };
        if (current === runtimeMode) {
          drop();
          continue;
        }
        void setMode({
          environmentId,
          input: { threadId: id, runtimeMode, createdAt: new Date().toISOString() },
        }).then((result) => {
          if (AsyncResult.isSuccess(result)) drop();
          else if (!isAtomCommandInterrupted(result))
            setRefusal(
              failureWords(squashAtomCommandFailure(result), "The Mate did not take the change."),
            );
        });
      }
    },
    [conversations, environmentId, setMode],
  );
  const mode = sharedAccess(nextAccess(conversations, held));
  return !read || mode === undefined ? null : { mode, pick, refusal };
}
