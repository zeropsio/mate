/**
 * The one Stop every control of a Mate's conversation sends (`conversationStop.logic`): the press,
 * held in this tab for as long as its words are true, and the engine's Stop with no run named —
 * the engine stops whatever runs, its turn and the work it started.
 *
 * @module zerops/conversationStop
 */
import { engineRefusalCode } from "@t3tools/client-runtime/data";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
  type AtomCommandResult,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useCallback } from "react";
import { create } from "zustand";

import { giveBackQueued } from "~/components/chat/restoreQueued";
import { threadEnvironment } from "~/state/threads";

import { useMateCommand } from "./accountEnvironments";
import { onAccountLifetimeClose } from "./accountLifetime";
import { stopRefusal, type StopPress } from "./conversationStop.logic";

interface StopPressState {
  readonly presses: Readonly<Record<string, StopPress>>;
  readonly press: (threadKey: string, press: StopPress) => void;
  readonly clear: (threadKey: string) => void;
}

export const useStopPressStore = create<StopPressState>((set) => ({
  presses: {},
  press: (threadKey, press) => {
    set((state) => ({ presses: { ...state.presses, [threadKey]: press } }));
  },
  clear: (threadKey) => {
    set((state) => {
      if (state.presses[threadKey] === undefined) return state;
      const { [threadKey]: _cleared, ...presses } = state.presses;
      return { presses };
    });
  },
}));

onAccountLifetimeClose(() => {
  useStopPressStore.setState({ presses: {} });
});

/** The Stop pressed in this tab on a conversation, by its scoped thread key. */
export function useStopPress(threadKey: string | null | undefined): StopPress | null {
  return useStopPressStore((state) =>
    threadKey == null ? null : (state.presses[threadKey] ?? null),
  );
}

type StopAnswer =
  | { readonly kind: "taken" }
  | { readonly kind: "refused"; readonly reason: string }
  /** It never reached the Mate: nothing was asked, nothing is said. */
  | { readonly kind: "dropped" };

interface StopTarget {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  /** The conversation's latest turn as the control drew it: its Stop's words belong to it. */
  readonly turnId: string | null;
  /** That turn was over: the Stop ends the work it left running (`StopPress.turnOver`). */
  readonly turnOver?: boolean;
  /** The runs of the person's words the control drew waiting: it gives them back. */
  readonly waiting?: ReadonlyArray<string>;
}

type Interrupt = (ask: {
  readonly environmentId: EnvironmentId;
  readonly input: {
    readonly threadId: ThreadId;
    readonly expectTurnId?: string;
    readonly waiting?: ReadonlyArray<string>;
  };
}) => Promise<AtomCommandResult<unknown, unknown>>;

/**
 * Stops a conversation's turn and everything it started. What this tab had not sent goes back into
 * the conversation's box first, whichever view is open: it would go out as the stopped turn settles.
 */
export async function stopConversation(
  interrupt: Interrupt,
  target: StopTarget,
): Promise<StopAnswer> {
  const conversation = scopeThreadRef(target.environmentId, target.threadId);
  const store = useStopPressStore.getState();
  const key = scopedThreadKey(conversation);
  const turnOver = target.turnOver === true;
  giveBackQueued(conversation);
  store.press(key, { turnId: target.turnId, refused: null, turnOver });
  const result = await interrupt({
    environmentId: target.environmentId,
    // The turn it saw at work: a Stop delayed on the link never stops the next turn.
    input: {
      threadId: target.threadId,
      ...(target.turnId === null ? {} : { expectTurnId: target.turnId }),
      ...(target.waiting === undefined ? {} : { waiting: target.waiting }),
    },
  });
  if (result._tag !== "Failure") return { kind: "taken" };
  if (isAtomCommandInterrupted(result)) {
    store.clear(key);
    return { kind: "dropped" };
  }
  const failure = squashAtomCommandFailure(result);
  const code = engineRefusalCode(failure);
  // The turn it named had ended: nothing stopped, and the press says so over what runs now.
  if (code === "run-ended") {
    store.press(key, { turnId: target.turnId, refused: null, turnOver, ended: true });
    return { kind: "taken" };
  }
  const reason = stopRefusal(code, failure);
  if (reason === null) return { kind: "taken" };
  store.press(key, { turnId: target.turnId, refused: reason, turnOver });
  return { kind: "refused", reason };
}

/** The one Stop, for any control (`stopConversation`). */
export function useStopConversation(): (target: StopTarget) => Promise<StopAnswer> {
  const interrupt = useMateCommand(threadEnvironment.interruptTurn, { reportFailure: false });
  return useCallback((target) => stopConversation(interrupt, target), [interrupt]);
}
