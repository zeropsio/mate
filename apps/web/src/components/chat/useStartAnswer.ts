import { ApprovalRequestId, type ScopedThreadRef, type StartAnswer } from "@t3tools/contracts";
import { useMemo, useRef, useState, type ComponentProps } from "react";

import { useAnsweredAt } from "~/components/ask/answeredAt";
import type { StartAsk } from "~/components/ask/StartAsk";
import {
  type StartAskPlace,
  startAskResponse,
  startAskRows,
} from "~/components/ask/startAsk.logic";
import type { StartAskReading } from "~/components/chat/timelineContext";
import { threadEnvironment } from "~/state/threads";
import { useMateCommand } from "~/zerops/accountEnvironments";

/** A start card's two verbs, an answer and the person's Not needed, both on the thread's request. */
const { respondToUserInput, dismissUserInput } = threadEnvironment;

/** Which version the Mate asked to start new work from: its card's choices and what was chosen. */
export function useStartAnswer({
  ask,
  mateName,
  reading,
  threadRef,
  watching,
}: {
  readonly ask: StartAskPlace;
  readonly mateName: string;
  readonly reading: StartAskReading;
  readonly threadRef: ScopedThreadRef | null;
  readonly watching: boolean;
}): ComponentProps<typeof StartAsk> {
  const answeredAt = useAnsweredAt();
  const reply = useMateCommand(respondToUserInput, { reportFailure: false });
  const dismiss = useMateCommand(dismissUserInput, { reportFailure: false });
  const sent = useRef(false);
  const [sending, setSending] = useState<StartAnswer>();
  const [dismissing, setDismissing] = useState(false);
  const [failed, setFailed] = useState<"answer" | "notNow">();
  const { changes } = reading;
  const choices = useMemo(
    () =>
      startAskRows(
        ask.start,
        changes?.filter(({ repos }) => repos.some(({ repo }) => repo === ask.start.repo)),
      ),
    [ask.start, changes],
  );
  const unavailable = watching ? "Waiting for a project operator" : reading.unavailable;
  const open = ask.state === "open";
  const requestId = ApprovalRequestId.make(ask.requestId);
  const answer = async (choice: StartAnswer) => {
    if (threadRef === null || sent.current) return;
    sent.current = true;
    setSending(choice);
    setFailed(undefined);
    const result = await reply({
      environmentId: threadRef.environmentId,
      input: {
        threadId: threadRef.threadId,
        requestId,
        answers: startAskResponse(ask.start.id, choice),
      },
    });
    if (result._tag === "Failure") {
      sent.current = false;
      setSending(undefined);
      setFailed("answer");
    }
  };
  const notNow = async () => {
    if (threadRef === null || sent.current) return;
    sent.current = true;
    setDismissing(true);
    setFailed(undefined);
    const result = await dismiss({
      environmentId: threadRef.environmentId,
      input: { threadId: threadRef.threadId, requestId },
    });
    if (result._tag === "Failure") {
      sent.current = false;
      setDismissing(false);
      setFailed("notNow");
    }
  };
  const answers = open && unavailable === undefined;
  return {
    ask: ask.start,
    askId: ask.requestId,
    author: reading.author,
    choices,
    clock: (iso) => answeredAt(Date.parse(iso)),
    failure:
      failed === "answer"
        ? "Could not send your answer. Try again if the question is still open."
        : failed === "notNow"
          ? "Could not close the question. Try again if it is still open."
          : undefined,
    mateName,
    notNow: answers ? { sending: dismissing, onPress: () => void notNow() } : undefined,
    onAnswer: answers ? (choice) => void answer(choice) : undefined,
    sending,
    standing: open
      ? { kind: "open", ...(unavailable === undefined ? {} : { unavailable }) }
      : ask.answer !== undefined
        ? { kind: "answered", answer: ask.answer }
        : ask.state === "dismissed"
          ? { kind: "notNow" }
          : { kind: "closed" },
  };
}
