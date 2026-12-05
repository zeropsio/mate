import type { ThreadId } from "@t3tools/contracts";
import { parseCodexFeedbackCommand } from "@t3tools/client-runtime/state/threads";
import { applyClaudePromptEffortPrefix, resolvePromptInjectedEffort } from "@t3tools/shared/model";
import { IMAGE_ONLY_BOOTSTRAP_PROMPT } from "@t3tools/shared/userAsk";
import { isUsageLimitsCommand } from "@t3tools/shared/usageLimits";
import { boardCommandWords, isStandaloneMcpCommand } from "../../composer-logic";
import type { DraftThreadEnvMode } from "../../composerDraftStore";
import { materializePicturePrompt } from "../../lib/composerPictures";
import { appendTerminalContextsToPrompt } from "../../lib/terminalContext";
import { getProviderModelCapabilities } from "../../providerModels";
import type { QueuedComposerMessage } from "../../queuedMessageStore";
import { appendReviewCommentsToPrompt } from "../../reviewCommentContext";
import type { Project, SessionPhase, Thread, ThreadShell } from "../../types";
import { deriveComposerSendState } from "../ChatView.logic";
import { crewMessageCommand, type CrewMessageCommand } from "../zerops/crew/crewComposerSend";
import type { ChatComposerHandle } from "./ChatComposer";
import { getComposerPromptLengthValidationMessage } from "./composerSubmission";

type SendComposer = Omit<
  ReturnType<ChatComposerHandle["getSendContext"]>,
  "prompt" | "selectedModelOptionsForDispatch"
>;

interface SendRouteInput {
  prompt: string;
  hasNonPromptContent: boolean;
  usageLimitsOffered: boolean;
  thread: Thread | undefined;
  crew: ThreadShell["crew"];
  project: Pick<Project, "id" | "environmentId" | "workspaceRoot"> | null;
  composer: SendComposer | undefined;
  queuedMessage: QueuedComposerMessage | undefined;
  conversationBusy: boolean;
  pendingSend: boolean;
  environmentUnavailable: boolean;
  linkNoticeSpeaks: boolean;
  pendingQuestion: boolean;
  mateName: string | undefined;
  admission: { canSend: boolean; sendBlockReason: string | null };
  isServerThread: boolean;
  phase: SessionPhase;
  followUpBehavior: "queue" | "steer";
  envMode: DraftThreadEnvMode;
  branch: string | null;
}

type RefusalEffect =
  | { kind: "warning"; title: string; description: string }
  | { kind: "advance-question" }
  | { kind: "empty"; expiredTerminalContextCount: number }
  | { kind: "thread-error"; threadId: ThreadId }
  | { kind: "provider-input" };

type RefusedSend = { kind: "refused"; why: string; effect?: RefusalEffect };

interface PreparedSend {
  thread: NonNullable<SendRouteInput["thread"]>;
  project: NonNullable<SendRouteInput["project"]>;
  promptTyped: string;
  promptForSend: string;
  trimmedPrompt: string;
  forBoard: boolean;
  images: SendComposer["images"];
  files: SendComposer["files"];
  terminalContexts: SendComposer["terminalContexts"];
  reviewComments: SendComposer["reviewComments"];
  expiredTerminalContextCount: number;
  outgoingText: string;
  selectedModel: SendComposer["selectedModel"];
  modelSelection: SendComposer["selectedModelSelection"];
  firstMessage: boolean;
  baseBranchForWorktree: string | null;
}

export type SendRoute =
  | { kind: "local-command" }
  | { kind: "mcp" }
  | {
      kind: "feedback";
      threadId: ThreadId;
      text: string;
      command: NonNullable<ReturnType<typeof parseCodexFeedbackCommand>>;
    }
  | RefusedSend
  | { kind: "queue"; message: PreparedSend }
  | { kind: "crew"; message: PreparedSend; command: CrewMessageCommand }
  | { kind: "turn"; message: PreparedSend };

function refused(why: string, effect?: RefusalEffect): RefusedSend {
  return effect === undefined ? { kind: "refused", why } : { kind: "refused", why, effect };
}

/** Choose where a composer send goes from the evidence at the press. */
export function sendRoute(input: SendRouteInput): SendRoute {
  const { thread, project, composer, queuedMessage } = input;
  // The composer's own commands run even when the Mate cannot take a turn.
  if (!queuedMessage && !input.hasNonPromptContent) {
    if (input.usageLimitsOffered && isUsageLimitsCommand(input.prompt))
      return { kind: "local-command" };
    if (isStandaloneMcpCommand(input.prompt)) return { kind: "mcp" };
  }
  if (!thread || input.conversationBusy || (!queuedMessage && input.pendingSend)) {
    return refused("Its conversation could not send yet.");
  }
  if (input.environmentUnavailable) {
    return refused(
      "Not connected: message not sent.",
      input.linkNoticeSpeaks
        ? undefined
        : {
            kind: "warning",
            title: "Not connected: message not sent",
            description: "Reconnecting to the environment. Try again once it is connected.",
          },
    );
  }
  if (input.pendingQuestion) {
    // A replay waits for the answer. Only a press in the composer can advance it.
    return refused(
      `${input.mateName ?? "This Mate"} is waiting for your answer.`,
      queuedMessage ? undefined : { kind: "advance-question" },
    );
  }
  if (!input.admission.canSend) {
    return refused(input.admission.sendBlockReason ?? "Its Mate takes no turn now.");
  }
  if (!composer?.providerAvailable) return refused("Its agent is not available to send it.");

  const { images, files = [], terminalContexts, reviewComments } = queuedMessage ?? composer;
  const promptTyped = queuedMessage?.prompt ?? input.prompt;
  const boardWords = boardCommandWords(promptTyped);
  const prompt = boardWords ?? promptTyped;
  const {
    trimmedPrompt,
    sendableTerminalContexts,
    expiredTerminalContextCount,
    hasSendableContent,
  } = deriveComposerSendState({
    prompt,
    imageCount: images.length + files.length,
    terminalContexts,
    elementContextCount: reviewComments.length,
  });
  if (
    !queuedMessage &&
    composer.selectedProvider === "codex" &&
    images.length === 0 &&
    files.length === 0 &&
    sendableTerminalContexts.length === 0 &&
    reviewComments.length === 0
  ) {
    const command = parseCodexFeedbackCommand(trimmedPrompt);
    if (command) {
      if (!input.isServerThread || thread.session === null) {
        return refused("Start a Codex thread first.", {
          kind: "warning",
          title: "Start a Codex thread first",
          description: "Send a message before you submit feedback.",
        });
      }
      return { kind: "feedback", threadId: thread.id, text: trimmedPrompt, command };
    }
  }
  if (!hasSendableContent)
    return refused("There was nothing to send.", { kind: "empty", expiredTerminalContextCount });
  if (!project) {
    return refused("Choose a project first.", {
      kind: "warning",
      title: "Choose a project first",
      description: "This draft no longer points to an available project.",
    });
  }
  const firstMessage = !input.isServerThread || thread.messages.length === 0;
  const shouldCreateWorktree = firstMessage && input.envMode === "worktree" && !thread.worktreePath;
  if (shouldCreateWorktree && !input.branch) {
    return refused("Select a base branch before sending in New worktree mode.", {
      kind: "thread-error",
      threadId: thread.id,
    });
  }

  // A send may outlive edits to the composer. It keeps the content read at this press.
  const messageImages = [...images];
  const messageFiles = [...files];
  const text =
    appendReviewCommentsToPrompt(
      appendTerminalContextsToPrompt(
        materializePicturePrompt(prompt, messageImages, messageFiles),
        sendableTerminalContexts,
      ),
      reviewComments,
    ) || IMAGE_ONLY_BOOTSTRAP_PROMPT;
  const caps = getProviderModelCapabilities(
    composer.selectedProviderModels,
    composer.selectedModel,
    composer.selectedProvider,
  );
  const outgoingText = applyClaudePromptEffortPrefix(
    text,
    resolvePromptInjectedEffort(caps, composer.selectedPromptEffort) ?? null,
  );
  const invalid = getComposerPromptLengthValidationMessage(outgoingText);
  if (invalid !== null) return refused(invalid, { kind: "provider-input" });

  const message: PreparedSend = {
    thread,
    project,
    promptTyped,
    promptForSend: prompt,
    trimmedPrompt,
    forBoard: boardWords !== null,
    images: messageImages,
    files: messageFiles,
    terminalContexts: [...sendableTerminalContexts],
    reviewComments: [...reviewComments],
    expiredTerminalContextCount,
    outgoingText,
    selectedModel: composer.selectedModel,
    modelSelection: composer.selectedModelSelection,
    firstMessage,
    baseBranchForWorktree: shouldCreateWorktree ? input.branch : null,
  };
  // The crew engine holds a crewmate's messages itself, even during a running turn.
  const command = crewMessageCommand({ crew: input.crew }, { text, attachments: [] });
  if (command !== null) return { kind: "crew", message, command };
  if (!queuedMessage && input.phase === "running" && input.followUpBehavior === "queue") {
    return { kind: "queue", message };
  }
  return { kind: "turn", message };
}
