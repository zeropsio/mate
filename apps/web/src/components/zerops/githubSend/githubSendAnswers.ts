/**
 * What this tab told the engine of each send ask, by request, that its record does not say yet:
 * the person's Not now on its way, or the engine's refusal of an answer. Shared by the ask's card
 * and the conversation's watch (`GithubSendAskWatch`), so each request holds its own and no
 * other's. The engine hears sent at most once per request from this tab, whichever of them saw
 * HQ's send done.
 */
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import { failureWords } from "@t3tools/shared/failureWords";
import { useCallback } from "react";
import { create } from "zustand";

import { threadEnvironment } from "~/state/threads";
import { useMateCommand } from "~/zerops/accountEnvironments";

/** How the person, or HQ's done send, answered: never a token. */
type GithubSendSaid =
  | { readonly outcome: "sent"; readonly url: string; readonly head: string }
  | { readonly outcome: "declined" };

interface GithubSendAnswer {
  /** The person's Not now is on its way. */
  readonly declining: boolean;
  /** The engine's refusal of the last answer, in its words. */
  readonly refusal: string | null;
}

const NONE: GithubSendAnswer = { declining: false, refusal: null };

const useAnswers = create<{ readonly byRequest: Readonly<Record<string, GithubSendAnswer>> }>()(
  () => ({ byRequest: {} }),
);

const setAnswer = (requestId: string, answer: GithubSendAnswer) =>
  useAnswers.setState(({ byRequest }) => ({ byRequest: { ...byRequest, [requestId]: answer } }));

/** This tab's answer to one request. */
export function useGithubSendAnswer(requestId: string): GithubSendAnswer {
  return useAnswers((state) => state.byRequest[requestId] ?? NONE);
}

/** The requests this tab told sent because HQ showed the send done: each once. */
const sentTold = new Set<string>();

/** Whether this tab has a Not now on its way for the request: HQ's done send then answers nothing. */
export const githubSendDeclinePending = (requestId: string): boolean =>
  useAnswers.getState().byRequest[requestId]?.declining === true;

/**
 * Tells the engine how a send ask of the thread ended: sent once per request, as HQ's done send
 * shows it; declined at the person's Not now, not twice while one is on its way.
 */
export function useTellGithubSend(environmentId: EnvironmentId, threadRef: ScopedThreadRef) {
  const answerGithubSendAsk = useMateCommand(threadEnvironment.answerGithubSendAsk, {
    reportFailure: false,
  });
  return useCallback(
    async (requestId: string, said: GithubSendSaid): Promise<void> => {
      if (said.outcome === "sent") {
        if (sentTold.has(requestId) || githubSendDeclinePending(requestId)) return;
        sentTold.add(requestId);
      } else {
        if (githubSendDeclinePending(requestId)) return;
        setAnswer(requestId, { declining: true, refusal: null });
      }
      const result = await answerGithubSendAsk({
        environmentId,
        input: { threadId: threadRef.threadId, requestId, ...said },
      });
      // Taken, the record says it next: the Not now stays on its way until then.
      if (result._tag === "Success" || isAtomCommandInterrupted(result)) return;
      // Refused: the card's Try again may tell it once more.
      if (said.outcome === "sent") sentTold.delete(requestId);
      setAnswer(requestId, {
        declining: false,
        refusal: failureWords(
          squashAtomCommandFailure(result),
          "The Mate did not take the answer.",
        ),
      });
    },
    [answerGithubSendAsk, environmentId, threadRef.threadId],
  );
}
