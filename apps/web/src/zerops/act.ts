/**
 * A person's act, drawn from its one state (design-system §9): the press acknowledges in the same
 * frame with its working word, the wait cue comes at 1 s, whose wait and how long at 10 s; a
 * failure is said where the press stands, in its act's words. The state is the data layer's
 * (`actState`, through the account's operations); a surface keeps no flag and no words of its own,
 * and a press is a dispatch, never a promise to wrap in one.
 */
import type { ActEnd, ActState } from "@t3tools/client-runtime/data";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";

import { useAccountOperationsOptional, type PressIntent } from "./accountOperations";
import { useSecondsNowMs } from "./useNowMs";

/** An act's words, declared once with it. */
export interface ActWords<Result = unknown> {
  readonly label: string;
  /** Said from the press on, in the same frame: "Stopping…". */
  readonly working: string;
  /** Whose wait it is, said past 10 s: "HQ". */
  readonly waitsOn: string;
  /** Said when its answer was lost and the owner names no next step. */
  readonly unconfirmed: string;
  /** Its failure, in the person's words, from the owner's code and words. */
  readonly failed: (failure: {
    readonly code: string | null;
    readonly reason: string | null;
  }) => string;
  /** What its end says beside what the object shows, where it says more; `null` for nothing. */
  readonly done?: (result: Result) => string | null;
}

/** What the press and the line under it draw. */
export interface ActView {
  /** The press's words. */
  readonly word: string;
  /** Under way: the press holds. */
  readonly busy: boolean;
  /** Past a second under way: the stepped wait cue. */
  readonly cue: boolean;
  /** A quiet line under the press: whose wait and how long, what is known, or what its end said. */
  readonly line: string | null;
  /** Its failure, said as a `Failure size="line"`. */
  readonly failure: string | null;
}

export const ACT_CUE_MS = 1_000;
export const ACT_WHOSE_MS = 10_000;

/** The one display function: an act's state, at `nowMs`, in its words. The clock only words it. */
export function actView<Result>(
  words: ActWords<Result>,
  state: ActState | null,
  nowMs: number,
): ActView {
  const ready = { word: words.label, busy: false, cue: false, line: null, failure: null };
  if (state === null) return ready;
  switch (state.stage) {
    case "working": {
      const elapsed = state.sinceMs === null ? 0 : Math.max(0, nowMs - state.sinceMs);
      return {
        word: words.working,
        busy: true,
        cue: elapsed >= ACT_CUE_MS,
        line:
          elapsed >= ACT_WHOSE_MS
            ? `Waiting on ${words.waitsOn} · ${Math.floor(elapsed / 1_000)} s`
            : null,
        failure: null,
      };
    }
    case "unconfirmed":
      return { ...ready, line: state.next ?? words.unconfirmed };
    case "failed":
      return { ...ready, failure: words.failed(state) };
    case "done":
      return { ...ready, line: words.done?.(state.result as Result) ?? null };
  }
}

const NO_ACT = Atom.make<ActState | null>(null);

/**
 * One act on one intent: its view, and its press. `undefined` where it cannot be sent here (no
 * account, nothing to press). Pressed again while its answer is lost, it asks the owner by the same
 * request id and never starts a second one (`press`).
 */
export function useAct<Result>(
  words: ActWords<Result>,
  end: ActEnd,
  intent: PressIntent | undefined,
): { readonly view: ActView; readonly press: () => void } | undefined {
  const operations = useAccountOperationsOptional();
  const atom = useMemo(
    () => (operations === null || intent === undefined ? NO_ACT : operations.actOf(intent, end)),
    [end, intent, operations],
  );
  const state = useAtomValue(atom);
  const nowMs = useSecondsNowMs(state?.stage === "working");
  if (operations === null || intent === undefined) return undefined;
  const view = actView(words, state, nowMs);
  return {
    view,
    press: () => {
      if (view.busy) return;
      // Its state is the data layer's; the promise carries nothing a surface reads.
      operations.press(intent).catch(() => undefined);
    },
  };
}
