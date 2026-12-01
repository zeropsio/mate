/**
 * Whether a task a person took from the Board for their Mate is in one of its conversations: HQ
 * says what they took (the Mate's `taken`), the Mate's conversation rows say which tasks were taken
 * into each (`ConversationRow.takenTasks`). A taken task none of them carries is stranded — its
 * brief did not reach the Mate's main conversation — and offers **Send it again**, on every surface
 * and device, from what HQ and the Mate hold rather than from the tab that pressed.
 *
 * Pure: no network, no clock, no platform globals.
 *
 * @module takenConversation
 */
import type {
  ChatAttachment,
  MessageId,
  ModelSelection,
  ProviderInteractionMode,
  RuntimeMode,
  TakenTask,
  ThreadId,
} from "@t3tools/contracts";
import {
  resolvePrimaryConversation,
  type ZeropsConversationCandidate,
} from "@t3tools/shared/primaryConversation";
import { briefForAgent, briefPictures } from "@t3tools/shared/taskPictures";

import type { StartThreadTurnInput } from "../operations/commands.ts";

/** What a stranded task says, wherever it stands: on its Board row and in its Mate's conversation. */
export const STRANDED_TAKE_WORDS = "Its brief didn't reach your Mate.";
export const SEND_TAKEN_LABEL = "Send it again";
export const SENDING_TAKEN_WORDS = "Sending it to your Mate…";

/** A Mate's conversations as this tab holds them, for what they carry. */
export interface TakenConversations {
  /** The list naming its conversations has answered whole here (`threadsListedAtom`). */
  readonly listed: boolean;
  /** Its server names each row's taken tasks (`conversationTakenTasks`); an older one names none. */
  readonly namesTaken: boolean;
  /** The tasks taken into its conversations. */
  readonly carried: ReadonlyArray<string>;
}

const NONE: ReadonlyArray<never> = [];

/**
 * The tasks of `taken` that none of the Mate's conversations carries; none while its conversations
 * are not read whole here, or come from a server that names no row's task — never a guess, since
 * Send it again sends the brief a second time where a conversation already carries it.
 */
export function strandedTakes<T extends { readonly id: string }>(
  taken: ReadonlyArray<T> | undefined,
  conversations: TakenConversations | undefined,
): ReadonlyArray<T> {
  if (taken === undefined || taken.length === 0 || conversations === undefined) return NONE;
  if (!conversations.listed || !conversations.namesTaken) return NONE;
  const carried = new Set(conversations.carried);
  const stranded = taken.filter((task) => !carried.has(task.id));
  return stranded.length === 0 ? NONE : stranded;
}

/** A Mate's conversations as a Take reads them for its main one (`takeMainOf`). */
export interface TakeConversationsRead<T extends ZeropsConversationCandidate> {
  /** The list naming its conversations has answered whole here (`threadsListedAtom`). */
  readonly listed: boolean;
  /** Its shell has arrived here; until then its conversations, the engine's laid over it, read as none. */
  readonly shellArrived: boolean;
  /** Its conversations as this tab holds them. */
  readonly conversations: ReadonlyArray<T>;
}

/**
 * The Mate's main conversation as a Take finds it, `{ main }` (none for a Mate with no
 * conversation yet), once its conversations are listed whole and its shell has arrived here;
 * `undefined` before, so a Take never reads a Mate whose conversations are still arriving as one
 * that has none.
 */
export function takeMainOf<T extends ZeropsConversationCandidate>(
  read: TakeConversationsRead<T>,
): { readonly main: T | undefined } | undefined {
  if (!read.listed || !read.shellArrived) return undefined;
  return { main: resolvePrimaryConversation(read.conversations).primary };
}

/** Where a Take sends its task's brief (`takeLandsIn`). */
export type TakeLanding =
  | { readonly kind: "main"; readonly conversationId: string }
  | { readonly kind: "new" };

/**
 * Where a Take sends its task's brief: into the Mate's main conversation `main`, where its server
 * takes a brief into a conversation under way and names each row's taken tasks
 * (`conversationTakenTasks`); a new conversation for the task where the server is older — it
 * refuses a brief into one under way — or where the Mate has no conversation yet.
 */
export function takeLandsIn(
  takesIntoMain: boolean,
  main: { readonly id: string } | undefined,
): TakeLanding {
  return takesIntoMain && main !== undefined
    ? { kind: "main", conversationId: main.id }
    : { kind: "new" };
}

/** The conversation a brief goes into, with the model and modes its turns run in. */
export interface TakenBriefConversation {
  readonly id: ThreadId;
  readonly modelSelection: ModelSelection;
  readonly runtimeMode: RuntimeMode;
  readonly interactionMode: ProviderInteractionMode;
}

/** A taken task's brief as its turn carries it: the agent's words, and the pictures it is given. */
export interface TakenBrief {
  readonly text: string;
  readonly attachments: ReadonlyArray<ChatAttachment>;
}

/**
 * Brief `brief` as a Take sends it, each picture it names handed to the Mate's server or not
 * (`handed`, by its index among `briefPictures(brief)`; `null`: it could not be read or handed
 * over in time): the given ones as the turn's pictures in the brief's order, and the words with
 * each where it stood (`briefForAgent`), one not given said so. A picture never strands the brief.
 */
export function takenBriefOf(
  brief: string,
  handed: ReadonlyArray<ChatAttachment | null>,
): TakenBrief {
  const named = briefPictures(brief);
  return {
    text: briefForAgent(brief, (index) => (handed[index] == null ? "unread" : "given")),
    attachments: named.flatMap((_, index) => {
      const picture = handed[index];
      return picture == null ? [] : [picture];
    }),
  };
}

/**
 * Taken task `taken`'s brief as the Take sends it into its Mate's main conversation `conversation`,
 * its pictures with it (`takenBriefOf`): a turn of the conversation's own model and modes, carrying the task, so the engine starts it as
 * a run of its own — held behind a turn under way, never steered into one — and names the task on
 * the conversation's row. The Take sends it to the Mate's server itself, whatever the Mate is
 * doing; it never waits in a page for the conversation to be shown.
 */
export function takenBriefTurn(
  conversation: TakenBriefConversation,
  brief: TakenBrief,
  taken: TakenTask,
  messageId: MessageId,
  createdAt: string,
): StartThreadTurnInput {
  return {
    threadId: conversation.id,
    message: { messageId, role: "user", text: brief.text, attachments: [...brief.attachments] },
    modelSelection: conversation.modelSelection,
    runtimeMode: conversation.runtimeMode,
    interactionMode: conversation.interactionMode,
    taken,
    createdAt,
  };
}
