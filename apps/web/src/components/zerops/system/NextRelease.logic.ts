/**
 * What goes to production next, said once per page: "2 changes ready for production" with its
 * commits and the one verb (Review release); a release on its way ("Putting v0.1.4 live"); one that
 * didn't go live, with production still running what it ran (See why); or nothing at all while
 * nothing waits.
 *
 * Read from the release the flow offers (`useReleaseOffer`) and the card's reading of it
 * (`cardReady`). Pure: no React.
 */
import { recordedLive } from "@t3tools/client-runtime/zerops";
import { releaseMissedWords, type GitMiss } from "@t3tools/client-runtime/zerops";
import { carriedWords, type ReleaseCommits } from "@t3tools/client-runtime/zerops/carriedWords";
import { REVIEW_RELEASE_LABEL } from "@t3tools/client-runtime/zerops/reviewVerdict";
import {
  productionStanding,
  type ProductionStandingInput,
} from "@t3tools/client-runtime/zerops/work/placeLine";
import type { ZeropsProjectFlow } from "~/zerops/projectFlows";

import type { CardReady } from "../projects/projectCard.logic";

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
      /** The failed release's tag: *See why* opens that release's sheet, with its cause and way out. */
      readonly tag: string;
    };

/**
 * "2 changes ready for production": what the release carries, by HQ's one count of it
 * (`ReleaseOffer.carries`); unsaid while HQ has not said.
 */
export function readyForProductionWords(
  carries: number | undefined,
  commits?: ReleaseCommits,
): string {
  return `${carriedWords(carries ?? 0, commits) ?? "Changes"} ready for production`;
}

/** What stands muted after the title: its commits where they are counted apart, where it is now. */
function readyFacts(ready: CardReady | undefined, onStage: boolean | undefined): string[] {
  if (ready === undefined) return [];
  // A release of commits alone counts them in its title.
  const facts =
    ready.changeCount === 0
      ? []
      : [
          `${String(ready.count)}${ready.atLeast ? "+" : ""} ${ready.count === 1 && !ready.atLeast ? "commit" : "commits"}`,
        ];
  if (ready.stage !== undefined && onStage !== undefined)
    facts.push(onStage ? `on ${ready.stage}` : `not on ${ready.stage} yet`);
  return facts;
}

/** Whether the last release's failure is said though none is offered: only Production's key holds the next. */
export function failureSpeaks(release: {
  readonly keyless?: true | undefined;
  readonly failed?: string | undefined;
}): boolean {
  return release.keyless === true && release.failed !== undefined;
}

/**
 * The next release's state. `release`: whether the flow offers one, one is on its way, the tag
 * on its way to production (`ReleaseOffer.inFlight`, HQ's `release.inFlight` — never the next
 * patch it would suggest), and the tag of the last one that ended without landing
 * (`ReleaseOffer.failed`, `project.release`): the one answer to whether it failed, the flow's
 * `standing` giving only its words; `ready`: `cardReady(flow)`; `onStage`: whether the stage runs
 * every change it carries (`undefined` while unread, or where there is no stage).
 */
export function nextReleaseView(input: {
  readonly release: {
    readonly offered: boolean;
    readonly releasing: boolean;
    readonly inFlight?: string | undefined;
    readonly standing?: ProductionStandingInput | undefined;
    /** Production's deploy key alone holds it (`ReleaseOffer.keyless`): how the last one ended is still said. */
    readonly keyless?: true | undefined;
    /** The last release that ended without landing (`ReleaseOffer.failed`); `undefined` where none did. */
    readonly failed?: string | undefined;
    /** To a Git production: how much of it was not pushed (`projectRelease.missed`). */
    readonly missed?: GitMiss | undefined;
    /** How many changes it carries (`ReleaseOffer.carries`). */
    readonly carries?: number | undefined;
    /** What it carries where that is no change (`ReleaseOffer.commits`). */
    readonly commits?: ReleaseCommits | undefined;
  };
  readonly ready: CardReady | undefined;
  readonly onStage?: boolean | undefined;
}): NextReleaseView {
  const { release, ready } = input;
  if (release.releasing) {
    const shared =
      release.inFlight !== undefined && release.standing?.inFlight === release.inFlight
        ? release.standing
        : undefined;
    const standing = productionStanding({
      ...shared,
      outcome: { kind: "releasing" },
      inFlight: release.inFlight,
    });
    return {
      kind: "releasing",
      title: [standing.text, standing.byline].filter((word) => word !== undefined).join(" · "),
      verb: "See progress",
    };
  }
  if (!release.offered && !failureSpeaks(release)) return { kind: "none" };
  const title = readyForProductionWords(release.carries, release.commits);
  // What runs at a Git production is its repository's: only the push is said.
  if (release.failed !== undefined && release.missed !== undefined)
    return {
      kind: "failed",
      pill: releaseMissedWords(release.failed, release.missed),
      title,
      facts: [],
      verb: "See why",
      tag: release.failed,
    };
  if (release.failed !== undefined) {
    const told = productionStanding(release.standing ?? {});
    const standing =
      told.kind === "failed" || told.kind === "stalled"
        ? told
        : productionStanding({ tag: release.failed, outcome: { kind: "failed" } });
    return {
      kind: "failed",
      pill: standing.text,
      title,
      facts: ready?.from === undefined ? [] : [`${ready.from} still runs`],
      verb: "See why",
      tag: release.failed,
    };
  }
  return {
    kind: "ready",
    title,
    facts: readyFacts(ready, input.onStage),
    verb: REVIEW_RELEASE_LABEL,
  };
}

/**
 * The release waiting for production as an application's flow reads it (`flow.release.summary`),
 * in the card's shape (`CardReady`), so a page holding a `ZeropsProjectFlow` builds `NextRelease`
 * as a page holding a `GroupFlow` does (`cardReady`). `undefined` while HQ has not read what a
 * release would carry, and where it carries nothing.
 */
export function readyOfFlow(flow: ZeropsProjectFlow): CardReady | undefined {
  const { summary, summaryRead } = flow.release;
  if (summary === undefined || summaryRead === "pending") return undefined;
  if (summary.total === 0 && summary.changeCount === 0) return undefined;
  return {
    count: summary.total,
    changeCount: summary.changeCount,
    atLeast: summary.atLeast,
    stage: flow.ladder.mainStages[0]?.name,
    from: flow.releases.find(recordedLive)?.tag,
  };
}
