/**
 * OpenAI's line for a call with this Mate, opened by the Mate's own server with its person's key:
 * what the server is told of the conversation, and why it ends a call.
 */
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId, VoiceRefusal } from "@t3tools/contracts";
import { AsyncResult } from "effect/reactivity";
import { useLayoutEffect, useMemo, useRef } from "react";

import { environmentCatalog } from "~/connection/catalog";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { useAtomCommand } from "~/state/use-atom-command";
import { voiceEnvironment } from "~/state/voice";
import { useMateCommand } from "~/zerops/accountEnvironments";
import { isTabShown } from "~/zerops/browserSignals";
import { type CallWho, openingOf } from "~/zerops/voice/call/callDoor";
import type { CallEnding, ConnectCall } from "~/zerops/voice/call/callEngine";
import { callLink } from "~/zerops/voice/call/callLink";
import { CallRefused, liveCall } from "~/zerops/voice/call/liveCall";
import { voiceRefusalOf } from "~/zerops/voice/useMateVoice";

const QUIET = { reportFailure: false, reportDefect: false } as const;
/** A call often ends because the link is gone: how it ended is told once it is back. */
const TELLS_APART_MS = 5000;
/** By then the server has ended the call by itself, as the longest one. */
const TELLS_FOR_MS = 7_200_000;

async function tellUntilHeard(tell: () => Promise<{ readonly _tag: string }>): Promise<void> {
  const until = Date.now() + TELLS_FOR_MS;
  while (Date.now() < until) {
    if ((await tell())._tag === "Success") return;
    await new Promise((resolve) => setTimeout(resolve, TELLS_APART_MS));
  }
}

/** The call begins without what the page has not read by then. */
const READ_WITHIN_MS = 1500;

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
  moved: "moved",
  longest: "longest",
};

export function useCallLine(environmentId: EnvironmentId, who: CallWho): ConnectCall {
  const openCall = useAtomCommand(voiceEnvironment.openCall, QUIET);
  const callEnded = useMateCommand(voiceEnvironment.callEnded, QUIET);
  const whoRef = useRef(who);
  useLayoutEffect(() => {
    whoRef.current = who;
  });
  return useMemo(() => {
    const links = new Map<string, ReturnType<typeof callLink>>();
    return liveCall({
      open: async (offer, conversation, takesOver) => {
        const until = Date.now() + READ_WITHIN_MS;
        while (conversation() === null && Date.now() < until)
          await new Promise((resolve) => setTimeout(resolve, 50));
        const work = conversation()?.now();
        const result = await openCall({
          environmentId,
          input: openingOf(offer, whoRef.current, work, Date.now(), takesOver),
        });
        if (result._tag === "Success") return result.value;
        const cause = squashAtomCommandFailure(result);
        const refusal = voiceRefusalOf(cause);
        throw new CallRefused(refusal === undefined ? "unreachable" : ENDINGS[refusal], cause);
      },
      watch: (callId, since, ended) => {
        const link = callLink({ since, now: () => performance.now(), hidden: () => !isTabShown() });
        links.set(callId, link);
        const unlink = appAtomRegistry.subscribe(
          environmentCatalog.stateAtom(environmentId),
          (state) => {
            if (AsyncResult.isSuccess(state)) link.sees(state.value.phase === "connected");
          },
          { immediate: true },
        );
        let isHeard = () => {};
        const heard = new Promise<void>((resolve) => {
          isHeard = resolve;
        });
        const unwatch = appAtomRegistry.subscribe(
          voiceEnvironment.watchCall(JSON.stringify([environmentId, callId])),
          (state) => {
            // Unread or lost says nothing of the call: its own line tells when it drops.
            if (!AsyncResult.isSuccess(state)) return;
            isHeard();
            if (state.value.ended === null) return;
            ended(state.value.ended === "left" ? "not-restored" : state.value.ended);
          },
          { immediate: true },
        );
        return {
          heard,
          stop: () => {
            unwatch();
            unlink();
          },
        };
      },
      ended: (callId, trace) => {
        const link = links.get(callId);
        links.delete(callId);
        const told = link === undefined ? trace : { ...trace, link: link.told() };
        void tellUntilHeard(() => callEnded({ environmentId, input: { callId, trace: told } }));
      },
    });
  }, [callEnded, environmentId, openCall]);
}
