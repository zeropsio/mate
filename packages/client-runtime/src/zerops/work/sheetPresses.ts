/**
 * Which presses a change sheet draws under its steps, and the write each press of a step runs.
 *
 * @module zerops/work/sheetPresses
 */
import type { ProcessAct, ProcessPress, ProcessStepView } from "./processSteps.ts";

/** The acts of the reader's step that write to HQ, and the offer each one runs. */
const WRITE_ACTS: Partial<Record<ProcessAct, string>> = {
  "accept-draft": "accept",
  "accept-merge": "accept-merge",
  merge: "merge",
  "ask-mate": "ask-mate",
  "stop-check": "stop",
  "try-again": "try-again",
  "update-preview": "rebuild",
  "update-merge": "rebuild-merge",
};

/**
 * The write a press of the work's steps runs: HQ's offer for its act, pinned to what the sheet
 * read (a plain Accept falls back to HQ's first Accept). None for an act that writes nothing: a
 * step draws a write's act only where the same read offers it (`changeWorkProcess`).
 */
export function stepPressWrite<Write extends { readonly press: string }>(
  act: ProcessAct,
  writes: ReadonlyArray<Write>,
  firstAccept: string | undefined,
): Write | undefined {
  const offer = WRITE_ACTS[act];
  if (offer === undefined) return undefined;
  const offered = writes.find(({ press }) => press === offer);
  return (
    offered ??
    (act === "accept-draft" ? writes.find(({ press }) => press === firstAccept) : undefined)
  );
}

/** What the block's person step holds, where the block draws the standing: the Accepts, Merge and Stop. */
const PERSON_STEP_PRESSES = new Set(["accept", "accept-merge", "merge", "stop"]);

/** The acts that ask the work's Mate from its steps: Ask ‹Mate› to change it, to fix it. */
const ASK_ACTS: ReadonlySet<ProcessAct> = new Set<ProcessAct>(["ask-to-change", "ask-to-fix"]);

/** Every press a step draws. */
function stepPresses(step: ProcessStepView): ReadonlyArray<ProcessPress> {
  switch (step.kind) {
    case "step":
      return step.presses;
    case "person":
      return [
        ...step.presses,
        ...(step.quiet ?? []),
        ...(step.opens === undefined ? [] : [step.opens]),
      ];
    case "link":
      return [step.press];
  }
}

/**
 * The presses under the sheet's steps: each offer of HQ's no step draws, Drop aside (it stands in
 * the menu), every one where the block draws no steps for the standing (`unmapped`). Asking the
 * Draft's Mate (Ask ‹Mate› to change it, to fix it) is its reader's one way to send it back,
 * whether a step draws it or the sheet's card (`cardAsks`): Send back stands only for a reviewer
 * who cannot ask it. While a crew's run
 * works in it, its Mate is sent nothing back: the crew lands into it, and its owner tells the crew
 * (`tell-crew`).
 */
export function sheetFootPresses<Write extends { readonly press: string }>(
  writes: ReadonlyArray<Write>,
  facts: {
    readonly unmapped: boolean;
    readonly steps: ReadonlyArray<ProcessStepView>;
    /** A crew's run works in it (`ProcessCrew.run`). */
    readonly crewAtWork?: boolean | undefined;
    /** The sheet's card stands Ask ‹Mate› to change it (`cardAsksToChange`). */
    readonly cardAsks?: boolean | undefined;
  },
): ReadonlyArray<Write> {
  const acts = facts.steps.flatMap(stepPresses).map(({ act }) => act);
  const drawn = new Set(acts.map((act) => WRITE_ACTS[act]));
  const asks = facts.cardAsks === true || acts.some((act) => ASK_ACTS.has(act));
  return writes.filter(
    ({ press }) =>
      press !== "drop" &&
      !((asks || facts.crewAtWork === true) && press === "send-back") &&
      (facts.unmapped || (!PERSON_STEP_PRESSES.has(press) && !drawn.has(press))),
  );
}
