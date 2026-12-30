import type { ModelSelection, RuntimeMode, ThreadId } from "@t3tools/contracts";
import { parseCodexFeedbackCommand } from "@t3tools/client-runtime/state/threads";
import { applyClaudePromptEffortPrefix, resolvePromptInjectedEffort } from "@t3tools/shared/model";
import { IMAGE_ONLY_BOOTSTRAP_PROMPT, isSlashCommand } from "@t3tools/shared/userAsk";
import { isUsageLimitsCommand } from "@t3tools/shared/usageLimits";
import { boardCommandWords, isStandaloneMcpCommand } from "../../composer-logic";
import { materializePicturePrompt } from "../../lib/composerPictures";
import {
  appendTerminalContextsToPrompt,
  formatTerminalContextLabel,
} from "../../lib/terminalContext";
import { getProviderModelCapabilities } from "../../providerModels";
import type { QueuedComposerMessage } from "../../queuedMessageStore";
import { appendReviewCommentsToPrompt } from "../../reviewCommentContext";
import {
  DEFAULT_INTERACTION_MODE,
  type Project,
  type SessionPhase,
  type Thread,
  type ThreadShell,
} from "../../types";
import { deriveComposerSendState } from "../ChatView.logic";
import { crewMessageCommand, type CrewMessageCommand } from "../zerops/crew/crewComposerSend";
import type { ChatComposerHandle } from "./ChatComposer";
import { getComposerPromptLengthValidationMessage } from "./composerSubmission";
import { conversationTitle } from "./conversationTitle";

type SendComposer = Omit<
  ReturnType<ChatComposerHandle["getSendContext"]>,
  "prompt" | "selectedModelOptionsForDispatch"
>;

/**
 * The ids a composer's send goes with, and the Draft its words are about (`aimComposer`). A call's
 * words are the person's own: they go about what the composer is aimed at, as a press on Send does;
 * a page's ask says itself what it is about.
 */
export function composerSendIds<Ids extends { readonly fromCall?: true }, About>(input: {
  readonly given: Ids | undefined;
  readonly aim: About | undefined;
  readonly mint: () => NoInfer<Ids>;
}): { readonly ids: Ids | (Ids & { readonly about: About }); readonly aimed: About | undefined } {
  const { given, aim } = input;
  if (given !== undefined && given.fromCall !== true) return { ids: given, aimed: undefined };
  const ids = given ?? input.mint();
  return { ids: aim === undefined ? ids : { ...ids, about: aim }, aimed: aim };
}

/** What stays of a message until it lands: a page that goes before then gives it back. */
export function savedSendOf<Id, Image, Kept, Attached, Terminal, Comment, About, Back>(
  message: {
    readonly promptTyped: string;
    readonly images: Image[];
    readonly files: Attached[];
    readonly terminalContexts: Terminal[];
    readonly reviewComments: Comment[];
  },
  messageId: Id,
  savedPictures: Kept[],
  /** What it is about, and the change HQ sends back once it is out. */
  aim: { readonly about?: About | undefined; readonly sendsBack?: Back | undefined } = {},
) {
  const { promptTyped, images, files, terminalContexts, reviewComments } = message;
  const { about, sendsBack } = aim;
  return {
    messageId,
    ...(about === undefined ? {} : { about }),
    ...(sendsBack === undefined ? {} : { sendsBack }),
    content: {
      prompt: promptTyped,
      images,
      persistedAttachments: savedPictures,
      nonPersistedImageIds: [],
      files,
      terminalContexts,
      reviewComments,
    },
  };
}

/** What a conversation this message opens is called. */
export function sendTitle(
  message: Pick<PreparedSend, "trimmedPrompt" | "images" | "files" | "terminalContexts">,
): string {
  const { trimmedPrompt, images, files, terminalContexts } = message;
  // A slash command is an instruction to the harness, not the thread's
  // subject: the title waits for the first real ask.
  if (trimmedPrompt !== "" && !isSlashCommand(trimmedPrompt))
    return conversationTitle(trimmedPrompt);
  if (images[0]?.name) return conversationTitle(`Image: ${images[0].name}`);
  if (files[0]) return conversationTitle(`File: ${files[0].name}`);
  if (terminalContexts[0])
    return conversationTitle(formatTerminalContextLabel(terminalContexts[0]));
  return "New thread";
}

/** What a new conversation's first message makes it as: from its own page, or again from another. */
export const opensConversation = (
  {
    projectId,
    branch,
    worktreePath,
    createdAt,
  }: Pick<Thread, "projectId" | "branch" | "worktreePath" | "createdAt">,
  goes: {
    readonly title: string;
    readonly modelSelection: ModelSelection;
    readonly runtimeMode: RuntimeMode;
  },
) => ({
  createThread: {
    ...{ projectId, ...goes, interactionMode: DEFAULT_INTERACTION_MODE },
    ...{ branch, worktreePath, createdAt },
  },
});

/** Who sends a queued message: a call's is the person's own, mid-turn as they set theirs to go. */
export function queuedSentBy(
  { fromCall, retries }: { readonly fromCall?: true; readonly retries?: number },
  followUps: "queue" | "steer",
): "person" | "queue" {
  return fromCall === true && retries === undefined && followUps === "steer" ? "person" : "queue";
}

/**
 * Whether an open question holds a message back. What is typed answers it; an order said on a call
 * goes beside one the work does not wait on, as the answer goes by itself there.
 */
export function heldByQuestion(
  fromCall: boolean,
  asked: boolean,
  questionStopsWork: boolean,
): boolean {
  return asked && (questionStopsWork || !fromCall);
}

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
  followUps: "queue" | "steer";
  /** The person's own send, or a queued message the drain sends again (`onSend`'s `sentBy`). */
  sentBy: "person" | "queue";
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

/**
 * Whether what a send needs of its conversation is still being read: its messages, or the Mate's
 * project, which can arrive after them on a fresh load. A press waits for both. A project missing
 * once the Mate's list was read is gone, and the send says so (`sendRoute`).
 */
export function conversationStillRead(input: {
  readonly messagesLoading: boolean;
  readonly projectKnown: boolean;
  readonly projectsRead: boolean;
}): boolean {
  return input.messagesLoading || (!input.projectKnown && !input.projectsRead);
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
  };
  // The crew engine holds a crewmate's messages itself, even during a running turn.
  const command = crewMessageCommand({ crew: input.crew }, { text, attachments: [] });
  if (command !== null) return { kind: "crew", message, command };
  // A message the person queues mid-turn goes to the Mate now, as its next run: the Mate holds it
  // whatever becomes of the tab. So does one the tab sends again after its send was interrupted:
  // it never waits for the turn's end in the tab, nor lands in the turn as a late steer.
  const queues = queuedMessage ? input.sentBy === "queue" : input.followUps === "queue";
  if (input.phase === "running" && queues) {
    return { kind: "queue", message };
  }
  return { kind: "turn", message };
}
