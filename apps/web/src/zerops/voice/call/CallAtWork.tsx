/**
 * A call's conversation while the call is on, drawing nothing: it gives the call the hands with
 * which it acts here, and tells it what happens in the work.
 */
import { useAtomValue } from "@effect/atom-react";
import {
  engineRunCards,
  type EngineRunCard,
  mateEngineHostAtom,
} from "@t3tools/client-runtime/data";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { RunId, TurnId } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { type RefObject, useEffect, useLayoutEffect, useMemo, useRef } from "react";

import { useAtomCommand } from "~/state/use-atom-command";
import { threadEnvironment } from "~/state/threads";
import type { ChatMessage } from "~/types";
import { threadActivityAtom } from "~/zerops/mateActivityAtoms";
import { useMateWrite } from "~/zerops/useMateWrite";
import type { CallConversation } from "~/zerops/voice/call/callHands";
import { newsOf, NOTHING_TOLD } from "~/zerops/voice/call/callNews";
import type { CallSession } from "~/zerops/voice/call/callSession";
import { lastRun, type WorkNow, workNow } from "~/zerops/voice/call/callWork";

const NO_RUNS = Atom.make<Readonly<Record<string, EngineRunCard>>>({});
const QUIET = { reportFailure: false } as const;

/** A press as one answer: done, or not. */
const settled = (press: (done: () => void, failed: () => void) => boolean) =>
  new Promise<boolean>((resolve) => {
    if (
      !press(
        () => resolve(true),
        () => resolve(false),
      )
    )
      resolve(false);
  });

export function CallAtWork({
  session,
  serves,
}: {
  readonly session: CallSession;
  readonly serves: RefObject<CallConversation | null>;
}) {
  const { threadRef, mateName } = session.place;
  const write = useMateWrite(threadRef.environmentId, threadRef.threadId, mateName);
  const engine = useAtomValue(mateEngineHostAtom);
  const cards = useAtomValue(
    engine === null
      ? NO_RUNS
      : engine.store.data.project(engineRunCards, {
          environmentId: threadRef.environmentId,
          conversationId: threadRef.threadId,
        }),
  );
  const doing = useAtomValue(threadActivityAtom(scopedThreadKey(threadRef)))?.liveStep?.words;
  const interruptTurn = useAtomCommand(threadEnvironment.interruptTurn, QUIET);
  const withdrawMessage = useAtomCommand(threadEnvironment.withdrawMessage, QUIET);
  const { detail, live, requests } = write;
  const work = useMemo(
    () =>
      detail === undefined || !live
        ? null
        : workNow({
            mateName,
            messages: detail.messages as ReadonlyArray<ChatMessage>,
            cards,
            approvals: requests.approvals,
            userInputs: requests.userInputs,
            doing: doing ?? null,
          }),
    [cards, detail, doing, live, mateName, requests],
  );

  const at = { work, write };
  const latest = useRef(at);
  const last = useRef<WorkNow | null>(null);
  useLayoutEffect(() => {
    latest.current = at;
    if (work === null) return;
    last.current = work;
    serves.current ??= {
      now: () => last.current ?? work,
      post: (text, messageId) =>
        settled((done, failed) =>
          latest.current.write.send(text, done, `call:${messageId}`, failed, { messageId }),
        ),
      answer: (question, value) =>
        settled((done, failed) =>
          latest.current.write.answer(
            question.id,
            question.questionId,
            value,
            done,
            "answer",
            failed,
            true,
          ),
        ),
      withdraw: async (runId) =>
        (
          await withdrawMessage({
            environmentId: threadRef.environmentId,
            input: { threadId: threadRef.threadId, runId: RunId.make(runId) },
          })
        )._tag !== "Failure",
      // Named by its card, the Stop ends that work alone.
      stopWork: async (card) =>
        (
          await interruptTurn({
            environmentId: threadRef.environmentId,
            input: { threadId: threadRef.threadId, turnId: TurnId.make(card) },
          })
        )._tag !== "Failure",
    };
  });

  const before = useRef<WorkNow | null>(null);
  const told = useRef(NOTHING_TOLD);
  const { czech, tell, work: works } = session;
  useEffect(() => {
    if (work === null) return;
    const was = before.current;
    before.current = work;
    works(work.waits !== null ? "asks" : lastRun(work)?.on === true ? "works" : "none");
    // The first picture is what the call was told as it began.
    if (was === null) return;
    const after = newsOf(was, work, told.current, { czech, at: Date.now() });
    told.current = after.told;
    for (const news of after.news) tell(news);
  }, [czech, tell, work, works]);
  return null;
}
