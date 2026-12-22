/**
 * OpenAI's line for a call with this Mate, opened by the Mate's own server with its person's key:
 * what the server is told of the conversation, and why it ends a call.
 */
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId, VoiceCallOpenInput, VoiceRefusal } from "@t3tools/contracts";
import { AsyncResult } from "effect/reactivity";
import { type RefObject, useLayoutEffect, useMemo, useRef } from "react";

import { appAtomRegistry } from "~/rpc/atomRegistry";
import { useAtomCommand } from "~/state/use-atom-command";
import { voiceEnvironment } from "~/state/voice";
import type { CallEnding, ConnectCall, Here } from "~/zerops/voice/call/callEngine";
import type { CallConversation } from "~/zerops/voice/call/callHands";
import { hereOf, toldText } from "~/zerops/voice/call/callWork";
import { CallRefused, liveCall } from "~/zerops/voice/call/liveCall";
import { spokenNames } from "~/zerops/voice/spokenNames";
import { voiceRefusalOf } from "~/zerops/voice/useMateVoice";

const QUIET = { reportFailure: false, reportDefect: false } as const;
/** The call begins without what the page has not read by then. */
const READ_WITHIN_MS = 1500;
const MESSAGES_TOLD = 4;

const ENDINGS: Record<VoiceRefusal, CallEnding> = {
  "no-key": "key-removed",
  "not-yours": "key-removed",
  "no-language": "no-language",
  "key-refused": "key-refused",
  "model-refused": "key-not-allowed",
  "no-credit": "no-credit",
  "too-busy": "openai-busy",
  "openai-failed": "openai-failed",
  "storage-failed": "openai-failed",
};

/** Who is on the call and what may be named on it. */
export interface CallWho {
  readonly mateName: string;
  readonly personName: string | undefined;
  readonly projectName: string | undefined;
  /** The names known here, the likeliest first. */
  readonly known: ReadonlyArray<string | null | undefined>;
}

const factsOf = (here: Here): Pick<VoiceCallOpenInput, "work" | "lastResult" | "waits"> => {
  const { question } = here;
  const waits =
    question === null ? here.needs_press : [question.text, ...question.choices].join(" / ");
  const doing = [here.work, here.doing, here.last_remark].filter((part) => part !== null);
  return {
    ...(here.work === "resting" ? {} : { work: toldText(doing.join("; ")) }),
    ...(here.last_result === null ? {} : { lastResult: here.last_result }),
    ...(waits === null ? {} : { waits }),
  };
};

export function useCallLine(
  environmentId: EnvironmentId,
  who: CallWho,
  conversation: RefObject<CallConversation | null>,
): ConnectCall {
  const openCall = useAtomCommand(voiceEnvironment.openCall, QUIET);
  const callEnded = useAtomCommand(voiceEnvironment.callEnded, QUIET);
  const whoRef = useRef(who);
  useLayoutEffect(() => {
    whoRef.current = who;
  });
  return useMemo(
    () =>
      liveCall({
        open: async (offer) => {
          const until = Date.now() + READ_WITHIN_MS;
          while (conversation.current === null && Date.now() < until)
            await new Promise((resolve) => setTimeout(resolve, 50));
          const work = conversation.current?.now();
          const { mateName, personName, projectName, known } = whoRef.current;
          const said = work?.messages.filter(({ closed }) => closed) ?? [];
          const result = await openCall({
            environmentId,
            input: {
              offer,
              mateName,
              ...(personName === undefined ? {} : { personName }),
              ...(projectName === undefined ? {} : { projectName }),
              names: spokenNames({ first: known, messages: said.map(({ text }) => text) }),
              ...(work === undefined ? {} : factsOf(hereOf(work, Date.now()))),
              messages: said
                .slice(-MESSAGES_TOLD)
                .map(({ by, text }) => ({ by, text: toldText(text) })),
            },
          });
          if (result._tag === "Success") return result.value;
          const cause = squashAtomCommandFailure(result);
          const refusal = voiceRefusalOf(cause);
          throw new CallRefused(refusal === undefined ? "unreachable" : ENDINGS[refusal], cause);
        },
        watch: (callId, ended) =>
          appAtomRegistry.subscribe(
            voiceEnvironment.watchCall(JSON.stringify([environmentId, callId])),
            (state) => {
              // Unread or lost says nothing of the call: its own line tells when it drops.
              if (!AsyncResult.isSuccess(state) || state.value.ended === null) return;
              ended(state.value.ended === "left" ? "not-restored" : state.value.ended);
            },
            { immediate: true },
          ),
        ended: (callId, trace) => void callEnded({ environmentId, input: { callId, trace } }),
      }),
    [callEnded, conversation, environmentId, openCall],
  );
}
