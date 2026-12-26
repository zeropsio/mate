import type { MessageAbout } from "@t3tools/contracts";
import { engineAgainId } from "@t3tools/shared/engineItems";
import { create } from "zustand";
import type { VaultChange } from "@t3tools/client-runtime/data";
import type { EngineWordsBack } from "@t3tools/client-runtime/data/projections/mate";

import type { LocalDispatchSnapshot } from "./components/ChatView.logic";
import type { ComposerSubmissionIntent } from "./composer-logic";
import type { ComposerImageAttachment, ComposerSendIds } from "./composerDraftStore";
import type { ComposerFileAttachment } from "./lib/composerFiles";
import type { TerminalContextDraft } from "./lib/terminalContext";
import { randomUUID } from "./lib/utils";
import type { ReviewCommentContext } from "./reviewCommentContext";
import { onAccountLifetimeClose } from "./zerops/accountLifetime";

/**
 * A thread's queued message under way: preparing (uploads, the thread's settings) until its turn
 * start goes out, then the thread as it was at that moment. The next message waits until the server has moved past
 * it, so two messages never leave on one boundary.
 */
export type QueuedSendInFlight =
  | { readonly phase: "preparing" }
  | { readonly phase: "dispatched"; readonly thread: LocalDispatchSnapshot };

/**
 * A message that has not reached the Mate yet: a press's send under way (Continue, Try again), one
 * whose send was interrupted and goes again, or one the person holds. A message the person queues
 * while a turn works is the Mate's at once (its next run), never held here. It carries the full
 * draft snapshot so the send path dispatches it with the text, attachments and contexts pressed.
 */
export interface QueuedComposerMessage {
  id: string;
  prompt: string;
  images: ComposerImageAttachment[];
  /** Files that are not pictures; absent on a message queued before files could go. */
  files?: ComposerFileAttachment[];
  terminalContexts: TerminalContextDraft[];
  reviewComments: ReviewCommentContext[];
  /** Context selected when the person queued; later changes belong to their next message. */
  agentNotes?: ReadonlyArray<string>;
  vaultChanges?: ReadonlyArray<VaultChange>;
  submissionIntent: ComposerSubmissionIntent;
  /**
   * Set when the message was created by Stop or a failed restore, not by the
   * user pressing send. It waits for Send now instead of leaving on its own.
   */
  holdUntilUserAction?: boolean;
  /** Why its send was refused, in the refusal's own words; its bubble says it. */
  heldReason?: string;
  /**
   * The composer's send it began as: its words stand saved under this id (`pendingSends`) until it
   * lands or is taken back, so a tab closed while it waits still has them on the next open.
   */
  savedSend?: ComposerSendIds["messageId"];
  /** How many times its send was interrupted and it went back for the drain to retry. */
  retries?: number;
  /**
   * The ids its interrupted send went with. The server may have taken that command before its
   * answer was lost, so the retry goes with the same ids and the server's receipts take it once.
   */
  sendIds?: ComposerSendIds;
  /**
   * A page asked for it (`ComposerSendIds.fromPanel`): it never names the conversation, whatever
   * ids it goes with — a person's Retry included.
   */
  fromPanel?: true;
  /**
   * What a page wrote it about (`ComposerSendIds.about`): it goes about it whatever ids it goes
   * with — a person's Retry included.
   */
  about?: MessageAbout;
  /** The call wrote and sent it (`ComposerSendIds.fromCall`): so it stays, whatever ids it goes with. */
  fromCall?: true;
  /**
   * The run that broke off which a press sent it to go on with (`ComposerSendIds.continues`):
   * whatever ids it goes with.
   */
  continues?: string;
  /**
   * The message its Mate refused, as the Mate still has it (`refusedSends`): until a Retry saves
   * its words here, they come back from there.
   */
  refused?: EngineWordsBack;
  createdAt: string;
}

interface QueuedMessageStoreState {
  queuesByThreadKey: Record<string, QueuedComposerMessage[]>;
  /**
   * Bumped per thread by `drain`. A send that took a message before its thread's drain and
   * finishes its upload after it compares this to the value it captured and gives up, so Stop
   * cannot be followed by a queued message starting a new turn. Per thread: Stop in one
   * conversation never holds another's send.
   */
  drainGenerationByThreadKey: Record<string, number>;
  /** Each thread's queued send in flight, while it prepares and until the server picks it up. */
  queuedSendByThreadKey: Record<string, QueuedSendInFlight>;
  /** Records a thread's queued send in flight, or forgets it (null). */
  setQueuedSend: (threadKey: string, send: QueuedSendInFlight | null) => void;
  enqueue: (threadKey: string, message: Omit<QueuedComposerMessage, "id">) => QueuedComposerMessage;
  /** Removes one message and returns it, or null when another caller already took it. */
  take: (threadKey: string, id: string) => QueuedComposerMessage | null;
  /** Removes one message. Null when already gone. */
  remove: (threadKey: string, id: string) => QueuedComposerMessage | null;
  /**
   * Puts a message back at the head, held for user action. Used when its
   * send failed: the queue keeps its order and nothing behind it overtakes. One the Mate refused
   * is retried with fresh ids, since a refusal remembered by command id never returns; one it
   * never answered keeps those it went with (`unanswered`), since the Mate may have taken it and
   * takes the same ids once.
   */
  holdAtFront: (
    threadKey: string,
    message: QueuedComposerMessage,
    reason?: string,
    unanswered?: ComposerSendIds,
  ) => void;
  /**
   * Puts a message whose send was interrupted back at the head, unheld and counted: the drain
   * sends it again once the link and the gates allow.
   */
  requeueAtFront: (threadKey: string, message: QueuedComposerMessage) => void;
  /** The person's Retry: the held message's hold and reason go. Null when already gone. */
  release: (
    threadKey: string,
    id: string,
    /** The ids it goes under, where whoever releases it follows it by them. */
    sendIds?: QueuedComposerMessage["sendIds"],
  ) => QueuedComposerMessage | null;
  /** A picture or file of a held message was read again: it stands in its place in the words. */
  fill: (
    threadKey: string,
    id: string,
    read: Partial<Pick<QueuedComposerMessage, "prompt" | "images" | "files">>,
  ) => void;
  /**
   * Stop: removes and returns the thread's queued messages, oldest first. One its Mate refused
   * was never under way: it stays, held.
   */
  drain: (threadKey: string) => QueuedComposerMessage[];
}

const EMPTY_QUEUE: QueuedComposerMessage[] = [];

/** What the bubble of a message its Mate refused says. */
export const NOT_SENT = "Not sent";

/**
 * In-memory only: a queued message is a live intent, not a draft worth
 * persisting. Like every other account-scoped client state, it goes when the
 * account does.
 */
export const useQueuedMessageStore = create<QueuedMessageStoreState>()((set, get) => {
  /**
   * Puts a message at the head of its thread's queue: nothing behind it overtakes. One its Mate
   * refused stands after those refused before it.
   */
  const putAtFront = (threadKey: string, message: QueuedComposerMessage) => {
    set((state) => {
      const rest = (state.queuesByThreadKey[threadKey] ?? EMPTY_QUEUE).filter(
        (entry) => entry.id !== message.id,
      );
      const place =
        message.refused === undefined
          ? 0
          : rest.findLastIndex(
              (entry) => entry.refused !== undefined && entry.createdAt <= message.createdAt,
            ) + 1;
      return {
        queuesByThreadKey: {
          ...state.queuesByThreadKey,
          [threadKey]: rest.toSpliced(place, 0, message),
        },
      };
    });
  };
  return {
    queuesByThreadKey: {},
    drainGenerationByThreadKey: {},
    queuedSendByThreadKey: {},
    setQueuedSend: (threadKey, send) => {
      set((state) => {
        const queuedSendByThreadKey = { ...state.queuedSendByThreadKey };
        if (send === null) delete queuedSendByThreadKey[threadKey];
        else queuedSendByThreadKey[threadKey] = send;
        return { queuedSendByThreadKey };
      });
    },
    enqueue: (threadKey, message) => {
      const entry: QueuedComposerMessage = { ...message, id: randomUUID() };
      set((state) => ({
        queuesByThreadKey: {
          ...state.queuesByThreadKey,
          [threadKey]: [...(state.queuesByThreadKey[threadKey] ?? EMPTY_QUEUE), entry],
        },
      }));
      return entry;
    },
    take: (threadKey, id) => {
      const queue = get().queuesByThreadKey[threadKey];
      const entry = queue?.find((message) => message.id === id);
      if (!queue || !entry) {
        return null;
      }
      set((state) => {
        const remaining = (state.queuesByThreadKey[threadKey] ?? EMPTY_QUEUE).filter(
          (message) => message.id !== id,
        );
        const queuesByThreadKey = { ...state.queuesByThreadKey };
        if (remaining.length === 0) {
          delete queuesByThreadKey[threadKey];
        } else {
          queuesByThreadKey[threadKey] = remaining;
        }
        return { queuesByThreadKey };
      });
      return entry;
    },
    remove: (threadKey, id) => {
      const queue = get().queuesByThreadKey[threadKey];
      const entry = queue?.find((message) => message.id === id);
      if (!queue || !entry) {
        return null;
      }
      set((state) => {
        const remaining = (state.queuesByThreadKey[threadKey] ?? EMPTY_QUEUE).filter(
          (message) => message.id !== id,
        );
        const queuesByThreadKey = { ...state.queuesByThreadKey };
        if (remaining.length === 0) {
          delete queuesByThreadKey[threadKey];
        } else {
          queuesByThreadKey[threadKey] = remaining;
        }
        return { queuesByThreadKey };
      });
      return entry;
    },
    holdAtFront: (threadKey, message, reason, unanswered) => {
      const { heldReason: _was, sendIds: _ids, ...rest } = message;
      putAtFront(threadKey, {
        ...rest,
        holdUntilUserAction: true,
        ...(unanswered === undefined ? {} : { sendIds: unanswered }),
        ...(reason === undefined ? {} : { heldReason: reason }),
      });
    },
    requeueAtFront: (threadKey, message) => {
      const { holdUntilUserAction: _held, heldReason: _reason, ...rest } = message;
      putAtFront(threadKey, { ...rest, retries: (message.retries ?? 0) + 1 });
    },
    release: (threadKey, id, sendIds) => {
      const entry = get().queuesByThreadKey[threadKey]?.find((message) => message.id === id);
      if (!entry) return null;
      // The ids stay only where no answer came (`holdAtFront`): the Mate may have taken it.
      const { holdUntilUserAction: _held, heldReason: _reason, ...rest } = entry;
      const released = sendIds === undefined ? rest : { ...rest, sendIds };
      set((state) => ({
        queuesByThreadKey: {
          ...state.queuesByThreadKey,
          [threadKey]: (state.queuesByThreadKey[threadKey] ?? EMPTY_QUEUE).map((message) =>
            message.id === id ? released : message,
          ),
        },
      }));
      return released;
    },
    fill: (threadKey, id, read) => {
      set((state) => ({
        queuesByThreadKey: {
          ...state.queuesByThreadKey,
          [threadKey]: (state.queuesByThreadKey[threadKey] ?? EMPTY_QUEUE).map((message) =>
            message.id === id ? { ...message, ...read } : message,
          ),
        },
      }));
    },
    drain: (threadKey) => {
      const queue = get().queuesByThreadKey[threadKey];
      const bumped = (state: QueuedMessageStoreState) => ({
        ...state.drainGenerationByThreadKey,
        [threadKey]: (state.drainGenerationByThreadKey[threadKey] ?? 0) + 1,
      });
      // Bumped even with nothing left queued: the one message a send already took and is
      // still uploading must not start a turn after Stop either.
      if (!queue || queue.length === 0) {
        set((state) => ({ drainGenerationByThreadKey: bumped(state) }));
        return EMPTY_QUEUE;
      }
      const staying = queue
        .filter(({ refused }) => refused !== undefined)
        .map((message) => ({ ...message, holdUntilUserAction: true, heldReason: NOT_SENT }));
      set((state) => {
        const { [threadKey]: _drained, ...others } = state.queuesByThreadKey;
        return {
          queuesByThreadKey: staying.length === 0 ? others : { ...others, [threadKey]: staying },
          drainGenerationByThreadKey: bumped(state),
        };
      });
      return queue.filter(({ refused }) => refused === undefined);
    },
  };
});

/**
 * A message that has not reached the Mate yet goes as soon as nothing gates it, mid-turn too (as
 * the Mate's next run, `sendRoute`): the tab never holds it for a tool call or the turn's end. One
 * the person holds (Stop, a restore, a refused send) waits for their Send now.
 */
export function isQueuedMessageDue(
  message: Pick<QueuedComposerMessage, "holdUntilUserAction">,
): boolean {
  return message.holdUntilUserAction !== true;
}

/**
 * The id a queued message goes under next: its unanswered attempt's, else the one after its last,
 * the same in every tab that holds it. Undefined where it has neither.
 */
export function queuedMessageId({
  sendIds,
  savedSend,
}: Pick<QueuedComposerMessage, "sendIds" | "savedSend">): QueuedComposerMessage["savedSend"] {
  if (sendIds !== undefined) return sendIds.messageId;
  return savedSend === undefined ? undefined : engineAgainId(savedSend);
}

/**
 * The ids a queued send goes with: the caller's own, else those its interrupted attempt went
 * with — the server may have taken that command, and its receipts take a retry of it once —
 * else the id after its last one (`queuedMessageId`), else fresh ones, minted here so a failure
 * knows which ids it was. A page's ask stays the page's.
 */
export function queuedSendAttemptIds(input: {
  readonly given: QueuedComposerMessage["sendIds"];
  /**
   * The queued message: the ids its interrupted attempt went with, and a page's ask and what it
   * was written about, which its ids carry whichever they are.
   */
  readonly message: Pick<
    QueuedComposerMessage,
    "sendIds" | "savedSend" | "fromPanel" | "fromCall" | "about" | "continues"
  >;
  readonly mint: () => ComposerSendIds;
}): NonNullable<QueuedComposerMessage["sendIds"]> {
  const { sendIds, fromPanel, fromCall, about, continues } = input.message;
  const minted = input.mint();
  const messageId = queuedMessageId(input.message) ?? minted.messageId;
  const ids = input.given ?? sendIds ?? { ...minted, messageId };
  const asked = fromPanel === true ? { ...ids, fromPanel: true as const } : ids;
  const called = fromCall === true ? { ...asked, fromCall: true as const } : asked;
  const aimed = about === undefined ? called : { ...called, about };
  return continues === undefined ? aimed : { ...aimed, continues };
}

/** What a queued bubble says, and what its ↑ does. */
interface QueuedBubbleState {
  /** In the clock's place: a held send's reason, or what it waits for. Null: the clock. */
  readonly line: { readonly text: string; readonly tone: "muted" | "error" } | null;
  /** The clock's tooltip, where the clock shows. */
  readonly clockLabel: string;
  /** The ↑: Send now, or Retry on a refused send; disabled, with why, while an answer is due. */
  readonly send: { readonly label: string; readonly retry: boolean; readonly disabled: boolean };
}

const WAITS_FOR_ANSWER = "Waits for your answer above";
const READS_ATTACHMENTS = "Its attachments are still loading";

/**
 * A queued bubble's words. A send refused says why, in its place, and ↑ retries it; a message
 * behind a held one says it waits for it; the next one, while a question or an approval waits
 * on the person, says so and its ↑ waits too — never a press that silently does nothing. One Stop
 * held goes only when the person sends it, and says that in place of the clock.
 */
export function queuedBubbleState(input: {
  readonly message: Pick<QueuedComposerMessage, "holdUntilUserAction" | "heldReason">;
  readonly isNext: boolean;
  /** A message ahead of it is held. */
  readonly heldAhead: boolean;
  /** A question or an approval waits on the person: the queue waits with it. */
  readonly blockedByAnswer: boolean;
  /** Its pictures or files are still being read back: it goes with them, so its ↑ waits. */
  readonly reading?: boolean;
}): QueuedBubbleState {
  const { message, isNext, heldAhead, blockedByAnswer, reading = false } = input;
  const reason = message.holdUntilUserAction ? message.heldReason : undefined;
  const blocked = isNext && blockedByAnswer;
  const line =
    reason !== undefined
      ? ({ text: reason, tone: "error" } as const)
      : blocked
        ? ({ text: WAITS_FOR_ANSWER, tone: "muted" } as const)
        : !isNext && heldAhead
          ? ({ text: "Waits for the message above", tone: "muted" } as const)
          : message.holdUntilUserAction
            ? ({ text: "Waits for you to send it", tone: "muted" } as const)
            : null;
  return {
    line,
    clockLabel: isNext ? "Goes to the Mate as soon as it can" : "Sends after the messages above it",
    send: {
      label: blocked
        ? WAITS_FOR_ANSWER
        : reading
          ? READS_ATTACHMENTS
          : reason !== undefined
            ? "Retry"
            : "Send now",
      retry: reason !== undefined,
      disabled: blocked || reading,
    },
  };
}

onAccountLifetimeClose(() => {
  useQueuedMessageStore.setState({ queuesByThreadKey: {}, queuedSendByThreadKey: {} });
});

export function useQueuedMessages(threadKey: string): QueuedComposerMessage[] {
  return useQueuedMessageStore((state) => state.queuesByThreadKey[threadKey] ?? EMPTY_QUEUE);
}

/** The thread's drain count: a send captures it at its take and gives up if Stop moved it. */
export function drainGenerationOf(threadKey: string): number {
  return useQueuedMessageStore.getState().drainGenerationByThreadKey[threadKey] ?? 0;
}

/**
 * Takes a thread's queued message to send it and marks the thread's send in flight. Null when another caller took it first.
 */
export function beginQueuedSend(threadKey: string, id: string): QueuedComposerMessage | null {
  const store = useQueuedMessageStore.getState();
  const taken = store.take(threadKey, id);
  if (taken !== null) store.setQueuedSend(threadKey, { phase: "preparing" });
  return taken;
}

/** The thread's queued send went out as it was then (a snapshot), or ended without one (null). */
export function settleQueuedSend(
  threadKey: string,
  dispatched: LocalDispatchSnapshot | null,
): void {
  useQueuedMessageStore
    .getState()
    .setQueuedSend(
      threadKey,
      dispatched === null ? null : { phase: "dispatched", thread: dispatched },
    );
}
