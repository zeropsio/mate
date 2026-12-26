/**
 * A call's conversation while the call is on, drawing nothing: it gives the call the hands with
 * which it acts here, and tells it what happens in the work.
 */
import { useAtomValue } from "@effect/atom-react";
import { engineWork, mateEngineHostAtom, NO_ENGINE_WORK } from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { type RefObject, useEffect, useLayoutEffect, useMemo, useRef } from "react";

import type { ChatMessage } from "~/types";
import { useMateWrite } from "~/zerops/useMateWrite";
import type { CallConversation } from "~/zerops/voice/call/callHands";
import type { CallScreen } from "~/zerops/voice/call/callNews";
import type { CallSession } from "~/zerops/voice/call/callSession";
import { NOT_BEGUN, type WorkNow, workNow } from "~/zerops/voice/call/callWork";

const NO_WORK = Atom.make(NO_ENGINE_WORK);

export function CallAtWork({
  session,
  begun,
  serves,
  screen,
}: {
  readonly session: CallSession;
  /** The conversation has had its first message: the Mate has it, or is about to. */
  readonly begun: boolean;
  readonly serves: RefObject<CallConversation | null>;
  /** What stands on their screen beside the conversation now, read when asked. */
  readonly screen: () => CallScreen | null;
}) {
  const { threadRef, mateName } = session.place;
  const { detail, live, requests } = useMateWrite(
    threadRef.environmentId,
    threadRef.threadId,
    mateName,
  );
  const engine = useAtomValue(mateEngineHostAtom);
  const held = useAtomValue(
    engine === null
      ? NO_WORK
      : engine.store.data.project(engineWork, {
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
              work: held,
              approvals: requests.approvals,
              userInputs: requests.userInputs,
            }),
    [begun, detail, held, live, mateName, requests],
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

  // What stands on their screen, read again as the work moves along: its page in view may change.
  const { looks } = session;
  useEffect(() => {
    if (work !== null) looks(screen());
  }, [looks, screen, work]);
  return null;
}
