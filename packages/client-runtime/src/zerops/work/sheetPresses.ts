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

/**
 * The sheet a press of the work's steps opens instead of a write, the same from every place that
 * draws the steps: Goes out in ‹tag› opens that release, the application's next one, whose What
 * goes out lists the work. None for every other act.
 */
export function stepPressOpens(
  act: ProcessAct,
  appId: string,
): { readonly kind: "release"; readonly groupId: string } | undefined {
  return act === "open-release" ? { kind: "release", groupId: appId } : undefined;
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
 * the menu), every one where the block draws no steps for the standing (`unmapped`). A step that
 * asks the Draft's Mate (Ask ‹Mate› to change it, to fix it) is its reader's one way to send it
 * back: Send back stands for a reviewer who cannot ask it. While a crew's run works in it, its Mate
 * is sent nothing back: the crew lands into it, and its owner tells the crew (`tell-crew`). A Mate
 * that needs the reader's sign-in is asked nothing (`ProcessReader.signIn`): no Ask ‹Mate› to
 * merge main into it.
 */
export function sheetFootPresses<Write extends { readonly press: string }>(
  writes: ReadonlyArray<Write>,
  facts: {
    readonly unmapped: boolean;
    readonly steps: ReadonlyArray<ProcessStepView>;
    readonly signIn?: true | undefined;
    /** A crew's run works in it (`ProcessCrew.run`). */
    readonly crewAtWork?: boolean | undefined;
  },
): ReadonlyArray<Write> {
  const acts = facts.steps.flatMap(stepPresses).map(({ act }) => act);
  const drawn = new Set(acts.map((act) => WRITE_ACTS[act]));
  const asks = acts.some((act) => ASK_ACTS.has(act));
  return writes.filter(
    ({ press }) =>
      press !== "drop" &&
      !((asks || facts.crewAtWork === true) && press === "send-back") &&
      !(facts.signIn === true && press === "ask-mate") &&
      (facts.unmapped || (!PERSON_STEP_PRESSES.has(press) && !drawn.has(press))),
  );
}
