/**
 * A person's message on its way to a crewmate. The crew writes it into the conversation itself, under
 * an id of its own, so the item is told by its words, or by the piece the message opened
 * (`CrewTask.pressId`). This page's copy stands from the press until the item is drawn, or until the
 * send ends without one and the words go back to their person. Where its piece is taken off before
 * its builder began it, no item comes: the copy stays and says that nobody read it.
 *
 * @module components/chat/crewSending
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { crewPieceRead } from "@t3tools/client-runtime/zerops/crew/crewPieceStands";
import type { CrewTask, MessageId, ScopedThreadRef } from "@t3tools/contracts";
import { withoutAttachmentLabels } from "@t3tools/shared/composerPictures";
import { useEffect, useMemo } from "react";
import { create } from "zustand";

import { optimisticFileAttachments } from "../../lib/composerFiles";
import { optimisticPictureAttachments } from "../../lib/composerPictures";
import type { ChatMessage } from "../../types";
import { onAccountLifetimeClose } from "../../zerops/accountLifetime";

interface CrewSending {
  readonly message: ChatMessage;
  /** The conversation's messages at the press: none of them is this one. */
  readonly before: ReadonlySet<string>;
}

type Drawn = Pick<ChatMessage, "id" | "role" | "text" | "crewCard">;
type Piece = Pick<CrewTask, "id" | "state" | "attempts" | "pressId">;

const NONE: ReadonlyArray<CrewSending> = [];
const NO_PIECES: ReadonlyArray<Piece> = [];
const useCrewSendingStore = create<{
  readonly byThread: Readonly<Record<string, ReadonlyArray<CrewSending>>>;
}>(() => ({ byThread: {} }));
onAccountLifetimeClose(() => useCrewSendingStore.setState({ byThread: {} }));

const change = (
  threadKey: string,
  next: (sends: ReadonlyArray<CrewSending>) => ReadonlyArray<CrewSending>,
) =>
  useCrewSendingStore.setState(({ byThread }) => {
    const { [threadKey]: sends = NONE, ...others } = byThread;
    const left = next(sends);
    return { byThread: left.length === 0 ? others : { ...others, [threadKey]: left } };
  });

/**
 * Shows the message as sending. `taken`: its crew has it, and it waits only to be drawn. `end`: the
 * send is over; the words of one nobody took stand elsewhere by then.
 */
export function beginCrewSending(
  threadRef: ScopedThreadRef,
  send: {
    readonly messageId: MessageId;
    readonly text: string;
    readonly images: Parameters<typeof optimisticPictureAttachments>[0];
    readonly files: Parameters<typeof optimisticFileAttachments>[0];
    readonly drawn: ReadonlyArray<Pick<Drawn, "id">>;
  },
): { readonly taken: () => void; readonly end: () => void } {
  const threadKey = scopedThreadKey(threadRef);
  const attachments = [
    ...optimisticFileAttachments(send.files),
    ...optimisticPictureAttachments(send.images),
  ];
  const at = new Date().toISOString();
  const { messageId: id, text } = send;
  const others = (sends: ReadonlyArray<CrewSending>) =>
    sends.filter(({ message }) => message.id !== id);
  change(threadKey, (sends) => [
    ...others(sends),
    {
      message: {
        ...{ id, role: "user", text, turnId: null, createdAt: at, updatedAt: at },
        ...(attachments.length === 0 ? {} : { attachments }),
        ...{ streaming: false, sending: true },
      },
      before: new Set(send.drawn.map((message) => message.id)),
    },
  ]);
  return {
    taken: () =>
      change(threadKey, (sends) =>
        sends.map((one) =>
          one.message.id === id ? { ...one, message: { ...one.message, sending: undefined } } : one,
        ),
      ),
    end: () =>
      change(threadKey, (sends) =>
        sends.filter(({ message }) => message.id !== id || message.sending !== true),
      ),
  };
}

const spaced = (text: string) => text.replace(/\s+/gu, " ").trim();

/** Its words alone: a picture's label is numbered again where its message is joined with another. */
const plain = (text: string) => spaced(withoutAttachmentLabels(text));

/** Each paragraph on its own line: the crew joins kept messages by an empty line, so words that stand inside another sentence are not this message. */
const paragraphs = (text: string, read: (part: string) => string) =>
  `\n${text
    .split(/\n\s*\n/u)
    .map(read)
    .filter(Boolean)
    .join("\n")}\n`;

/**
 * Whether the conversation draws it: its own words, after what stood there at the press, alone, in
 * a task's card or joined with others the crew kept. Nothing else ends it, since the crew can write
 * it minutes later (a builder's copy is made first) and other messages come meanwhile.
 */
function isDrawn({ message, before }: CrewSending, drawn: ReadonlyArray<Drawn>): boolean {
  // A message of pictures alone has no words: its labels stand for it.
  const read = plain(message.text) === "" ? spaced : plain;
  const words = paragraphs(message.text, read);
  const last = drawn.findLastIndex(({ id }) => before.has(id));
  return drawn
    .slice(last + 1)
    .some(
      ({ role, text, crewCard }) =>
        role === "user" && paragraphs(`${text}\n\n${crewCard?.why ?? ""}`, read).includes(words),
    );
}

/** The piece the message opened; none where it opened none, or its Mate names no press. */
const pieceOf = ({ message }: CrewSending, pieces: ReadonlyArray<Piece>) =>
  pieces.find(({ pressId }) => pressId === message.id);

/**
 * Whether the item came: the message's own words, or the card of the piece it opened. A piece begun
 * and then taken off has its card in turns this page may not have loaded.
 */
const isOver = (send: CrewSending, drawn: ReadonlyArray<Drawn>, pieces: ReadonlyArray<Piece>) => {
  const piece = pieceOf(send, pieces);
  return (
    isDrawn(send, drawn) ||
    (piece !== undefined &&
      (drawn.some(({ crewCard }) => crewCard?.taskId === piece.id) ||
        (crewPieceRead(piece).discarded && piece.attempts > 0)))
  );
};

/** Its piece taken off before it began, nobody read it and nobody will. */
const withFate = (send: CrewSending, pieces: ReadonlyArray<Piece>): CrewSending => {
  const { message } = send;
  const piece = pieceOf(send, pieces);
  if (piece === undefined || message.sending === true || message.notDelivered !== undefined)
    return send;
  return crewPieceRead(piece).discarded && piece.attempts === 0
    ? { ...send, message: { ...message, notDelivered: { state: "dropped" } } }
    : send;
};

/** The conversation's messages still on their way to its crewmate, none drawn twice. */
export function crewSendingOf(
  threadRef: ScopedThreadRef,
  drawn: ReadonlyArray<Drawn>,
  pieces: ReadonlyArray<Piece> = NO_PIECES,
): ReadonlyArray<ChatMessage> {
  const sends = useCrewSendingStore.getState().byThread[scopedThreadKey(threadRef)] ?? NONE;
  return stillSending(sends, drawn, pieces);
}

const stillSending = (
  sends: ReadonlyArray<CrewSending>,
  drawn: ReadonlyArray<Drawn>,
  pieces: ReadonlyArray<Piece>,
) =>
  sends
    .filter((send) => !isOver(send, drawn, pieces))
    .map((send) => withFate(send, pieces).message);

export function useCrewSending(
  threadRef: ScopedThreadRef,
  drawn: ReadonlyArray<Drawn>,
  /** The crew's board. */
  pieces: ReadonlyArray<Piece> = NO_PIECES,
): ReadonlyArray<ChatMessage> {
  const threadKey = scopedThreadKey(threadRef);
  const sends = useCrewSendingStore(({ byThread }) => byThread[threadKey] ?? NONE);
  useEffect(() => {
    // One still sending stays kept though drawn: its answer ends it.
    const over = (send: CrewSending) =>
      send.message.sending !== true && isOver(send, drawn, pieces);
    // Its fate is kept: the board holds only the newest finished pieces.
    if (sends.some((send) => over(send) || withFate(send, pieces) !== send))
      change(threadKey, (all) =>
        all.filter((send) => !over(send)).map((send) => withFate(send, pieces)),
      );
  }, [drawn, pieces, sends, threadKey]);
  return useMemo(() => stillSending(sends, drawn, pieces), [drawn, pieces, sends]);
}
