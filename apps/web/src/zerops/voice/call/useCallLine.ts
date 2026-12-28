/**
 * OpenAI's line for a call with this Mate: the Mate builds the session, HQ opens it with the key
 * that stands nearest its person, and HQ is told what it costs and how it ended.
 */
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { orgVoice } from "@t3tools/client-runtime/data";
import { HqError } from "@t3tools/client-runtime/zerops/hq";
import type { EnvironmentId, VoiceCallTrace } from "@t3tools/contracts";
import { hqVoiceRefusal } from "@t3tools/shared/hqVoice";
import { AsyncResult } from "effect/reactivity";
import { useLayoutEffect, useMemo, useRef } from "react";

import { environmentCatalog } from "~/connection/catalog";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { useAtomCommand } from "~/state/use-atom-command";
import { voiceEnvironment } from "~/state/voice";
import { useOfficialHq } from "~/zerops/accountHq";
import { isTabShown } from "~/zerops/browserSignals";
import { type CallWho, openingOf } from "~/zerops/voice/call/callDoor";
import {
  type CallEnding,
  type CallFigures,
  type ConnectCall,
  endingOf,
} from "~/zerops/voice/call/callEngine";
import { callLink } from "~/zerops/voice/call/callLink";
import { takeRules } from "~/zerops/voice/call/callRules";
import { seeingSession } from "~/zerops/voice/call/callSight";
import { CallRefused, liveCall } from "~/zerops/voice/call/liveCall";
import { useAccountOrgId, useAccountStoreForAdapters } from "~/zerops/ZeropsAccountData";

const QUIET = { reportFailure: false, reportDefect: false } as const;
/** The call begins without what the page has not read by then. */
const READ_WITHIN_MS = 1500;
/** Until HQ heard of the call, nothing begins on it. */
const HEARD_AGAIN_MS = 1000;
/** What a call costs is told this often, so that a page that vanished loses little of it. */
const FIGURES_APART_MS = 30_000;
/** A call often ends because the link is gone: how it ended is told once it is back. */
const TELLS_APART_MS = 5000;
/** By then HQ has ended the call by itself, as the longest one. */
const TELLS_FOR_MS = 7_200_000;

/** Why HQ ended a call, as its line tells it. */
const HQ_ENDINGS: Readonly<Record<string, CallEnding>> = {
  moved: "moved",
  "key-removed": "key-removed",
  longest: "longest",
  left: "not-restored",
  failed: "openai-failed",
};

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function useCallLine(
  environmentId: EnvironmentId,
  projectId: string | undefined,
  who: CallWho,
): ConnectCall {
  const sessionOf = useAtomCommand(voiceEnvironment.callSession, QUIET);
  const api = useOfficialHq()?.api ?? null;
  const orgId = useAccountOrgId();
  const store = useAccountStoreForAdapters();
  const whoRef = useRef(who);
  useLayoutEffect(() => {
    whoRef.current = who;
  });
  return useMemo(() => {
    const links = new Map<string, ReturnType<typeof callLink>>();
    const tellHq = async (callId: string, figures: CallFigures, trace?: VoiceCallTrace) => {
      if (api === null) throw new CallRefused("unreachable");
      await api.reportVoiceCall(callId, { ...figures, ...(trace === undefined ? {} : { trace }) });
    };
    /** Told until HQ has it, or says that it takes no more of this call. */
    const tellUntilHeard = async (callId: string, figures: CallFigures, trace: VoiceCallTrace) => {
      const until = Date.now() + TELLS_FOR_MS;
      while (Date.now() < until) {
        try {
          return await tellHq(callId, figures, trace);
        } catch (cause) {
          if (cause instanceof HqError && cause.kind === "refused" && cause.status !== 429) return;
        }
        await pause(TELLS_APART_MS);
      }
    };
    return liveCall({
      open: async (offer, conversation, takesOver, sees, holdsRules) => {
        if (api === null || projectId === undefined) throw new CallRefused("unreachable");
        const until = Date.now() + READ_WITHIN_MS;
        while (conversation() === null && Date.now() < until) await pause(50);
        const work = conversation()?.now();
        const built = await sessionOf({
          environmentId,
          input: openingOf(whoRef.current, work, Date.now()),
        });
        if (built._tag !== "Success")
          throw new CallRefused("unreachable", squashAtomCommandFailure(built));
        try {
          const czech = whoRef.current.language === "cs";
          const whole = sees ? seeingSession(built.value.session, czech) : built.value.session;
          const { session, rules } = holdsRules
            ? { session: whole, rules: null }
            : takeRules(whole, czech);
          const { id, answer } = await api.openVoiceCall({
            projectId,
            offer,
            session,
            ...(takesOver === null ? {} : { takesOver }),
          });
          return { callId: id, answer, rules };
        } catch (cause) {
          const refusal = cause instanceof HqError ? hqVoiceRefusal(cause) : undefined;
          throw new CallRefused(refusal === undefined ? "unreachable" : endingOf(refusal), cause);
        }
      },
      watch: (callId, since, ended, figures) => {
        const link = callLink({ since, now: () => performance.now(), hidden: () => !isTabShown() });
        links.set(callId, link);
        const unlink = appAtomRegistry.subscribe(
          environmentCatalog.stateAtom(environmentId),
          (state) => {
            if (AsyncResult.isSuccess(state)) link.sees(state.value.phase === "connected");
          },
          { immediate: true },
        );
        const unwatch =
          store === null || orgId === null
            ? () => undefined
            : appAtomRegistry.subscribe(
                store.data.project(orgVoice, orgId),
                (voice) => {
                  // Unread, lost or not in it yet says nothing of the call: its own line tells
                  // when it drops.
                  const why = voice?.calls.find(({ id }) => id === callId)?.ended ?? null;
                  if (why !== null)
                    ended(
                      (typeof why === "string" ? HQ_ENDINGS[why] : undefined) ?? "openai-failed",
                    );
                },
                { immediate: true },
              );
        let stopped = false;
        const heard = (async () => {
          while (!stopped) {
            try {
              await tellHq(callId, figures());
              break;
            } catch {
              await pause(HEARD_AGAIN_MS);
            }
          }
        })();
        const goesOn = async (): Promise<void> => {
          await pause(FIGURES_APART_MS);
          if (stopped) return;
          // The next one holds it too.
          void tellHq(callId, figures()).catch(() => undefined);
          return goesOn();
        };
        void heard.then(goesOn);
        return {
          heard,
          stop: () => {
            stopped = true;
            unwatch();
            unlink();
          },
        };
      },
      ended: (callId, trace, figures) => {
        const link = links.get(callId);
        links.delete(callId);
        void tellUntilHeard(
          callId,
          figures,
          link === undefined ? trace : { ...trace, link: link.told() },
        );
      },
    });
  }, [api, environmentId, orgId, projectId, sessionOf, store]);
}
