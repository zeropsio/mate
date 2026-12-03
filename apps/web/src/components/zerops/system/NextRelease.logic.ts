/**
 * What goes to production next, said once per page: "2 changes ready for production" with its
 * commits and the one verb (Review release); a release on its way ("Putting v0.1.4 live"); one that
 * didn't go live, with production still running what it ran (See why); or nothing at all while
 * nothing waits.
 *
 * Read from the release the flow offers (`useReleaseOffer`) and the card's reading of it
 * (`cardReady`). Pure: no React.
 */
import { flowVerbLabel } from "@t3tools/client-runtime/zerops/projectFlow";
import { workActivityWords, WORK_PRESS_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { REVIEW_RELEASE_LABEL } from "@t3tools/client-runtime/zerops/reviewVerdict";

import type { CardReady } from "../projects/projectCard.logic";
import type { ReleaseOffer } from "../ZeropsReleaseVerb";

export type NextReleaseView =
  | { readonly kind: "none" }
  | {
      readonly kind: "ready";
      readonly title: string;
      readonly facts: ReadonlyArray<string>;
      readonly verb: string;
    }
  | { readonly kind: "releasing"; readonly title: string; readonly verb: string }
  | {
      readonly kind: "failed";
      readonly pill: string;
      readonly title: string;
      readonly facts: ReadonlyArray<string>;
      readonly verb: string;
    };

const plural = (count: number, atLeast: boolean, one: string, many: string) =>
  `${atLeast ? "At least " : ""}${String(count)} ${count === 1 && !atLeast ? one : many}`;

/** "2 changes ready for production", "At least 3 changes ready for production". */
export function nextReleaseTitle(
  ready: Pick<CardReady, "count" | "atLeast" | "changeCount"> | undefined,
): string {
  if (ready === undefined) return "Changes ready for production";
  const changes =
    ready.changeCount === undefined
      ? plural(ready.count, ready.atLeast, "change", "changes")
      : plural(ready.changeCount, false, "change", "changes");
  return `${changes} ready for production`;
}

/** What stands muted after the title: its commits where they are counted apart, where it is now. */
function readyFacts(ready: CardReady | undefined, onStage: boolean | undefined): string[] {
  if (ready === undefined) return [];
  const facts: string[] = [];
  if (ready.changeCount !== undefined)
    facts.push(
      `${String(ready.count)}${ready.atLeast ? "+" : ""} ${ready.count === 1 && !ready.atLeast ? "commit" : "commits"}`,
    );
  if (ready.stage !== undefined && onStage !== undefined)
    facts.push(onStage ? `on ${ready.stage}` : `not on ${ready.stage} yet`);
  return facts;
}

/**
 * The next release's state. `release`: whether the flow offers one, one is on its way, and the tag
 * on its way to production (`ReleaseOffer.inFlight`, HQ's `release.inFlight` — never the next
 * patch it would suggest); `ready`: `cardReady(flow)`; `onStage`: whether the stage runs
 * every change it carries (`undefined` while unread, or where there is no stage).
 */
export function nextReleaseView(input: {
  readonly release: {
    readonly offered: boolean;
    readonly releasing: boolean;
    readonly inFlight?: string | undefined;
  };
  readonly ready: CardReady | undefined;
  readonly onStage?: boolean | undefined;
}): NextReleaseView {
  const { release, ready } = input;
  if (release.releasing)
    return {
      kind: "releasing",
      title:
        release.inFlight === undefined
          ? flowVerbLabel("release", true)
          : `Putting ${release.inFlight} live`,
      verb: "See progress",
    };
  if (!release.offered) return { kind: "none" };
  if (ready?.failed === true)
    return {
      kind: "failed",
      pill: "Didn't go live",
      title: nextReleaseTitle(ready),
      facts: ready.from === undefined ? [] : [`${ready.from} still runs`],
      verb: WORK_PRESS_WORDS.seeWhy,
    };
  return {
    kind: "ready",
    title: nextReleaseTitle(ready),
    facts: readyFacts(ready, input.onStage),
    verb: REVIEW_RELEASE_LABEL,
  };
}

/** The reader's failed release is a wait on the Board and Overview. */
export function failedBoardRelease(tag: string) {
  return {
    kind: "failed",
    title: workActivityWords("release", true, tag),
    verb: WORK_PRESS_WORDS.seeWhy,
  } as const;
}

/** The Merged lane's release offer names its tag and carries. */
export function boardReleaseView(
  release: ReleaseOffer | undefined,
  carries: ReadonlyArray<string> | null | undefined,
) {
  if (release?.releasing === true)
    return {
      kind: "releasing",
      title: workActivityWords("release", false, release.inFlight),
      verb: "See progress",
    } as const;
  if (release?.offered !== true) return undefined;
  const count = carries?.length;
  return {
    kind: "ready",
    title:
      release.tag === undefined ? "Release to production" : WORK_PRESS_WORDS.release(release.tag),
    verb: WORK_PRESS_WORDS.review,
    words:
      count === undefined
        ? undefined
        : `takes ${plural(count, false, "merged work", "merged works")}`,
  } as const;
}
