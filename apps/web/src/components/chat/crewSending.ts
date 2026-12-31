/**
 * A person's message on its way to a crewmate. The crew writes it into the conversation itself, under
 * an id of its own, so no id joins this page's copy with the item: the copy stands from the press
 * until the item is drawn, or until the send ends without one and the words go back to their person.
 *
 * @module components/chat/crewSending
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { MessageId, ScopedThreadRef } from "@t3tools/contracts";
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

const NONE: ReadonlyArray<CrewSending> = [];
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

/**
 * Whether the conversation draws it: its own words, after what stood there at the press, alone, in
 * a task's card or joined with others the crew kept. Nothing else ends it, since the crew can write
 * it minutes later (a builder's copy is made first) and other messages come meanwhile.
 */
function isDrawn({ message, before }: CrewSending, drawn: ReadonlyArray<Drawn>): boolean {
  // A message of pictures alone has no words: its labels stand for it.
  const read = plain(message.text) === "" ? spaced : plain;
  const words = read(message.text);
  const last = drawn.findLastIndex(({ id }) => before.has(id));
  return drawn
    .slice(last + 1)
    .some(
      ({ role, text, crewCard }) =>
        role === "user" && read(`${text}\n${crewCard?.why ?? ""}`).includes(words),
    );
}

/** The conversation's messages still on their way to its crewmate, none drawn twice. */
export function crewSendingOf(
  threadRef: ScopedThreadRef,
  drawn: ReadonlyArray<Drawn>,
): ReadonlyArray<ChatMessage> {
  const sends = useCrewSendingStore.getState().byThread[scopedThreadKey(threadRef)] ?? NONE;
  return stillSending(sends, drawn);
}

const stillSending = (sends: ReadonlyArray<CrewSending>, drawn: ReadonlyArray<Drawn>) =>
  sends.filter((send) => !isDrawn(send, drawn)).map(({ message }) => message);

export function useCrewSending(
  threadRef: ScopedThreadRef,
  drawn: ReadonlyArray<Drawn>,
): ReadonlyArray<ChatMessage> {
  const threadKey = scopedThreadKey(threadRef);
  const sends = useCrewSendingStore(({ byThread }) => byThread[threadKey] ?? NONE);
  useEffect(() => {
    // One still sending stays kept though drawn: its answer ends it.
    const over = (send: CrewSending) => send.message.sending !== true && isDrawn(send, drawn);
    if (sends.some(over)) change(threadKey, (all) => all.filter((send) => !over(send)));
  }, [drawn, sends, threadKey]);
  return useMemo(() => stillSending(sends, drawn), [drawn, sends]);
}
