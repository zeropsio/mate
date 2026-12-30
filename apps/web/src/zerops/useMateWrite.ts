/**
 * Writing to a Mate from outside its conversation — the jump box, the menu's Needs you list —
 * with what a send from its own composer carries: the conversation's own model and modes, and what
 * the Mate has not been told of the changes that landed since it last heard (`agentTurnNotes`),
 * of the vault (`useVaultTurnNotes`), and of where its production and stage answer
 * (`useAddressTurnNotes`).
 *
 * Its conversation is read while a surface holds it — what it asks, its plan, what it last said —
 * and the Mate is held connected meanwhile (`useMateHeld`): a parked one connects for the read and
 * the send, and parks again once the surface lets it go. Nothing is sent before the read: a send
 * asked earlier answers `undefined`, and the surface waits for `detail`.
 */
import { agentContext, type VaultChange } from "@t3tools/client-runtime/data";
import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import { derivePendingRequests } from "@t3tools/client-runtime/pending-requests";
import {
  agentLastHeardAt,
  agentNotesFor,
  agentTurnNotes,
  productionTurnNotes,
} from "@t3tools/client-runtime/zerops";
import {
  ApprovalRequestId,
  CommandId,
  MessageId,
  type EnvironmentId,
  type ProviderApprovalDecision,
  type ThreadId,
  type UserInputAttachments,
} from "@t3tools/contracts";
import * as Option from "effect/Option";
import { useMemo } from "react";

import { sentIn } from "~/composerWordsBack";
import { useThreadShells } from "~/state/entities";
import { threadEnvironment, useEnvironmentThread } from "~/state/threads";
import { DEFAULT_INTERACTION_MODE } from "~/types";

import type { ActWords } from "./act";
import { useMateCommand, useMateHeld } from "./accountEnvironments";
import { useMateAct } from "./mateAct";
import {
  useZeropsChangeLandedEvents,
  useZeropsProductionLive,
  useZeropsReleaseEnded,
} from "./useZeropsChangeLandedEvents";
import { useVaultTurnNotes } from "./vaultTurnNotes";
import { useAddressTurnNotes } from "./addressTurnNotes";

const inlineFailure: ActWords["failed"] = ({ reason }) =>
  reason === null ? "Not sent. Try again." : `Not sent: ${reason}`;

/** Writing to a Mate, in the person's words: its name is whose wait it is. */
const mateWriteWords = (mateName: string, failed: ActWords["failed"]): ActWords => ({
  label: "Send",
  working: "Sending…",
  waitsOn: mateName,
  unconfirmed: `${mateName} may have it: its answer was lost. Send again to ask; it goes once.`,
  failed,
});

export function useMateWrite(
  environmentId: EnvironmentId | null,
  threadId: ThreadId | null,
  mateName: string,
  failed = inlineFailure,
) {
  const shells = useThreadShells();
  const shell = shells.find(
    (entry) => entry.environmentId === environmentId && entry.id === threadId,
  );
  useMateHeld(environmentId);
  const thread = useEnvironmentThread(environmentId, threadId);
  const detail = Option.getOrUndefined(thread.data);
  const requests = useMemo(
    () => derivePendingRequests(detail?.activities ?? []),
    [detail?.activities],
  );
  const landed = useZeropsChangeLandedEvents(environmentId);
  const production = useZeropsProductionLive(environmentId);
  const releasesEnded = useZeropsReleaseEnded(environmentId);
  const threadKey =
    environmentId === null || threadId === null
      ? null
      : scopedThreadKey(scopeThreadRef(environmentId, threadId));
  // The vault changes the Mate has not heard, the same note its own composer would carry.
  const vaultTurn = useVaultTurnNotes(environmentId, threadKey, detail?.messages);
  const addressTurn = useAddressTurnNotes(environmentId, threadKey);
  // A parked Mate's cached conversation reads before its link is up: the send waits for it.
  const startTurn = useMateCommand(threadEnvironment.startTurn, { reportFailure: false });
  const respondToUserInput = useMateCommand(threadEnvironment.respondToUserInput, {
    reportFailure: false,
  });
  const respondToApproval = useMateCommand(threadEnvironment.respondToApproval, {
    reportFailure: false,
  });

  const act = useMateAct(
    threadKey === null ? null : `${threadKey}:write`,
    useMemo(() => mateWriteWords(mateName, failed), [mateName, failed]),
  );

  /** The Mate took a message that carried these: no later one says them again. */
  const told = (notes: ReadonlyArray<string>, vaultChanges: ReadonlyArray<VaultChange>) => {
    vaultTurn.told(vaultChanges);
    addressTurn.told(notes);
  };

  /**
   * What the Mate has not been told, as a message of these words carries it, and what to call once
   * the Mate took it; `named` are the notes of the Mates the words name (`mateMentionNotes`).
   */
  const contextFor = (text: string, named: ReadonlyArray<string> = [], board = false) => {
    // When the agent last heard: the line between what it knows and what landed since — the
    // conversation's own reading of it. A slash command carries none.
    // Fitted to the bound a send takes: a vault change a line, the rest counted and told later.
    const heardAt = agentLastHeardAt(detail?.messages ?? []);
    const context = agentContext(
      [
        ...agentTurnNotes(landed, heardAt),
        ...productionTurnNotes(production, heardAt, releasesEnded),
        ...addressTurn.lines,
      ],
      vaultTurn.changes,
      named,
      { text, board },
    );
    const notes = board ? context.lines : agentNotesFor(text, context.lines);
    const toldVault = notes.length > 0 ? context.told : [];
    return {
      notes,
      vaultChanges: toldVault,
      told: () => told(notes, toldVault),
    };
  };

  /**
   * Sends words as the person's next message; `onDone` once the Mate took them, `onGoing` with the
   * id they go under, before they do.
   */
  const send = (
    text: string,
    onDone?: () => void,
    which = "send",
    onFailed?: (words: string) => void,
    onGoing?: (commandId: string) => void,
  ) => {
    if (environmentId === null || threadId === null || detail === undefined || shell === undefined)
      return false;
    const context = contextFor(text);
    const { notes } = context;
    return act.press(
      which,
      JSON.stringify(["send", text]),
      (commandId) => {
        onGoing?.(commandId);
        return startTurn({
          environmentId,
          input: {
            threadId,
            message: { messageId: MessageId.make(commandId), role: "user", text, attachments: [] },
            modelSelection: shell.modelSelection,
            ...(notes.length > 0 ? { agentNotes: notes } : {}),
            runtimeMode: shell.runtimeMode,
            interactionMode: DEFAULT_INTERACTION_MODE,
            createdAt: new Date().toISOString(),
          },
        }).then((result) => {
          if (result._tag === "Success") {
            // Cancelled or refused later, its words come back in the conversation's composer.
            sentIn(`${environmentId}:${threadId}`).add(commandId);
            context.told();
          }
          return result;
        });
      },
      onDone,
      onFailed,
    );
  };

  /** Answers all it asks in one request (`thread.user-input.respond`), as the composer does. */
  const answerAll = (
    requestId: string,
    answers: Readonly<Record<string, string | string[]>>,
    onDone?: () => void,
    which = "answer",
    onGoing?: (commandId: string) => void,
    attachmentsByQuestionId?: UserInputAttachments,
  ) => {
    if (environmentId === null || threadId === null) return false;
    return act.press(
      which,
      JSON.stringify([
        "answer",
        requestId,
        answers,
        ...(attachmentsByQuestionId ? [attachmentsByQuestionId] : []),
      ]),
      (commandId) => {
        onGoing?.(commandId);
        return respondToUserInput({
          environmentId,
          input: {
            threadId,
            requestId: ApprovalRequestId.make(requestId),
            answers,
            ...(attachmentsByQuestionId === undefined ? {} : { attachmentsByQuestionId }),
            commandId: CommandId.make(commandId),
          },
        });
      },
      onDone,
    );
  };

  /** Answers the one question it asks. */
  const answer = (
    requestId: string,
    questionId: string,
    text: string,
    onDone?: () => void,
    which = "answer",
    onGoing?: (commandId: string) => void,
  ) => answerAll(requestId, { [questionId]: text }, onDone, which, onGoing);

  /** Decides what it asks to be allowed, as the conversation's approval does. */
  const decide = (
    requestId: string,
    decision: ProviderApprovalDecision,
    which: string = decision,
  ) => {
    if (environmentId === null || threadId === null) return false;
    return act.press(which, JSON.stringify(["decide", requestId, decision]), (commandId) =>
      respondToApproval({
        environmentId,
        input: {
          threadId,
          requestId: ApprovalRequestId.make(requestId),
          decision,
          commandId: CommandId.make(commandId),
        },
      }),
    );
  };

  return {
    shell,
    detail,
    /** The conversation is as the Mate has it now, not a copy kept from before. */
    live: thread.status === "live",
    requests,
    act: { view: act.view, which: act.which },
    contextFor,
    told,
    send,
    answer,
    answerAll,
    decide,
  };
}
