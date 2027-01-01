import type {
  ChatAttachment as ContractChatAttachment,
  ChatFileAttachment,
  ChatImageAttachment as ContractChatImageAttachment,
  CrewCard as ContractCrewCard,
  MateMessageFrom,
  MateMessageItem,
  MateTaskMessage,
  MateTaskSource,
  MessageAbout,
  OrchestrationMessage,
  OrchestrationSession,
  ProviderInteractionMode,
  RuntimeMode,
} from "@t3tools/contracts";
import type {
  EnvironmentProject,
  EnvironmentThread,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/shell";

import type { MessageWaitsFor } from "@t3tools/client-runtime/data";

export type SessionPhase = "disconnected" | "connecting" | "ready" | "running";
export const DEFAULT_RUNTIME_MODE: RuntimeMode = "full-access";

export const DEFAULT_INTERACTION_MODE: ProviderInteractionMode = "default";
export const DEFAULT_THREAD_TERMINAL_HEIGHT = 280;
export const DEFAULT_THREAD_TERMINAL_ID = "term-1";
export const MAX_TERMINALS_PER_GROUP = 4;

export interface ThreadTerminalGroup {
  id: string;
  terminalIds: string[];
  splitDirection?: "horizontal" | "vertical";
}

export interface ChatImageAttachment extends ContractChatImageAttachment {
  readonly previewUrl?: string;
  /** The sent picture's local preview, drawn under the Mate's copy until that has loaded; web only. */
  readonly localPreviewUrl?: string;
}

// Non-image members pass through with the contract shape. The web UI renders
// them once it grows file support; until then they only need to typecheck.
export type ChatAttachment =
  | ChatImageAttachment
  | Exclude<ContractChatAttachment, ContractChatImageAttachment>;

// The union has an open member (`type: string`), so a literal comparison does
// not narrow. Use this guard wherever image-only fields are read.
export function isImageAttachment(attachment: ChatAttachment): attachment is ChatImageAttachment {
  return attachment.type === "image";
}

/** A picture or a file whose bytes can be read again; never one of a type this build does not know. */
export function isStoredAttachment(
  attachment: ChatAttachment,
): attachment is ChatImageAttachment | ChatFileAttachment {
  return attachment.type === "image" || attachment.type === "file";
}

/** A picture's size in pixels, by the target the text that shows it names. */
export interface ShownPictureSize {
  readonly target: string;
  /** The bytes the answer showed, kept with it: drawn instead of what lies at its path by now. */
  readonly asset?: string | undefined;
  /** Absent for a film. */
  readonly width?: number | undefined;
  readonly height?: number | undefined;
}

export interface ChatMessage extends Omit<OrchestrationMessage, "attachments"> {
  readonly attachments?: ReadonlyArray<ChatAttachment> | undefined;
  /** On an engine conversation, the crew's typed card this message opens its run with. */
  readonly crewCard?: ContractCrewCard | undefined;
  /** A task's first message on an automated Mate: the issue it brings, drawn as its card. */
  readonly task?: MateTaskSource | undefined;
  /** With `task`: what its asker wrote where they asked, drawn as theirs; never the brief. */
  readonly taskAsk?: string | undefined;
  /**
   * HQ's id of the task this message is of: its brief, or something said about it after. Absent on
   * a task's own conversation from an older server, which its id names (`mateTaskIdOfConversation`).
   */
  readonly taskId?: string | undefined;
  /**
   * Something said about the task after its Mate took it (a comment, a reply, a review comment,
   * an edit), told to it: drawn as its author's, never as the viewer's words.
   */
  readonly taskMessage?: MateTaskMessage | undefined;
  /**
   * Sent by another Mate of the same person (`MateMessageItem`): drawn as that Mate's row ("From Fen
   * · Acme Docs", or "Fen answered"), never as the viewer's words.
   */
  readonly mateMessage?: MateMessageItem | undefined;
  /**
   * The Mate's note that went back as its answer to another Mate's message (`MateMessageFrom`):
   * drawn as addressed to that Mate ("To Fen"), never as words for the viewer.
   */
  readonly mateAnswerTo?: MateMessageFrom | undefined;
  /** With `mateAnswerTo`: the note went as a later follow-up to that answer ("followed up Fen"). */
  readonly mateFollowUp?: true | undefined;
  /** The plan the agent proposed: it stands under its card whatever follows it. */
  readonly plan?: true | undefined;
  /** The pictures and films its words show, by the target they name. */
  readonly pictures?: ReadonlyArray<ShownPictureSize> | undefined;
  /**
   * Sent by a press on a page for the person (a request a panel wrote, another Mate's proposal they
   * approved): drawn as that request, never as the person's own words.
   */
  readonly fromPanel?: true | undefined;
  /** Who sent it, as the engine recorded them (a person's subject); absent, no person it knows. */
  readonly by?: string | undefined;
  /**
   * The Draft the person aimed it at from its card (`MessageAbout`): the turn it starts names that
   * Draft from its first second.
   */
  readonly about?: MessageAbout | undefined;
  /** Sent to be put on the Board (Put on board, `/board`): its bubble says so. */
  readonly forBoard?: true | undefined;
  /** Written and sent for the person on a voice call with the Mate: its bubble says so. */
  readonly fromCall?: true | undefined;
  /** On an engine conversation, the message waits in the engine's queue: no run took it yet. */
  readonly queued?: true | undefined;
  /** On an engine conversation, the agent moved it behind the turn it was sent into. */
  readonly movedBehind?: true | undefined;
  /** On an engine conversation, this queued message is one the agent moved here from its turn. */
  readonly movedByAgent?: true | undefined;
  /** On an engine conversation, steered into a running turn: when the agent's model took it (ISO). */
  readonly takenAt?: string | undefined;
  /** What its author wrote, where its crew sent something along (`EngineMessage.own`). */
  readonly own?: Pick<OrchestrationMessage, "text" | "attachments"> | undefined;
  /** When it was sent, where it stands later in the conversation (`EngineMessage.sentAt`). */
  readonly sentAt?: string | undefined;
  /** On an engine conversation, refused by its agent, or of unknown arrival. */
  readonly notDelivered?:
    | {
        readonly state: "refused" | "unknown" | "crew";
        readonly why?: string | undefined;
        /** Who has its words (`EngineMessage.notDelivered`). */
        readonly words?: "kept" | "part" | undefined;
      }
    | undefined;
  /** On an engine conversation, what a message its agent does not have waits for; absent, unsaid. */
  readonly waitsFor?: MessageWaitsFor | undefined;
  /** On an engine conversation, a run of its own began with it: its agent has it. */
  readonly delivered?: true | undefined;
  /** On an engine conversation, its words are not yet in the turn the agent opened by itself. */
  readonly inTurn?: true | undefined;
  /** On an engine conversation, nothing will report when the agent takes it. */
  readonly pickupUnreported?: true | undefined;
  /** On an engine conversation, the run of a message no agent has yet, queued or opening its session: it can be taken back. */
  readonly heldRunId?: string | undefined;
  /**
   * On an engine conversation, steered into a turn the person stopped before its agent read it:
   * not read, and nothing reads it later. Sent again or taken back by its turn and engine item.
   */
  readonly stoppedUnread?:
    | {
        readonly runId: string;
        readonly itemId: string;
        readonly waits: boolean;
        /** Who pressed that Stop, as the engine recorded them; absent, no person it knows. */
        readonly by?: string | undefined;
      }
    | undefined;
  /**
   * This tab's own message whose Mate has not confirmed it for a while
   * (`UNCONFIRMED_SEND_AFTER_MS`): its send still waits for the answer.
   */
  readonly unconfirmed?: true | undefined;
}

export type Project = EnvironmentProject;
export type Thread = EnvironmentThread;
export type ThreadShell = EnvironmentThreadShell;

export type SidebarThreadSummary = EnvironmentThreadShell;
export type ThreadSession = OrchestrationSession;
