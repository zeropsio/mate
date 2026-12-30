/**
 * What becomes of a send whose person left its conversation before the composer could make it
 * (`composerHeldSends`): it waits on, goes as the composer would have sent it, or is the person's
 * again with the reason. `LeftSend` runs it.
 *
 * @module components/chat/leftSend.logic
 */
import type {
  ModelSelection,
  ProviderOptionSelection,
  RuntimeMode,
  ServerProvider,
  ThreadId,
} from "@t3tools/contracts";

import { HELD_SEND_WAIT_MS } from "../../composerHeldSends";
import type {
  ComposerSendIds,
  ComposerThreadDraftState,
  DraftThreadState,
} from "../../composerDraftStore";
import type { QueuedComposerMessage } from "../../queuedMessageStore";
import { DEFAULT_INTERACTION_MODE } from "../../types";
import type { Thread } from "../../types";
import { buildLocalDraftThread, turnSendAsk } from "../ChatView.logic";
import { getComposerPromptInjectionState, getComposerProviderState } from "./composerProviderState";
import { opensConversation, sendTitle, type SendRoute } from "./conversationSend.logic";

interface SendSettings {
  readonly modelSelection: ModelSelection;
  readonly runtimeMode: RuntimeMode;
}

/** The composer's settings at a press, and the conversation's own it showed then. */
export interface PressSettings {
  readonly picked: SendSettings;
  readonly shown: SendSettings;
}

/** The composer's settings as a press keeps them (`HeldSend.settingsKey`). */
export const heldSettingsKey = (model: ModelSelection, mode: RuntimeMode): string =>
  JSON.stringify([model, mode]);

const sameModel = (one: ModelSelection, other: ModelSelection) =>
  one.instanceId === other.instanceId &&
  one.model === other.model &&
  JSON.stringify(one.options ?? null) === JSON.stringify(other.options ?? null);

/**
 * The model and mode a late send goes with: the conversation's own now, and over them what the
 * person changed at the press, where the conversation still stands as it did then. One changed
 * elsewhere since is the newer choice and holds.
 */
export function leftSendSettings(
  press: PressSettings | undefined,
  { modelSelection, runtimeMode }: SendSettings,
): SendSettings {
  if (press === undefined) return { modelSelection, runtimeMode };
  const { picked, shown } = press;
  return {
    modelSelection: sameModel(shown.modelSelection, modelSelection)
      ? picked.modelSelection
      : modelSelection,
    runtimeMode: shown.runtimeMode === runtimeMode ? picked.runtimeMode : runtimeMode,
  };
}

/**
 * If the press waited for the connection, the draft supplies the settings once the providers are known.
 */
export function newConversationHere(input: {
  readonly draft: DraftThreadState | null;
  readonly press: PressSettings | undefined;
  readonly fallback?: SendSettings | undefined;
  readonly sendWaits?: boolean | undefined;
  readonly listRead: boolean;
  readonly listed: boolean;
}): Thread | null {
  const { draft, press } = input;
  const picked = press?.picked ?? input.fallback;
  if (!input.listRead || input.listed || picked === undefined) return null;
  if (draft === null || draft.promotedTo || input.sendWaits) return null;
  const { modelSelection, runtimeMode } = picked;
  return buildLocalDraftThread(draft.threadId, { ...draft, runtimeMode }, modelSelection);
}

/** What a message changes of its conversation's settings; undefined where it changes none. */
export function settingsChange(
  goes: SendSettings,
  thread: SendSettings,
): Partial<SendSettings> | undefined {
  const model = !sameModel(goes.modelSelection, thread.modelSelection);
  const mode = goes.runtimeMode !== thread.runtimeMode;
  if (!model && !mode) return undefined;
  return {
    ...(model ? { modelSelection: goes.modelSelection } : {}),
    ...(mode ? { runtimeMode: goes.runtimeMode } : {}),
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
  picture: "A picture could not be prepared.",
  late: "Its conversation could not be read.",
  held: "Its agent was not ready in time.",
  command: "The composer runs it as its own command.",
} as const;

type LeftSendStep = "wait" | "go" | { readonly back: string };

export function leftSendStep(input: {
  readonly readOnly: boolean;
  readonly uploadFailed: boolean;
  /** A picture's crop or marks could not be made (`picturesFailed`). */
  readonly pictureFailed: boolean;
  /** Its pictures and files are still read, prepared or uploaded. */
  readonly attachmentsWait: boolean;
  /** Where the composer would send it; null while its conversation, link or agents are not read. */
  readonly route: SendRoute | null;
  /** The Mate asks something: words that would answer it are the person's to say again. */
  readonly question: boolean;
  /** How long its conversation has not been readable since the press. */
  readonly unreadMs: number;
  /** Its agent's sign-in is still read, or its Mate still stands up. */
  readonly agentWaits: boolean;
}): LeftSendStep {
  if (input.readOnly) return { back: LEFT_SEND_WHY["read-only"] };
  if (input.pictureFailed) return { back: LEFT_SEND_WHY.picture };
  if (input.uploadFailed) return { back: LEFT_SEND_WHY.upload };
  const { route } = input;
  if (route === null)
    return input.unreadMs > HELD_SEND_WAIT_MS
      ? { back: input.agentWaits ? LEFT_SEND_WHY.held : LEFT_SEND_WHY.late }
      : "wait";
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

/**
 * The turn of a message that goes again by itself, as its page would send it: what it was told
 * with at its first send, else `fresh` (one said on a call begins in the queue). `told` is what
 * the Mate has heard once it takes it.
 */
export function leftQueuedTurn(input: {
  readonly message: Pick<QueuedComposerMessage, "agentNotes" | "vaultChanges" | "settings">;
  readonly ids: ComposerSendIds;
  readonly going: Extract<SendRoute, { kind: "turn" | "queue" }>;
  readonly thread: SendSettings & { readonly id: ThreadId };
  /** The new conversation it opens (`newConversationHere`). */
  readonly opens?: Thread | undefined;
  readonly fresh: Pick<Required<QueuedComposerMessage>, "agentNotes" | "vaultChanges"> | null;
  readonly createdAt: string;
}) {
  const { ids, going, thread, createdAt } = input;
  const { message: words } = going;
  const { agentNotes = [], vaultChanges = [] } = input.fresh ?? input.message;
  const settings = leftSendSettings(input.message.settings, thread);
  const changed = settingsChange(settings, thread);
  const title = sendTitle(words);
  return {
    sentAsk: turnSendAsk({
      trimmedPrompt: words.trimmedPrompt,
      messageId: ids.messageId,
      threadId: thread.id,
      at: createdAt,
      fromPanel: ids.fromPanel === true,
    }),
    told: { notes: agentNotes, vaultChanges: agentNotes.length > 0 ? vaultChanges : [] },
    turn: {
      commandId: ids.commandId,
      threadId: thread.id,
      ...settings,
      titleSeed: title,
      ...(input.opens === undefined
        ? {}
        : { bootstrap: opensConversation(input.opens, { title, ...settings }) }),
      ...(agentNotes.length > 0 ? { agentNotes } : {}),
      ...(changed === undefined ? {} : { changed }),
      interactionMode: DEFAULT_INTERACTION_MODE,
      ...(ids.fromPanel === true ? { fromPanel: true as const } : {}),
      ...(words.forBoard ? { forBoard: true as const } : {}),
      ...(ids.fromCall === true ? { fromCall: true as const } : {}),
      ...(ids.about === undefined ? {} : { about: ids.about }),
      ...(ids.continues === undefined ? {} : { continues: ids.continues }),
      ...(going.kind === "queue" ? { queued: true as const } : {}),
      createdAt,
    },
  };
}
