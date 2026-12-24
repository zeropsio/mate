/**
 * The Continue and End of an HQ operation that waits for its maker (design-system §9 Acts): the
 * press says its working word in the same frame and holds, both presses hold while either is on
 * its way, the wait cue comes at 1 s and "Waiting on Mate's servers · N s" at 10 s, and HQ's refusal is said
 * under them in HQ's words until the next press. The state is the account's operations' own
 * (`actOf`, the last press of this very intent), so a sheet closed and opened again, or the row
 * beside it, draws the same press; a press after a lost answer asks HQ about it under its own id.
 *
 * @module zerops/useOperationPresses
 */
import { PRESSING, type ActState } from "@t3tools/client-runtime/data";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";

import { actView, type ActView, type ActWords } from "./act";
import { HQ_UNFOLLOWED, useAccountOperationsOptional, type PressIntent } from "./accountOperations";
import { useSecondsNowMs } from "./useNowMs";

const NO_PRESS = Atom.make<ActState | null>(null);

/** What a refusal says where HQ gave no words of its own. */
export const OPERATION_PRESS_REFUSED = "It didn't go through. Try again.";

const wordsOf = (label: string, working: string): ActWords => ({
  label,
  working,
  waitsOn: "Mate's servers",
  unconfirmed: HQ_UNFOLLOWED,
  failed: ({ reason }) => reason ?? OPERATION_PRESS_REFUSED,
});

/** One press as its button draws it. */
export interface OperationPress {
  readonly word: string;
  /** On its way, this press or the other: the button holds. */
  readonly held: boolean;
  /** This press is on its way: `aria-busy`. */
  readonly busy: boolean;
  readonly press: () => void;
}

export interface OperationPresses {
  /** Absent where HQ offers the reader no Continue. */
  readonly continue: OperationPress | undefined;
  /** Absent where HQ offers the reader no End. */
  readonly end: OperationPress | undefined;
  /** Either is on its way. */
  readonly busy: boolean;
  /** What stopped the last press, in HQ's words, said as a `Failure size="line"`. */
  readonly failure: string | null;
  /** A quiet line under the presses: whose wait and how long, or what is known of a lost answer. */
  readonly line: string | null;
}

function useAct(intent: PressIntent | undefined): ActState | null {
  const operations = useAccountOperationsOptional();
  // The intent is rebuilt on every render; its body is what names its press.
  const key =
    intent === undefined
      ? null
      : JSON.stringify(typeof intent === "function" ? intent("") : intent);
  const atom = useMemo(
    () => (operations === null || intent === undefined ? NO_PRESS : operations.actOf(intent)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [operations, key],
  );
  return useAtomValue(atom);
}

/**
 * The presses of one waiting operation: `continueIntent` its maker's Continue (`label` HQ's press,
 * Continue or Try again, or a surface's own act with its `pressing` word), `endIntent` the End HQ
 * offers the reader.
 */
export function useOperationPresses(
  continueIntent: PressIntent | undefined,
  endIntent: PressIntent | undefined,
  label = "Continue",
  pressing = (PRESSING as Readonly<Record<string, string>>)[label] ?? PRESSING.Continue,
): OperationPresses {
  const operations = useAccountOperationsOptional();
  const continued = useAct(continueIntent);
  const ended = useAct(endIntent);
  const working = continued?.stage === "working" || ended?.stage === "working";
  const nowMs = useSecondsNowMs(working);
  const continueView = actView(wordsOf(label, pressing), continued, nowMs);
  const endView = actView(wordsOf("End", "Ending…"), ended, nowMs);
  const pressOf = (intent: PressIntent | undefined, view: ActView): OperationPress | undefined =>
    intent === undefined
      ? undefined
      : {
          word: view.word,
          held: working,
          busy: view.busy,
          press: () => {
            if (working || operations === null) return;
            // Its state is the account's record of it; the promise says nothing more.
            void operations.press(intent).catch(() => undefined);
          },
        };
  const said = ended !== null && ended.stage !== "done" ? endView : continueView;
  return {
    continue: pressOf(continueIntent, continueView),
    end: pressOf(endIntent, endView),
    busy: working,
    failure: said.failure,
    line: endView.busy ? endView.line : said.line,
  };
}
