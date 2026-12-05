/**
 * What goes to production next, said once per page: "2 changes ready for production" with its
 * commits and the one verb (Review release); a release on its way ("Putting v0.1.4 live"); one that
 * didn't go live, with production still running what it ran (See why); or nothing at all while
 * nothing waits.
 *
 * Read from the release the flow offers (`useReleaseOffer`) and the card's reading of it
 * (`cardReady`). Pure: no React.
 */
import { changeTitle } from "@t3tools/client-runtime/zerops/projectFlow";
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
    readonly standing?: ProductionStandingInput | undefined;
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
  if (!release.offered) return { kind: "none" };
  const standing = productionStanding(
    release.standing ?? (ready?.failed === true ? { outcome: { kind: "failed" } } : {}),
  );
  if (standing.kind === "failed" || standing.kind === "stalled")
    return {
      kind: "failed",
      pill: standing.text,
      title: nextReleaseTitle(ready),
      facts: ready?.from === undefined ? [] : [`${ready.from} still runs`],
      verb: "See why",
    };
  return {
    kind: "ready",
    title: nextReleaseTitle(ready),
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
  if (summary.total === 0 && (summary.changeCount ?? 0) === 0) return undefined;
  return {
    count: summary.total,
    ...(summary.changeCount === undefined ? {} : { changeCount: summary.changeCount }),
    atLeast: summary.atLeast,
    stage: flow.ladder.mainStages[0]?.name,
    from: flow.releases.find((release) => release.standing === "live")?.tag,
    failed: flow.releaseFailure !== undefined,
    // HQ names a release's changes by their titles, or (an older answer) by their squash subjects,
    // whose "(#n)" the title drops.
    ...(summary.subjects.length === 0
      ? {}
      : { names: { subjects: summary.subjects.map(changeTitle), more: summary.more } }),
  };
}

/**
 * The next release as the Board's box says it, one row among what waits on the reader: "Release to
 * production", what it carries ("3 changes merged since v0.1.3"), and its one verb — Review release;
 * on its way, its tag and See progress; one that didn't go live, what still runs and See why.
 * `null` while nothing waits or is on its way.
 */
export function boardReleaseRow(input: Parameters<typeof nextReleaseView>[0]): {
  readonly title: string;
  readonly line: ReadonlyArray<{ readonly text: string; readonly tone?: "failed" }>;
  readonly verb: string;
} | null {
  const view = nextReleaseView(input);
  const { ready } = input;
  const title = "Release to production";
  switch (view.kind) {
    case "none":
      return null;
    case "releasing":
      return { title, line: [{ text: view.title }], verb: view.verb };
    case "failed":
      return {
        title,
        line: [{ text: view.pill, tone: "failed" }, ...view.facts.map((text) => ({ text }))],
        verb: view.verb,
      };
    case "ready": {
      if (ready === undefined) return { title, line: [], verb: view.verb };
      const changes =
        ready.changeCount === undefined
          ? plural(ready.count, ready.atLeast, "change", "changes")
          : plural(ready.changeCount, false, "change", "changes");
      const since = ready.from === undefined ? "" : ` since ${ready.from}`;
      // What it carries by name, where HQ read it: one change by its title, more by the first and a
      // count, so a release whose changes came by no task says where it came from.
      const names = ready.names;
      const [first] = names?.subjects ?? [];
      const rest = names === undefined ? 0 : names.subjects.length - 1 + names.more;
      return {
        title,
        line: [
          {
            text:
              first === undefined
                ? `${changes} merged${since}`
                : rest === 0
                  ? `"${first}" merged${since}`
                  : `"${first}" and ${plural(rest, false, "more change", "more changes")} merged${since}`,
          },
        ],
        verb: view.verb,
      };
    }
  }
}
