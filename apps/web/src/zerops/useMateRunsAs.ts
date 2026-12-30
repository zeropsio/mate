/**
 * What a Mate may do without asking, as its settings set it: one mode over its open conversations.
 * The mode is each conversation's own (the composer picks it for one); the settings say it where they
 * agree and write it to all. A new conversation takes the mode of the one it is opened from.
 */
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, RuntimeMode } from "@t3tools/contracts";
import { useCallback, useMemo } from "react";

import { useComposerDraftStore } from "~/composerDraftStore";
import { useThreadShells } from "~/state/entities";
import { threadEnvironment } from "~/state/threads";

import { useMateCommand } from "./accountEnvironments";
import { accessConversations, sharedAccess } from "./mateRunsAs.logic";

export function useMateRunsAs(environmentId: EnvironmentId) {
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
        // A pick this browser holds for the next message would win over what is set here.
        setRuntimeMode(scopeThreadRef(environmentId, id), null);
        if (current === runtimeMode) continue;
        void setMode({
          environmentId,
          input: { threadId: id, runtimeMode, createdAt: new Date().toISOString() },
        });
      }
    },
    [conversations, environmentId, setMode],
  );
  const mode = sharedAccess(conversations);
  return mode === undefined ? null : { mode, pick };
}
