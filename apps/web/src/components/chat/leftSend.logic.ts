/**
 * What becomes of a send whose person left its conversation before the composer could make it
 * (`composerHeldSends`): it waits on, goes as the composer would have sent it, or is the person's
 * again with the reason. `LeftSend` runs it.
 *
 * @module components/chat/leftSend.logic
 */
import {
  ModelSelection,
  RuntimeMode,
  type ProviderOptionSelection,
  type ServerProvider,
} from "@t3tools/contracts";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { HELD_SEND_WAIT_MS, type HeldSend } from "../../composerHeldSends";
import type { ComposerThreadDraftState } from "../../composerDraftStore";
import { getComposerPromptInjectionState, getComposerProviderState } from "./composerProviderState";
import type { SendRoute } from "./conversationSend.logic";

const settingsOfPress = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Tuple([ModelSelection, RuntimeMode])),
);

/** The composer's settings as a press keeps them (`HeldSend.settingsKey`). */
export const heldSettingsKey = (model: ModelSelection, mode: RuntimeMode): string =>
  JSON.stringify([model, mode]);

/**
 * The model and mode it goes with: those of the press where it kept them, else the conversation's
 * own. A model picked while the conversation was still opening stays the composer's pick.
 */
export function leftSendSettings(
  held: Pick<HeldSend, "settingsKey">,
  thread: { readonly modelSelection: ModelSelection; readonly runtimeMode: RuntimeMode },
): { readonly modelSelection: ModelSelection; readonly runtimeMode: RuntimeMode } {
  const pressed =
    held.settingsKey === null
      ? undefined
      : Option.getOrUndefined(settingsOfPress(held.settingsKey));
  return {
    modelSelection: pressed?.[0] ?? thread.modelSelection,
    runtimeMode: pressed?.[1] ?? thread.runtimeMode,
  };
}

/** The draft as its composer would hand it to `sendRoute`, on the agent it goes to. */
export function leftSendComposer(
  draft: Pick<
    ComposerThreadDraftState,
    "prompt" | "images" | "files" | "terminalContexts" | "reviewComments"
  >,
  selection: ModelSelection,
  providers: ReadonlyArray<ServerProvider>,
) {
  const provider = providers.find(({ instanceId }) => instanceId === selection.instanceId);
  if (provider === undefined) return undefined;
  const options: ReadonlyArray<ProviderOptionSelection> | undefined = selection.options;
  return {
    images: draft.images,
    files: draft.files,
    terminalContexts: draft.terminalContexts,
    reviewComments: draft.reviewComments,
    selectedPromptEffort: getComposerProviderState({
      provider: provider.driver,
      model: selection.model,
      models: provider.models,
      promptInjectionState: getComposerPromptInjectionState(draft.prompt),
      modelOptions: options,
    }).promptEffort,
    selectedModelSelection: selection,
    providerAvailable: provider.enabled,
    selectedProvider: provider.driver,
    selectedModel: selection.model,
    selectedProviderModels: provider.models,
  };
}

export const LEFT_SEND_WHY = {
  "read-only": "Only the person who signed it in writes to it.",
  upload: "An attachment did not upload.",
  late: "Its conversation could not be read.",
  command: "The composer runs it as its own command.",
} as const;

type LeftSendStep = "wait" | "go" | { readonly back: string };

export function leftSendStep(input: {
  readonly readOnly: boolean;
  readonly uploadFailed: boolean;
  /** Its pictures and files are still read, prepared or uploaded. */
  readonly attachmentsWait: boolean;
  /** Where the composer would send it; null while its conversation, link or agents are not read. */
  readonly route: SendRoute | null;
  /** The Mate asks something: words that would answer it are the person's to say again. */
  readonly question: boolean;
  /** How long its conversation has not been readable since the press. */
  readonly unreadMs: number;
}): LeftSendStep {
  if (input.readOnly) return { back: LEFT_SEND_WHY["read-only"] };
  if (input.uploadFailed) return { back: LEFT_SEND_WHY.upload };
  const { route } = input;
  if (route === null)
    return input.unreadMs > HELD_SEND_WAIT_MS ? { back: LEFT_SEND_WHY.late } : "wait";
  // Before its pictures are there it is not whole: only a question ends it sooner.
  if (input.attachmentsWait && !input.question) return "wait";
  switch (route.kind) {
    case "turn":
    case "queue":
    case "crew":
      return "go";
    case "refused":
      return { back: route.why };
    default:
      return { back: LEFT_SEND_WHY.command };
  }
}

/**
 * What a message that goes again by itself does while its person is elsewhere: it waits for its
 * time, its Mate and its attachments, and goes. A crew takes no message twice, so one of its waits
 * for its page.
 */
export function leftQueuedStep(input: {
  readonly againAt: number | undefined;
  readonly nowMs: number;
  /** Something asked waits on the person, or the message before it is not taken yet. */
  readonly blocked: boolean;
  readonly uploadFailed: boolean;
  readonly attachmentsWait: boolean;
  readonly route: SendRoute | null;
}): "wait" | "go" | "upload-failed" {
  const { route } = input;
  if (input.blocked || input.nowMs < (input.againAt ?? 0)) return "wait";
  if (route?.kind !== "turn" && route?.kind !== "queue") return "wait";
  if (input.uploadFailed) return "upload-failed";
  return input.attachmentsWait ? "wait" : "go";
}
