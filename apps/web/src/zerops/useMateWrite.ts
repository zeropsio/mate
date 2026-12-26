/**
 * Writing to a Mate from outside its conversation — the jump box, the menu's Needs you list —
 * with what a send from its own composer carries: the conversation's own model and modes, and what
 * the Mate has not been told of the changes that landed since it last spoke (`agentTurnNotes`),
 * of the vault (`useVaultTurnNotes`), and of where its production and stage answer
 * (`useAddressTurnNotes`).
 *
 * Its conversation is read while a surface holds it — what it asks, its plan, what it last said —
 * and the Mate is held connected meanwhile (`useMateHeld`): a parked one connects for the read and
 * the send, and parks again once the surface lets it go. Nothing is sent before the read: a send
 * asked earlier answers `undefined`, and the surface waits for `detail`.
 */
import { agentContext } from "@t3tools/client-runtime/data";
import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import { derivePendingRequests } from "@t3tools/client-runtime/pending-requests";
import {
  agentLastSpokeAt,
  agentNotesFor,
  agentTurnNotes,
  productionTurnNotes,
} from "@t3tools/client-runtime/zerops";
import {
  ApprovalRequestId,
  CommandId,
  MessageId,
  type ChatAttachment,
  type EnvironmentId,
  type ModelSelection,
  type ProviderApprovalDecision,
  type RuntimeMode,
  type ThreadId,
} from "@t3tools/contracts";
import * as Option from "effect/Option";
import { useMemo } from "react";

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

/** Writing to a Mate, in the person's words: its name is whose wait it is. */
const mateWriteWords = (mateName: string): ActWords => ({
  label: "Send",
  working: "Sending…",
  waitsOn: mateName,
  unconfirmed: `${mateName} may have it: its answer was lost. Send again to ask; it goes once.`,
  failed: ({ reason }) => (reason === null ? "Not sent. Try again." : `Not sent: ${reason}`),
});

export function useMateWrite(
  environmentId: EnvironmentId | null,
  threadId: ThreadId | null,
  mateName: string,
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
  const vaultTurn = useVaultTurnNotes(
    environmentId,
    threadKey,
    useMemo(() => (detail === undefined ? undefined : agentLastSpokeAt(detail.messages)), [detail]),
  );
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
    useMemo(() => mateWriteWords(mateName), [mateName]),
  );

  /** One message with what the Mate has not been told, as its own composer would carry it. */
  const sendPressed = (message: {
    readonly commandId?: CommandId;
    readonly messageId: MessageId;
    readonly text: string;
    readonly attachments: ChatAttachment[];
    readonly modelSelection: ModelSelection;
    readonly runtimeMode: RuntimeMode;
    readonly changed?: {
      readonly modelSelection?: ModelSelection;
      readonly runtimeMode?: RuntimeMode;
    };
  }) => {
    const { messageId, text, attachments, ...settings } = message;
    // When the agent last spoke: the line between what it knows and what landed since — the
    // conversation's own reading of it. A slash command carries none.
    // Fitted to the bound a send takes: a vault change a line, the rest counted and told later.
    const spokeAt = agentLastSpokeAt(detail?.messages ?? []);
    const context = agentContext(
      [
        ...agentTurnNotes(landed, spokeAt),
        ...productionTurnNotes(production, spokeAt, releasesEnded),
        ...addressTurn.lines,
      ],
      vaultTurn.changes,
    );
    const notes = agentNotesFor(text, context.lines);
    const toldVault = notes.length > 0 ? context.told : [];
    return startTurn({
      environmentId: environmentId!,
      input: {
        ...settings,
        threadId: threadId!,
        message: { messageId, role: "user", text, attachments },
        ...(notes.length > 0 ? { agentNotes: notes } : {}),
        interactionMode: DEFAULT_INTERACTION_MODE,
        createdAt: new Date().toISOString(),
      },
    }).then((result) => {
      if (result._tag === "Success") {
        vaultTurn.told(toldVault);
        addressTurn.told(notes);
      }
      return result;
    });
  };

  /** Sends words as the person's next message; `onDone` once the Mate took them. */
  const send = (
    text: string,
    onDone?: () => void,
    which = "send",
    onFailed?: (words: string) => void,
  ) => {
    if (environmentId === null || threadId === null || detail === undefined || shell === undefined)
      return false;
    return act.press(
      which,
      JSON.stringify(["send", text]),
      (commandId) =>
        sendPressed({
          messageId: MessageId.make(commandId),
          text,
          attachments: [],
          modelSelection: shell.modelSelection,
          runtimeMode: shell.runtimeMode,
        }),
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
  ) => {
    if (environmentId === null || threadId === null) return false;
    return act.press(
      which,
      JSON.stringify(["answer", requestId, answers]),
      (commandId) =>
        respondToUserInput({
          environmentId,
          input: {
            threadId,
            requestId: ApprovalRequestId.make(requestId),
            answers,
            commandId: CommandId.make(commandId),
          },
        }),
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
  ) => answerAll(requestId, { [questionId]: text }, onDone, which);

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
    send,
    sendPressed,
    answer,
    answerAll,
    decide,
  };
}
