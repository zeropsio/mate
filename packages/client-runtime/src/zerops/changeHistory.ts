/**
 * A change's history, as its card in a conversation unfolds it under its line: each step that
 * happened, oldest first, with the time and the person HQ recorded for it — its versions
 * accepted, its merge (or its drop), Stage taking it or not, and the release it went live in. A
 * step HQ recorded no time for stands without one; a step that has not happened is not there.
 *
 * Pure: no network, no clock, no platform globals (rule R1).
 *
 * @module changeHistory
 */
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { Release, ReleaseRollout } from "@t3tools/shared/hqRelease";

import {
  changeMergedWords,
  changePastActor,
  changeStageDeployment,
  type ChangePlacement,
  type StandingReader,
} from "./changeStatus.ts";
import type { ReleaseEndedEvent } from "./projectFlow.ts";
import type { ReleaseStanding } from "./releaseStanding.ts";

type ChangeIdentity = Pick<HqChange, "repo" | "number">;
type VersionSummary = Pick<
  NonNullable<HqChange["versions"]>[number],
  "number" | "acceptedAt" | "acceptedBy" | "byRule"
>;

/** The recorded release that brought a change to production, and when it landed there. */
export interface ChangeLiveRelease {
  readonly tag: string;
  /** When its deploy there ended; absent where HQ said no time. */
  readonly at?: string;
}

/**
 * The release a change went live in: a landed release whose history names it. Retained deploy
 * receipts can name the release after production moves on while HQ still places the change live.
 */
export function changeLiveRelease(
  change: ChangeIdentity,
  releases: ReadonlyArray<Pick<Release, "tag" | "history">> | undefined,
  environments:
    | ReadonlyArray<{
        readonly release?: Pick<ReleaseRollout, "tag" | "landed" | "endedAt"> | null | undefined;
      }>
    | undefined,
  ended: ReadonlyArray<Pick<ReleaseEndedEvent, "tag" | "outcome" | "endedAt">>,
  position: ReleaseStanding | undefined,
): ChangeLiveRelease | undefined {
  const landed = new Map<string, string | undefined>();
  for (const { release } of environments ?? [])
    if (release?.landed === true) landed.set(release.tag, release.endedAt ?? undefined);
  if (position === "live") {
    for (const event of ended)
      if (event.outcome === "live" && landed.get(event.tag) === undefined)
        landed.set(event.tag, event.endedAt);
  }
  const tag = releases?.find(
    (release) =>
      landed.has(release.tag) &&
      release.history?.changes.some(
        ({ repo, number }) => repo === change.repo && number === change.number,
      ) === true,
  )?.tag;
  if (tag === undefined) return undefined;
  const at = landed.get(tag);
  return at === undefined ? { tag } : { tag, at };
}

/** Stage's refusal of a merged change, with HQ's reason where it gave one. */
export function stageDidNotTakeWords(reason: string | null | undefined): string {
  return `Stage did not take it${reason ? `: ${reason}` : ""}`;
}

export interface ChangeHistoryInput {
  readonly change: ChangeIdentity & {
    readonly state: HqChange["state"];
    readonly standing?: HqChange["standing"] | undefined;
    readonly merge?: HqChange["merge"] | undefined;
    readonly mergedSha?: HqChange["mergedSha"] | undefined;
    readonly mergedAt?: HqChange["mergedAt"] | undefined;
    readonly closedAt?: HqChange["closedAt"] | undefined;
    readonly closedByMate?: HqChange["closedByMate"] | undefined;
    readonly landedWith?: HqChange["landedWith"] | undefined;
    readonly acceptedVersion?: VersionSummary | undefined;
    readonly versions?: ReadonlyArray<VersionSummary> | undefined;
  };
  readonly reader: Pick<StandingReader, "mateName" | "userId" | "person">;
  readonly placement?: ChangePlacement | undefined;
  /** Where HQ's release positions put the merged change. */
  readonly release?: ReleaseStanding | undefined;
  /** The release it went live in (`changeLiveRelease`). */
  readonly live?: ChangeLiveRelease | undefined;
}

export interface ChangeHistoryStep {
  readonly key: string;
  readonly words: string;
  /** When HQ recorded it; absent where it recorded no time. */
  readonly at?: string;
  readonly tone: "done" | "failed" | "live";
}

const upper = (words: string) => `${words.charAt(0).toUpperCase()}${words.slice(1)}`;

function step(
  key: string,
  words: string,
  at: string | null | undefined,
  tone: ChangeHistoryStep["tone"] = "done",
): ChangeHistoryStep {
  return at == null ? { key, words, tone } : { key, words, at, tone };
}

/** Each step of the change that happened, oldest first. */
export function changeHistory({
  change,
  reader,
  placement,
  release,
  live,
}: ChangeHistoryInput): ReadonlyArray<ChangeHistoryStep> {
  const versions =
    change.versions ?? (change.acceptedVersion === undefined ? [] : [change.acceptedVersion]);
  const accepted = [...versions]
    .sort((left, right) => left.number - right.number)
    .map((version) => {
      const by =
        version.byRule === true ? "automatically" : changePastActor(version.acceptedBy, reader);
      const who = by === undefined ? "" : by === "automatically" ? ` ${by}` : ` by ${by}`;
      return step(
        `accepted:${version.number}`,
        `Version ${version.number} accepted${who}`,
        version.acceptedAt,
      );
    });
  if (change.state === "closed") {
    const ended = change.standing?.change;
    const words =
      change.landedWith !== undefined
        ? `Merged as part of #${change.landedWith}`
        : ended?.kind === "dropped" && ended.reason === "on GitHub"
          ? "Closed on GitHub"
          : change.closedByMate === true
            ? `Dropped by ${reader.mateName}`
            : "Dropped";
    return [...accepted, step("closed", words, change.closedAt)];
  }
  if (change.state !== "merged") return accepted;
  const merged = step(
    "merged",
    upper(changeMergedWords(change, reader) ?? "merged"),
    change.mergedAt,
  );
  const stage =
    placement === undefined
      ? undefined
      : changeStageDeployment({ mergedSha: change.mergedSha ?? null }, placement);
  const onStage =
    stage?.kind === "live"
      ? [step("stage", "On Stage", stage.job.endedAt)]
      : stage?.kind === "failed"
        ? [step("stage", stageDidNotTakeWords(stage.reason), stage.job.endedAt, "failed")]
        : [];
  const inProduction =
    live !== undefined
      ? [step("live", `Live in Production · ${live.tag}`, live.at, "live")]
      : release === "live"
        ? [step("live", "Live in Production", undefined, "live")]
        : [];
  return [...accepted, merged, ...onStage, ...inProduction];
}
