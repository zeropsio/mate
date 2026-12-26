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
import { Atom } from "effect/reactivity";
import { type RefObject, useEffect, useLayoutEffect, useMemo, useRef } from "react";

import type { ChatMessage } from "~/types";
import { useMateWrite } from "~/zerops/useMateWrite";
import type { CallConversation } from "~/zerops/voice/call/callHands";
import type { CallSession } from "~/zerops/voice/call/callSession";
import { NOT_BEGUN, type WorkNow, workNow } from "~/zerops/voice/call/callWork";

const NO_RUNS = Atom.make<Readonly<Record<string, EngineRunCard>>>({});

export function CallAtWork({
  session,
  begun,
  serves,
}: {
  readonly session: CallSession;
  /** The conversation has had its first message: the Mate has it, or is about to. */
  readonly begun: boolean;
  readonly serves: RefObject<CallConversation | null>;
}) {
  const { threadRef, mateName } = session.place;
  const { detail, live, requests } = useMateWrite(
    threadRef.environmentId,
    threadRef.threadId,
    mateName,
  );
  const engine = useAtomValue(mateEngineHostAtom);
  const cards = useAtomValue(
    engine === null
      ? NO_RUNS
      : engine.store.data.project(engineRunCards, {
          environmentId: threadRef.environmentId,
          conversationId: threadRef.threadId,
        }),
  );
  const work = useMemo(
    () =>
      detail === undefined && !begun
        ? NOT_BEGUN
        : detail === undefined || !live
          ? null
          : workNow({
              mateName,
              messages: detail.messages as ReadonlyArray<ChatMessage>,
              cards,
              approvals: requests.approvals,
              userInputs: requests.userInputs,
            }),
    [begun, cards, detail, live, mateName, requests],
  );

  const last = useRef<WorkNow | null>(null);
  const unseen = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (work === null) {
      unseen.current ??= Date.now();
      return;
    }
    last.current = work;
    unseen.current = null;
    serves.current ??= { now: () => last.current ?? work, unseenSince: () => unseen.current };
  });

  // Left, it serves the call no more: the next view that does reads the conversation anew.
  useLayoutEffect(
    () => () => {
      serves.current = null;
    },
    [serves],
  );

  const { sees } = session;
  useEffect(() => {
    if (work !== null) sees(work);
  }, [sees, work]);
  return null;
}
