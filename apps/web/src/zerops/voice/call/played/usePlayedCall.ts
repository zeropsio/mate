/** The real call over recorded voices, with a conversation that answers as the script expects. */
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useEffect, useRef, useState } from "react";

import { callAgain, type CallPlace, dismissCall, startCall, useCallStore } from "../callSession";
import type { WorkNow } from "../callWork";
import { playedCall } from "./playedCall";

/** How long Nova works on what the call sent. */
const WORKS_MS = 6000;
const AT_REST: WorkNow = {
  messages: [],
  runs: [],
  step: null,
  paused: null,
  waits: null,
};

const DONE = "Hotovo. Nadpis i Zrušit jsou menší, časy jsou po půl hodině.";

export function usePlayedCall(mate: Pick<CallPlace, "mateName" | "tint" | "shape">) {
  const session = useCallStore((state) => state.session);
  const [words, setWords] = useState("");
  const [sent, setSent] = useState<ReadonlyArray<string>>([]);
  const held = useRef("");
  const work = useRef(AT_REST);
  const put = (text: string) => {
    held.current = text;
    setWords(text);
  };
  useEffect(
    () => () => {
      useCallStore.getState().session?.end();
      dismissCall();
    },
    [],
  );
  const send = (text: string, id: string) =>
    new Promise<{ readonly kind: "sent" }>((resolve) => {
      setTimeout(() => {
        put("");
        setSent((before) => [...before, text]);
        const message = { id, by: "person", text, closed: true, card: "played" } as const;
        work.current = {
          ...AT_REST,
          messages: [{ ...message, at: Date.now(), fromCall: true, heldBy: null }],
        };
        resolve({ kind: "sent" });
        const on = useCallStore.getState().session;
        on?.work("works");
        setTimeout(() => {
          on?.work("none");
          on?.tell({ kind: "say", text: DONE });
        }, WORKS_MS);
      }, 520);
    });
  const done = async () => true;
  const start = (from: number) => {
    put("");
    setSent([]);
    work.current = AT_REST;
    startCall({
      place: {
        ...mate,
        threadRef: {
          environmentId: EnvironmentId.make("environment-design"),
          threadId: ThreadId.make("thread-design"),
        },
        projectName: "plant-shop",
      },
      from,
      connect: playedCall(),
      czech: true,
      box: {
        read: () => held.current,
        write: put,
        keep: put,
        send,
        sendPast: (text, id) => ({ id, outcome: send(text, id) }),
        holds: () => false,
        waits: () => false,
        taken: () => false,
        bare: () => true,
        stuck: () => false,
        stop: done,
        answer: done,
      },
      panel: { show: () => ({ shown: false, why: "nothing to show here" }) },
      conversation: () => ({
        now: () => work.current,
        unseenSince: () => null,
      }),
    });
  };
  return { session, words, sent, start, again: callAgain };
}
