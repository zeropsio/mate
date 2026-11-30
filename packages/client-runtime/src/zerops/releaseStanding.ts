/**
 * Where a merged task's work stands in its application's productions, as HQ answers for its
 * changes (`ReleasePosition`): live, waiting for a release, final, or merged with nothing more
 * said. Final: the application has no production Mate delivers to (it is deployed outside Mate, or
 * there is none yet), so the merge is the last step Mate confirms. Merged: a release with no
 * recorded history comes before the deciding one, or HQ did not answer. Both are true forever and
 * claim nothing about production; every surface that says a task's state reads this one answer.
 */
import type { ReleasePosition } from "@t3tools/shared/hqRelease";

export type ReleaseStanding = "live" | "waiting" | "final" | "merged";

/**
 * A change's: final where HQ names no production for it (none HQ delivers to), live where any
 * production carries it, waiting where every one says not.
 */
export function changeReleaseStanding(position: ReleasePosition | undefined): ReleaseStanding {
  if (position === undefined) return "merged";
  const states = position.production.map((production) => production.state);
  if (states.length === 0) return "final";
  if (states.includes("live")) return "live";
  if (states.every((state) => state === "not")) return "waiting";
  return "merged";
}

/** What HQ answered for an application's merged changes, as its positions read holds it. */
export interface ReleaseAnswer {
  /** Every change asked, `repo:number`. */
  readonly asked: ReadonlyArray<string>;
  readonly positions: ReadonlyArray<ReleasePosition>;
}

type Change = { readonly repo: string; readonly number: number };

/**
 * A merged task's, over its changes: merged where one of them says no more, final where its
 * application has no production Mate delivers to, waiting where one waits, live where each is live. `undefined` while HQ has not been asked about one of them;
 * `answer` `null` where the read failed, which leaves the task merged.
 */
export function taskReleaseStanding(
  changes: ReadonlyArray<Change>,
  answer: ReleaseAnswer | null,
): ReleaseStanding | undefined {
  if (answer === null || changes.length === 0) return "merged";
  const keys = changes.map(({ repo, number }) => `${repo}:${String(number)}`);
  if (keys.some((key) => !answer.asked.includes(key))) return undefined;
  const standings = keys.map((key) =>
    changeReleaseStanding(
      answer.positions.find(({ repo, number }) => `${repo}:${String(number)}` === key),
    ),
  );
  if (standings.includes("merged")) return "merged";
  if (standings.includes("final")) return "final";
  if (standings.includes("waiting")) return "waiting";
  return "live";
}
