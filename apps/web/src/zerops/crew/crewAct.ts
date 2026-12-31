/**
 * A person's press of a crew's command (design-system §9): Rebuild its copy, Resume, Drop it, an
 * answer to a crewmate, a plan's Accept. From the press its button says its working word and the
 * crew's other presses hold, one press of a crew at a time, until the press ends: most on the
 * crew's answer; a plan's Accept or Drop, an answer to a question and a Stop, on the later fact of
 * the crew's record showing it taken (*Followed*, `crewPressShown`), so no surface draws the plan,
 * the question or the run at work again between the answer and the feed. Refused or unanswered, the
 * failure is said in place until the next press.
 * A press the crew can no longer take (a second tab's Rebuild of a copy since set up) its decider
 * refuses. Every surface of the same crew draws the same press; none keeps a flag or words of its
 * own.
 *
 * @module zerops/crew/crewAct
 */
import type { ActState } from "@t3tools/client-runtime/data";
import { crewPieceRead } from "@t3tools/client-runtime/zerops/crew/crewPieceStands";
import { crewRunRead } from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import { CREW_PRESS_WORKING } from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewCommand, CrewSnapshot } from "@t3tools/contracts";
import { create } from "zustand";

import { actView } from "../act";
import { onAccountLifetimeClose } from "../accountLifetime";
import { useSecondsNowMs } from "../useNowMs";
import { crewPressFailedWords, type UseCrewCommand } from "./useCrewCommand";

/** One press of a crew's: which command, on what record, when, and what the crew answered. */
export interface CrewCommandPress {
  readonly key: string;
  readonly command: CrewCommand;
  /** The crew's record the person pressed on: what the press answers stands in it. */
  readonly seen: CrewSnapshot | null;
  readonly pressedAt: number;
  /** The crew answered that it took the press. */
  readonly taken: boolean;
  /** Why it did not take, in the crew's words; `null` while it is under way or once taken. */
  readonly failure: string | null;
}

/** The press under way on a crew's card: which, in its working word, and past a second the cue. */
export interface CrewPressing {
  readonly key: string;
  readonly command: CrewCommand;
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

/**
 * Whether the crew's record `snapshot` shows what a taken press did, where the press ends on that
 * fact: a plan's Accept or Drop once none of its rows is still proposed; an answer once the
 * question it answered, as the person saw it (`seen`), no longer stands, whatever the crewmate
 * asks next; a Stop once the run it names neither starts nor goes on. Every other press ends on the
 * crew's answer.
 */
export function crewPressShown(
  command: CrewCommand,
  seen: CrewSnapshot | null,
  snapshot: CrewSnapshot | null,
): boolean {
  switch (command._tag) {
    case "answer": {
      const asked = seen?.attention.find(
        (row) =>
          row.replyKey === command.replyKey &&
          row.kind === "question" &&
          row.handle === command.handle &&
          row.taskId === command.taskId,
      );
      if (asked === undefined) return true;
      if (snapshot === null) return false;
      return !snapshot.attention.some((row) => row.id === asked.id && row.at === asked.at);
    }
    case "planAccept":
    case "planDiscard": {
      if (snapshot === null) return false;
      const proposed = new Set(
        snapshot.board.tasks
          .filter((task) => crewPieceRead(task).stage === "proposed")
          .map((task) => task.id),
      );
      return command.taskIds.every((id) => !proposed.has(id));
    }
    case "stop": {
      if (snapshot === null) return false;
      return (
        snapshot.starting?.run !== command.runId &&
        crewRunRead(snapshot).active?.id !== command.runId
      );
    }
    default:
      return true;
  }
}

/**
 * Where a crew press stands on the crew's record: working until it ends, failed with its words;
 * none once it ended (`crewPressShown`).
 */
export function crewPressState(
  press: CrewCommandPress | null,
  snapshot: CrewSnapshot | null,
): ActState | null {
  if (press === null) return null;
  if (press.failure !== null)
    return { stage: "failed", code: null, reason: press.failure, taken: false };
  if (press.taken && crewPressShown(press.command, press.seen, snapshot)) return null;
  return { stage: "working", sinceMs: press.pressedAt };
}

const workingWord = (tag: CrewCommand["_tag"]): string =>
  tag === "rebuildCopy" || tag === "planAccept" || tag === "answer" || tag === "stop"
    ? CREW_PRESS_WORKING[tag]
    : CREW_PRESS_WORKING.sending;

/** The crew's one press, as a surface of the crew draws and sends it. */
export interface CrewAct {
  readonly pressing: CrewPressing | null;
  readonly refused: string | null;
  /** The press refused was words told to the lead (`tell`): their own field says why. */
  readonly refusedTell: boolean;
  /**
   * Sends `before` first, one after another (a paused run's Resume before its plan's Accept), and
   * `command` last, which the press is: the first that does not take fails it. `false` where a
   * press of the crew's is already under way.
   */
  readonly press: (
    command: CrewCommand,
    before?: ReadonlyArray<CrewCommand>,
    onTaken?: () => void,
  ) => boolean;
}

/**
 * The press on `subject` (the crew's environment and id), whose record `snapshot` is, sent through
 * the crew's `commands`; a press that does not take is said in the crew's words.
 */
export function useCrewAct(
  subject: string | null,
  snapshot: CrewSnapshot | null,
  commands: Pick<UseCrewCommand, "send" | "sendAll" | "lastFailure">,
): CrewAct {
  const press = useCrewPresses((state) =>
    subject === null ? null : (state.presses[subject] ?? null),
  );
  const state = crewPressState(press, snapshot);
  const working = state?.stage === "working";
  const nowMs = useSecondsNowMs(working);
  const view =
    press === null
      ? null
      : actView(
          {
            label: "",
            working: workingWord(press.command._tag),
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
        ? { key: press.key, command: press.command, word: view.word, cue: view.cue }
        : null,
    refused: press?.failure ?? null,
    refusedTell: press !== null && press.failure !== null && press.command._tag === "tell",
    press: (command, before = [], onTaken) => {
      if (subject === null || working) return false;
      const pressed: CrewCommandPress = {
        key: crewCommandKey(command),
        command,
        seen: snapshot,
        pressedAt: Date.now(),
        taken: false,
        failure: null,
      };
      setPress(subject, pressed);
      void (async () => {
        // What goes before it and the press, one job of the Mate's: a closed tab cuts none of it.
        const taken =
          before.length === 0
            ? (await commands.send(command)) !== null
            : await commands.sendAll([...before, command]);
        if (useCrewPresses.getState().presses[subject] !== pressed) return;
        if (!taken)
          return setPress(subject, {
            ...pressed,
            failure: crewPressFailedWords(commands.lastFailure()),
          });
        // Taken, it stays under way until the crew's record shows it (`crewPressState`).
        setPress(subject, { ...pressed, taken: true });
        onTaken?.();
      })();
      return true;
    },
  };
}
