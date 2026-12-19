/**
 * Where releases took a change in Production, and the words for Stage refusing it.
 *
 * Pure: no network, no clock, no platform globals (rule R1).
 *
 * @module changeHistory
 */
import type { HqChange } from "@t3tools/shared/hqChanges";

/**
 * A release that landed in Production (`landedReleases`): the changes it took live and those a roll
 * back took out, by number, as HQ recorded its membership; none where HQ recorded none.
 */
export interface LandedRelease {
  readonly tag: string;
  /** When it went live there (`releaseLiveAt`); absent where the flow knows no moment. */
  readonly at?: string | undefined;
  readonly took: ReadonlyArray<number>;
  readonly removed: ReadonlyArray<number>;
}

/** One move a landed release made of a change: it took it live, or a roll back took it out. */
export interface ChangeReleaseMove {
  readonly kind: "live" | "rolled-back";
  readonly tag: string;
  readonly at?: string | undefined;
}

/** The release that brought a live change to Production, and when it landed there. */
export interface ChangeLiveRelease {
  readonly tag: string;
  /** When it went live there (`releaseLiveAt`); absent where the flow knows no moment. */
  readonly at?: string | undefined;
  /** A roll back took it out before: it is live again. */
  readonly again?: true | undefined;
}

/**
 * A merged or live change's way through Production's releases: each time it went live and a roll
 * back took it out (`before`, oldest first), then, while HQ places it live, the release that
 * brought it there this time (`live`).
 */
export interface ChangeReleaseHistory {
  readonly before: ReadonlyArray<ChangeReleaseMove>;
  readonly live?: ChangeLiveRelease | undefined;
}

const NO_HISTORY: ChangeReleaseHistory = { before: [] };

/**
 * The one reading of a change's history in Production, which its card, its sheet and its rule in
 * the conversation draw: the landed releases' recorded membership walked oldest first, with HQ's
 * Work verdict deciding whether it is live now and which release brought it (`stands.since`), so
 * a newer release never renames the one it went live in. A move the records make after HQ's
 * verdict (a release HQ does not count live) is left out.
 */
export function changeReleaseHistory(
  number: number,
  work: HqChange["work"],
  landed: ReadonlyArray<LandedRelease>,
): ChangeReleaseHistory {
  if (work?.state !== "live" && work?.state !== "merged") return NO_HISTORY;
  const moves: ChangeReleaseMove[] = [];
  let on = false;
  for (const { tag, at, took, removed } of landed) {
    const move = (kind: ChangeReleaseMove["kind"]) =>
      moves.push(at === undefined ? { kind, tag } : { kind, tag, at });
    if (removed.includes(number)) {
      move("rolled-back");
      on = false;
    } else if (!on && took.includes(number)) {
      move("live");
      on = true;
    }
  }
  const current = on ? moves.pop() : undefined;
  if (work.state === "merged") return moves.length === 0 ? NO_HISTORY : { before: moves };
  const tag = work.stands?.since ?? current?.tag;
  if (tag == null) return { before: moves };
  const at = landed.find((release) => release.tag === tag)?.at;
  const again = moves.some(({ kind }) => kind === "rolled-back");
  return {
    before: moves,
    live: { tag, ...(at === undefined ? {} : { at }), ...(again ? { again: true } : {}) },
  };
}

/** Stage's refusal of a merged change, with HQ's reason where it gave one. */
export function stageDidNotTakeWords(reason: string | null | undefined): string {
  return `Stage did not take it${reason ? `: ${reason}` : ""}`;
}
