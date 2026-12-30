/**
 * What a Mate may do without asking, as its settings set it: one mode over its open conversations.
 * The mode is each conversation's own (the composer picks it for one); the settings say it where they
 * agree and write it to all. A new conversation takes the mode of the one it is opened from.
 */
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, RuntimeMode } from "@t3tools/contracts";
import { AsyncResult } from "effect/reactivity";
import { useCallback, useMemo } from "react";

import { useComposerDraftStore } from "~/composerDraftStore";
import { useEnvironmentConversationsRead, useThreadShells } from "~/state/entities";
import { threadEnvironment } from "~/state/threads";

import { useMateCommand } from "./accountEnvironments";
import { accessConversations, sharedAccess } from "./mateRunsAs.logic";

export interface MateAccess {
  /** `null` where the conversations do not agree on one. */
  readonly mode: RuntimeMode | null;
  readonly pick: (mode: RuntimeMode) => void;
}

/** `null` until the conversations are read, and where the Mate has none to set. */
export function useMateRunsAs(environmentId: EnvironmentId): MateAccess | null {
  const read = useEnvironmentConversationsRead(environmentId);
  const shells = useThreadShells();
  const conversations = useMemo(
    () => accessConversations(shells, environmentId),
    [environmentId, shells],
  );
  const setMode = useMateCommand(threadEnvironment.setRuntimeMode);
  const pick = useCallback(
    (runtimeMode: RuntimeMode) => {
      const { setRuntimeMode } = useComposerDraftStore.getState();
      for (const { id, runtimeMode: current } of conversations) {
        // A pick this browser holds for the next message would win over what is set here. A chat that
        // refuses the change keeps both (its background work would end with it).
        const drop = () => setRuntimeMode(scopeThreadRef(environmentId, id), null);
        if (current === runtimeMode) {
          drop();
          continue;
        }
        void setMode({
          environmentId,
          input: { threadId: id, runtimeMode, createdAt: new Date().toISOString() },
        }).then((result) => {
          if (AsyncResult.isSuccess(result)) drop();
        });
      }
    },
    [conversations, environmentId, setMode],
  );
  const mode = sharedAccess(conversations);
  return !read || mode === undefined ? null : { mode, pick };
}
