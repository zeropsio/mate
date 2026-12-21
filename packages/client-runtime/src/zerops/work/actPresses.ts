/**
 * The one answer to which HQ press each act of a change's steps sends, read by every surface that
 * draws them (the change card, its sheet), and which presses the sheet draws under its steps.
 *
 * @module zerops/work/actPresses
 */
import type { ProcessAct, ProcessPress, ProcessStepView } from "./processSteps.ts";

/**
 * The HQ press each act sends at its press, or none for an act that writes nothing there: total,
 * so a new act names its write here before any surface draws it. Ask ‹Mate› to change it aims the
 * composer; HQ's Send back goes once the person's message is out, never at its press. Each value
 * is HQ's press (`HqChangePress`), which the surfaces' writes take.
 */
const ACT_PRESSES = {
  "accept-draft": "accept",
  "accept-merge": "accept-merge",
  "force-merge": "force-merge",
  merge: "merge",
  "stop-check": "stop",
  "try-again": "try-again",
  "update-preview": "rebuild",
  "update-merge": "rebuild-merge",
  "ask-to-change": null,
  drop: null,
  "ask-to-fix": null,
  "accept-piece": null,
  "what-changed": null,
  release: null,
  "release-again": null,
  "run-again": null,
  "open-log": null,
  "open-release": null,
  "open-live-release": null,
  "reconnect-github": null,
  "disconnect-github": null,
  "unarchive-github": null,
  "check-github": null,
  "open-review": null,
  "rebuild-copy": null,
  "sign-in": null,
  "tell-crew": null,
  "open-conversation": null,
  end: null,
} as const satisfies { readonly [Act in ProcessAct]: string | null };

/** An HQ press an act sends. */
type ActPress = NonNullable<(typeof ACT_PRESSES)[ProcessAct]>;

/** The HQ press an act sends at its press; none for an act that writes nothing to HQ. */
export function actPress(act: ProcessAct): ActPress | undefined {
  return ACT_PRESSES[act] ?? undefined;
}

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
  const offer = actPress(act);
  if (offer === undefined) return undefined;
  const offered = writes.find(({ press }) => press === offer);
  return (
    offered ??
    (act === "accept-draft" ? writes.find(({ press }) => press === firstAccept) : undefined)
  );
}

/** What the block's person step holds, where the block draws the standing: the Accepts, Merge and Stop. */
const PERSON_STEP_PRESSES = new Set(["accept", "accept-merge", "force-merge", "merge", "stop"]);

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
 * whether a step draws it or the sheet's card: Send back stands only where its work leaves it to
 * the foot (`sendsBack`).
 */
export function sheetFootPresses<Write extends { readonly press: string }>(
  writes: ReadonlyArray<Write>,
  facts: {
    readonly unmapped: boolean;
    readonly steps: ReadonlyArray<ProcessStepView>;
    /** Its work leaves Send back to the foot (`sheetSendsBack`); absent: no work says otherwise. */
    readonly sendsBack?: boolean | undefined;
  },
): ReadonlyArray<Write> {
  const acts = facts.steps.flatMap(stepPresses).map(({ act }) => act);
  const drawn = new Set<string | undefined>(acts.map(actPress));
  const asks = facts.sendsBack === false || acts.some((act) => ASK_ACTS.has(act));
  return writes.filter(
    ({ press }) =>
      press !== "drop" &&
      !(asks && press === "send-back") &&
      (facts.unmapped || (!PERSON_STEP_PRESSES.has(press) && !drawn.has(press))),
  );
}
