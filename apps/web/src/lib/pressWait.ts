/**
 * A press whose command waits (a Mate's link coming back) says so on the button that was pressed.
 * The command's owner reports the wait (`waitOfPress`, from `pressOnMate`), the kit's button draws
 * it (`usePressWait`), and no surface between them carries it.
 *
 * @module lib/pressWait
 */
import { useCallback, useRef, useState } from "react";

/** How long a press waits before its button says so: a shorter wait would only flicker. */
export const PRESS_WAIT_SHOWN_MS = 300;

type Hears = (answer: Promise<unknown>) => void;

/** The press being handled now, while its handler runs. */
let underWay: Hears | null = null;

/** Runs a press's handler; `hears` is told the answer of each command in it that waits. */
export function pressUnderWay<T>(hears: Hears, run: () => T): T {
  const outer = underWay;
  underWay = hears;
  try {
    return run();
  } finally {
    underWay = outer;
  }
}

/** The command of the press being handled waits, and `answer` ends that; nothing outside a press. */
export function waitOfPress(answer: Promise<unknown>): void {
  underWay?.(answer);
}

/** Runs `run` once `ms` pass; the returned call ends that. */
type After = (ms: number, run: () => void) => () => void;

const afterOnClock: After = (ms, run) => {
  const timer = setTimeout(run, ms);
  return () => clearTimeout(timer);
};

/**
 * Hears a button's waits and tells `show` when to draw one: once the wait has lasted
 * `PRESS_WAIT_SHOWN_MS`, until the last answer it waits for is in, however that went.
 */
export function pressWaits(show: (waits: boolean) => void, after: After = afterOnClock): Hears {
  let waits = 0;
  return (answer) => {
    waits += 1;
    const cancel = after(PRESS_WAIT_SHOWN_MS, () => show(true));
    const ended = () => {
      cancel();
      waits -= 1;
      if (waits === 0) show(false);
    };
    answer.then(ended, ended);
  };
}

/** A button's press handler, and whether the command it pressed still waits. */
export function usePressWait<E>(onPress: ((event: E) => void) | undefined): {
  readonly onPress: ((event: E) => void) | undefined;
  readonly waits: boolean;
} {
  const [waits, setWaits] = useState(false);
  const hears = useRef<Hears | null>(null);
  const press = useCallback(
    (event: E) => {
      hears.current ??= pressWaits(setWaits);
      pressUnderWay(hears.current, () => onPress?.(event));
    },
    [onPress],
  );
  return { onPress: onPress === undefined ? undefined : press, waits };
}
