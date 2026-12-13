/**
 * A person's press of a crew's command (design-system §9): Rebuild its copy, Resume, Drop it, an
 * answer to a crewmate. Its end is the crew's answer: from the press its button says its working
 * word and the crew's other presses hold, one press of a crew at a time; answered, the crew's line
 * shows what it now is; refused or unanswered, the failure is said in place until the next press.
 * A press the crew can no longer take (a second tab's Rebuild of a copy since set up) its decider
 * refuses, so the moment between the answer and the feed needs no hold of its own. Every surface
 * of the same crew draws the same press; none keeps a flag or words of its own.
 *
 * @module zerops/crew/crewAct
 */
import type { ActState } from "@t3tools/client-runtime/data";
import { CREW_PRESS_WORKING } from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewCommand, CrewCommandResult } from "@t3tools/contracts";
import { create } from "zustand";

import { actView } from "../act";
import { onAccountLifetimeClose } from "../accountLifetime";
import { useSecondsNowMs } from "../useNowMs";

/** One press of a crew's: which command, when, and the failure its answer said. */
export interface CrewCommandPress {
  readonly key: string;
  readonly tag: CrewCommand["_tag"];
  readonly pressedAt: number;
  /** Why it did not take, in the crew's words; `null` while it is under way. */
  readonly failure: string | null;
}

/** The press under way on a crew's card: which, in its working word, and past a second the cue. */
export interface CrewPressing {
  readonly key: string;
  readonly word: string;
  readonly cue: boolean;
}

const useCrewPresses = create<{ readonly presses: Readonly<Record<string, CrewCommandPress>> }>(
  () => ({
    presses: {},
  }),
);

const setPress = (subject: string, press: CrewCommandPress | null) =>
  useCrewPresses.setState((state) => {
    const { [subject]: _gone, ...rest } = state.presses;
    return { presses: press === null ? rest : { ...rest, [subject]: press } };
  });

onAccountLifetimeClose(() => {
  useCrewPresses.setState({ presses: {} });
});

/** A command as its press is told apart from the crew's others. */
export const crewCommandKey = (command: CrewCommand): string => JSON.stringify(command);

/** Where a crew press stands: working until answered, failed with its words; none once taken. */
export function crewPressState(press: CrewCommandPress | null): ActState | null {
  if (press === null) return null;
  return press.failure === null
    ? { stage: "working", sinceMs: press.pressedAt }
    : { stage: "failed", code: null, reason: press.failure, taken: false };
}

const workingWord = (tag: CrewCommand["_tag"]): string =>
  tag === "rebuildCopy" ? CREW_PRESS_WORKING.rebuildCopy : CREW_PRESS_WORKING.sending;

/**
 * The press on `subject` (the crew's environment and id). `send` sends the command and answers
 * its result or `null` where it did not take; `failed` words that, read after it settled.
 */
export function useCrewAct(
  subject: string | null,
  send: (command: CrewCommand) => Promise<CrewCommandResult | null>,
  failed: () => string,
): {
  readonly pressing: CrewPressing | null;
  readonly refused: string | null;
  readonly press: (command: CrewCommand) => boolean;
} {
  const press = useCrewPresses((state) =>
    subject === null ? null : (state.presses[subject] ?? null),
  );
  const state = crewPressState(press);
  const working = state?.stage === "working";
  const nowMs = useSecondsNowMs(working);
  const view =
    press === null
      ? null
      : actView(
          {
            label: "",
            working: workingWord(press.tag),
            waitsOn: "the Mate",
            unconfirmed: "",
            failed: ({ reason }) => reason ?? "",
          },
          state,
          nowMs,
        );
  return {
    pressing:
      press !== null && working && view !== null
        ? { key: press.key, word: view.word, cue: view.cue }
        : null,
    refused: press?.failure ?? null,
    press: (command) => {
      if (subject === null || working) return false;
      const pressed: CrewCommandPress = {
        key: crewCommandKey(command),
        tag: command._tag,
        pressedAt: Date.now(),
        failure: null,
      };
      setPress(subject, pressed);
      void send(command).then((result) => {
        if (useCrewPresses.getState().presses[subject] !== pressed) return;
        setPress(subject, result === null ? { ...pressed, failure: failed() } : null);
      });
      return true;
    },
  };
}
