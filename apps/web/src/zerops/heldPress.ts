/**
 * A Send pressed before its Mate can take it (`PressedAhead`), kept with its draft. A composer on
 * screen lets its own go; `HeldPressSender` sends one whose composer is not there.
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type {
  ModelSelection,
  ProviderDriverKind,
  ScopedThreadRef,
  ServerProviderModel,
} from "@t3tools/contracts";
import { resolvePromptInjectedEffort } from "@t3tools/shared/model";
import { useEffect } from "react";
import { create } from "zustand";

import type { DraftId } from "../composerDraftId";
import { useComposerDraftStore } from "../composerDraftStore";
import { newCommandId, newMessageId } from "../lib/utils";
import { getProviderModelCapabilities } from "../providerModels";
import type { PressedAhead } from "./heldPressRecord";

type Target = ScopedThreadRef | DraftId;

/** The conversations whose composers stand on screen in this tab. */
export const useComposersOnScreen = create<{ readonly keys: readonly string[] }>(() => ({
  keys: [],
}));

function composerOnScreen(target: Target): () => void {
  const key = typeof target === "string" ? target : scopedThreadKey(target);
  useComposersOnScreen.setState(({ keys }) => ({ keys: [...keys, key] }));
  return () =>
    useComposersOnScreen.setState(({ keys }) => {
      const at = keys.indexOf(key);
      return { keys: keys.filter((_, index) => index !== at) };
    });
}

/**
 * The press this composer holds. One that waits for pictures still being read, or for its uploads
 * alone, ends with the composer; one that waits for its Mate outlives it.
 */
export function useHeldPress(target: Target, stillReading: () => boolean): PressedAhead | null {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tells the tab which composer stands on screen, for as long as it does
  useEffect(() => {
    const leave = composerOnScreen(target);
    return () => {
      leave();
      const drafts = useComposerDraftStore.getState();
      const press = drafts.getComposerDraft(target)?.heldPress;
      if (press !== undefined && (press.settingsKey !== null || stillReading()))
        drafts.setHeldPress(target, null);
    };
  }, [stillReading, target]);
  return useComposerDraftStore((store) => store.getComposerDraft(target)?.heldPress ?? null);
}

/** Keeps a press made now, with ids of its own and the model `shown` then; `null` takes it back. */
export function keepPress(
  target: Target,
  press: Pick<PressedAhead, "intent" | "settingsKey"> | null,
  shown: {
    /** Empty until the Mate's models are known. */
    readonly models: ReadonlyArray<ServerProviderModel>;
    readonly model: string;
    readonly provider: ProviderDriverKind;
    readonly selection: ModelSelection;
    readonly effort: string | null;
  },
): void {
  const { models, model, provider, selection, effort } = shown;
  useComposerDraftStore.getState().setHeldPress(
    target,
    press === null
      ? null
      : {
          ...press,
          at: Date.now(),
          commandId: newCommandId(),
          messageId: newMessageId(),
          model:
            models.length === 0
              ? null
              : {
                  selection,
                  promptEffort:
                    resolvePromptInjectedEffort(
                      getProviderModelCapabilities(models, model, provider),
                      effort,
                    ) ?? null,
                },
        },
  );
}
