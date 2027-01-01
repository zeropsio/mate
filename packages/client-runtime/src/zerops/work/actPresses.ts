/**
 * The one answer to what a press of a change does (`pressRoute`) and which HQ press it sends, read by
 * every surface that draws it (the change card, its page), and which presses the page draws under
 * its steps.
 *
 * @module zerops/work/actPresses
 */
import type {
  PressedAct,
  ProcessAct,
  ProcessHold,
  ProcessPress,
  ProcessStepView,
} from "./processSteps.ts";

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
  "ask-merge": "ask",
  "take-back-ask": "take-back",
  "not-now": "not-now",
  "decline-ask": "decline-ask",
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
  "github-settings": null,
  "open-repository": null,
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

/** The acts that send a press of HQ's. */
type WriteAct = {
  [Act in ProcessAct]: (typeof ACT_PRESSES)[Act] extends null ? never : Act;
}[ProcessAct];

const isWrite = (act: ProcessAct): act is WriteAct => ACT_PRESSES[act] !== null;

/** What a press of a change does, whichever surface of it was pressed. */
export type PressRoute =
  /** HQ's press, and no other in its place: where HQ offers it no more, nothing is sent. */
  | {
      readonly to: "hq";
      readonly press: ActPress;
      /** Whom an ask to merge asks. */
      readonly people?: ReadonlyArray<string> | undefined;
    }
  /**
   * Its Mate's composer, aimed at the change: with the request to fix what holds it written there
   * (`ask`), or (`sendsBack`) with HQ's Send back once the person's message is out.
   */
  | {
      readonly to: "mate";
      readonly ask?: string | undefined;
      readonly sendsBack: boolean;
    }
  /** Its live release's own sheet. */
  | { readonly to: "live-release"; readonly tag: string }
  /** A page on GitHub, in a new tab. */
  | { readonly to: "page"; readonly url: string }
  /** HQ asks GitHub again for the repository's refused push, or the person frees it there. */
  | {
      readonly to:
        | "open-repository"
        | "check-github"
        | "reconnect-github"
        | "disconnect-github"
        | "unarchive-github";
      readonly repo: string;
    }
  | {
      readonly to:
        | "github-settings"
        | "drop"
        | "release"
        | "crew"
        | "conversation"
        | "sign-in"
        | "what-changed"
        | "nowhere";
    };

/** What the request to fix a held change says of its hold. */
type FixedHold = Pick<ProcessHold, "reason" | "merge" | "clash" | "clashIn">;

/**
 * What "Ask <Mate> to fix it" leaves in the composer aimed at the change: what went wrong, as HQ says
 * it, and what to do. A clash asks for main brought in and the clash alone settled, so the accepted
 * version stays what the person accepted.
 */
function fixAsk(hold: FixedHold | undefined): string {
  if (hold?.clash === true)
    return hold.clashIn === undefined
      ? "It clashes with main. Bring main in and settle only the clash; change nothing else."
      : `It clashes with main in ${hold.clashIn}. Bring main in there and settle only the clash; change nothing else.`;
  const why = hold?.reason === undefined ? "" : `: ${hold.reason.trim().replace(/[.:]$/u, "")}`;
  return `Its ${hold?.merge === true ? "merge didn’t go through" : "check failed"}${why}. Find out why and fix it.`;
}

/**
 * The one reading of a press of a change, for its card and its page: each runs what this says with
 * its own version, confirmation, way back and typed words. Total, so a new act says here what it
 * does before either surface draws it.
 */
export function pressRoute(
  { act, target, url, people }: PressedAct,
  change: {
    /** What holds it, where its work says. */
    readonly hold: FixedHold | undefined;
    /** The repository its GitHub hold is about (`heldRepositoryOf`). */
    readonly repo: string | undefined;
  },
): PressRoute {
  if (isWrite(act))
    return {
      to: "hq",
      press: ACT_PRESSES[act],
      ...(people === undefined ? {} : { people }),
    };
  switch (act) {
    case "ask-to-change":
      return { to: "mate", sendsBack: true };
    case "ask-to-fix":
      return { to: "mate", ask: fixAsk(change.hold), sendsBack: false };
    case "drop":
      return { to: "drop" };
    case "open-release":
      return { to: "release" };
    case "open-live-release":
      return target === undefined ? { to: "nowhere" } : { to: "live-release", tag: target };
    case "open-review":
      return url === undefined ? { to: "nowhere" } : { to: "page", url };
    case "check-github":
      return target === undefined ? { to: "nowhere" } : { to: act, repo: target };
    case "github-settings":
      return { to: act };
    case "open-repository":
    case "reconnect-github":
    case "disconnect-github":
    case "unarchive-github":
      return change.repo === undefined ? { to: "nowhere" } : { to: act, repo: change.repo };
    case "tell-crew":
      return { to: "crew" };
    case "open-conversation":
      return { to: "conversation" };
    case "sign-in":
      return { to: "sign-in" };
    case "what-changed":
      return { to: "what-changed" };
    // Acts of a release, a run, a piece or a copy, never drawn on a change.
    case "accept-piece":
    case "release":
    case "release-again":
    case "run-again":
    case "open-log":
    case "rebuild-copy":
    case "end":
      return { to: "nowhere" };
  }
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
 * the foot (`sendsBack`). Where a step draws Drop, main already holds all of it, and Check again
 * leads nowhere.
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
      !(acts.includes("drop") && press === "rebuild") &&
      (facts.unmapped || (!PERSON_STEP_PRESSES.has(press) && !drawn.has(press))),
  );
}
