import { askAgainLabel } from "@t3tools/client-runtime/zerops/environments";

import { createElement, type ReactNode } from "react";

import { ContainerPress } from "~/components/zerops/ContainerPress";

import type { WebMateVoice } from "./mateNoticeVoice";

/** The container verbs a surface may press, each the press itself; `held`: why none can be now. */
export type MatePresses = Partial<Record<"start" | "restart", () => void>> & {
  readonly held?: string;
};

/**
 * Stage and retained conversation use the same verb for a container recovery press: it starts or
 * restarts the container, and says so — beside *Try now*, which only asks again, a restart called
 * *Try again* read as the same act (the owner, 2026-10-12).
 */
export function mateRecoveryActionLabel(action: "start" | "restart", busy = false): string {
  return busy ? "Asking Zerops…" : action === "start" ? "Start" : "Restart";
}

/**
 * The verbs a Mate link's voice offers, in the one order every place that says it reads them: its
 * container's Start or Restart, and its ask-again verb (*Try now*, *Try again*).
 */
export function voiceVerbs(actions: ReadonlyArray<string>): {
  readonly container: "start" | "restart" | null;
  readonly askAgain: "Try again" | "Try now" | null;
} {
  return {
    container: actions.includes("start") ? "start" : actions.includes("restart") ? "restart" : null,
    askAgain: askAgainLabel(actions),
  };
}

/**
 * A Mate away, as one line says it beside what it shows (the Design tab): the voice's words, a
 * line's and not a sentence ("Juno is stopped"), with the banner's own press for it, the container's
 * verb where the person may run it, else asking again. Null while the voice is silent.
 */
export interface MateAwayLine {
  readonly words: string;
  readonly press: {
    readonly label: string;
    readonly onPress: () => void;
    readonly busy?: boolean;
  } | null;
  /** In place of `press`: the stage's own line of presses (`MateLinkLine`), where it says them. */
  readonly control?: ReactNode;
}

export function mateAwayLine(input: {
  readonly voice: WebMateVoice;
  readonly presses: MatePresses | undefined;
  readonly busy: boolean;
  readonly onRetry: () => void;
}): MateAwayLine | null {
  const { voice } = input;
  if (voice.surface === "none" || voice.text === null) return null;
  const words = (voice.headline ?? voice.text).replace(/(?<!\.)\.$/u, "");
  const { container, askAgain } = voiceVerbs(voice.actions);
  const press = container === null ? undefined : input.presses?.[container];
  const held = input.presses?.held;
  if (container !== null && press !== undefined && held !== undefined)
    return {
      words,
      press: null,
      control: createElement(ContainerPress, {
        label: mateRecoveryActionLabel(container),
        held,
        onPress: press,
      }),
    };
  if (container !== null && press !== undefined)
    return {
      words,
      press: {
        label: mateRecoveryActionLabel(container, input.busy),
        onPress: press,
        busy: input.busy,
      },
    };
  return { words, press: askAgain === null ? null : { label: askAgain, onPress: input.onRetry } };
}
