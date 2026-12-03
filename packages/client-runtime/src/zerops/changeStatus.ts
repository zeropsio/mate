import type { HqChange, HqChangeNext, HqPreview, StopBuildPin } from "@t3tools/shared/hqChanges";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";

import type { ApplicationLadder } from "./applicationLadder.ts";
import { buildProgress, previewBuildInProgress, waitingForPreviewStage } from "./buildProgress.ts";
import { BUILD_SUMMARY_WORDS, buildWords, shortBuildWords, type BuildState } from "./buildWords.ts";
import { stopPreviewBuildPin } from "./changeAct.ts";
import type { HqDeliveryEnvironment } from "./hq/environments.ts";
import { CHECKING_WORD, WORK_STATE_WORDS } from "./phaseWords.ts";
import { displayChangeTitle } from "./projectFlow.ts";
import type { ReleaseStanding } from "./releaseStanding.ts";
import { changeOnStage } from "./stageMarks.ts";
import { standingRow, type StandingPhraseKey, type StandingRow } from "./standingTable.ts";
import { workState, type WorkState } from "./work/workState.ts";

export interface StandingReader {
  readonly mateName: string;
  readonly userId?: string | undefined;
  readonly person: (userId: string) => string | undefined;
  readonly clock: (iso: string) => string;
  readonly relatedChange?: (
    repo: string,
    number: number,
  ) =>
    | { readonly title: string; readonly authorUserId?: HqChange["authorUserId"] | undefined }
    | undefined;
}

export const unnamedStandingReader: StandingReader = {
  mateName: "Its Mate",
  person: () => undefined,
  clock: (iso) => iso,
};

/** Name a past actor only from the user HQ recorded for that event. */
export function changePastActor(
  userId: string | undefined,
  reader: Pick<StandingReader, "userId" | "person">,
): string | undefined {
  if (userId === undefined) return undefined;
  return userId === reader.userId ? "you" : reader.person(userId);
}

/** The accepted version's receipt, in the reader's words and clock. */
export function changeAcceptedWords(
  version: NonNullable<ChangeFacts["acceptedVersion"]>,
  reader: StandingReader,
): string {
  const by = changePastActor(version.acceptedBy, reader);
  const accepted =
    version.byRule === true
      ? "Accepted automatically"
      : by === undefined
        ? "Accepted"
        : `Accepted by ${by}`;
  return `${accepted} ${reader.clock(version.acceptedAt)}`;
}

/** Who merged a change, as HQ recorded it: "you" for that person, none where it named no one. */
export function changeMerger(
  change: { readonly merge?: HqChange["merge"] | undefined },
  reader: Pick<StandingReader, "userId" | "person">,
): string | undefined {
  return change.merge?.state === "merged" ? changePastActor(change.merge.by, reader) : undefined;
}

/**
 * How a merged change was merged, in the words its line says after its state: "merged by Ada K.",
 * "merged automatically", "merged on GitHub"; none where HQ recorded neither a rule nor a person.
 */
export function changeMergedWords(
  change: Pick<ChangeFacts, "merge" | "standing">,
  reader: Pick<StandingReader, "userId" | "person">,
): string | undefined {
  const ended = change.standing?.change;
  const merged = ended?.kind === "merged" ? ended : undefined;
  if (merged?.note === "by rule") return "merged automatically";
  const merger = changeMerger(change, reader);
  const by = merger === undefined ? "" : ` by ${merger}`;
  if (merged?.reason === "on GitHub") return `merged on GitHub${by}`;
  return merger === undefined ? undefined : `merged${by}`;
}

type ChangeIdentity = Pick<HqChange, "repo" | "number">;
type ChangeFacts = ChangeIdentity &
  Pick<HqChange, "title"> & {
    readonly [
      Field in
        | "acceptedVersion"
        | "asks"
        | "may"
        | "merge"
        | "next"
        | "previewBuild"
        | "pullRequest"
        | "revision"
        | "standing"
        | "state"
    ]?: HqNavigationChange[Field] | undefined;
  } & {
    readonly mergedSha?: HqChange["mergedSha"] | undefined;
    readonly release?: ReleaseStanding | undefined;
    /** The release that carries it live, where one is read (`changeLiveRelease`). */
    readonly liveIn?: string | undefined;
  };

export interface ChangePlacement {
  /** HQ's current Preview observations for this change's Mate. */
  readonly previews?: ReadonlyArray<HqPreview> | undefined;
  readonly ladder?:
    | {
        readonly mainStages: ReadonlyArray<{ readonly id: string }>;
        readonly production: ApplicationLadder["production"];
      }
    | undefined;
  readonly environments?:
    | ReadonlyArray<
        Pick<HqDeliveryEnvironment, "id" | "tier" | "jobs"> &
          Partial<Pick<HqDeliveryEnvironment, "release">>
      >
    | undefined;
  readonly stageScope?: Parameters<typeof changeOnStage>[2];
}

export interface ChangeStatus {
  readonly phase: WorkState;
  /** The place reported for the change, or the destination of its displayed build. */
  readonly place?: "draft" | "preview" | "stage" | "production";
  readonly kind:
    | "asks"
    | "open"
    | "stuck"
    | "waiting"
    | "building"
    | "failed"
    | "stopped"
    | "arrived"
    | "live";
  readonly build?: BuildState;
  readonly failureLabel?: string;
  readonly previewNote?: string;
  readonly short: string;
  /** The version's acceptance receipt while the change is ready to merge. */
  readonly accepted?: string;
  /**
   * How a merged change was merged, said after its state ("merged by Ada K."), where its state is
   * not that already.
   */
  readonly merged?: string;
  readonly sentence: string;
  readonly press?: "Review" | "View" | "Stop" | "See progress" | "See why";
  readonly stop?: StopBuildPin;
}

const PEOPLE = new Intl.ListFormat("en", { type: "disjunction" });
const ON_PREVIEW = "on the Preview";
const OFF_PREVIEW = "not on the Preview now";

function versionOnPreview(
  change: ChangeIdentity,
  version: number,
  previews: ChangePlacement["previews"],
): boolean {
  return (
    previews?.some(
      (part) =>
        part.kind === "version" &&
        part.repo === change.repo &&
        part.number === change.number &&
        part.version === version,
    ) ?? false
  );
}

/** Name what HQ currently reports in place of the accepted version in the sheet. */
export function previewReplacementNote(
  change: ChangeIdentity,
  version: number | undefined,
  previews: ChangePlacement["previews"],
): string | undefined {
  if (version === undefined || versionOnPreview(change, version, previews)) return undefined;
  const replacement = previews?.find(
    (part) =>
      part.kind === "version" &&
      part.repo === change.repo &&
      part.number !== undefined &&
      part.version !== undefined,
  );
  if (replacement?.number === undefined) return undefined;
  const there =
    replacement.number === change.number
      ? `Version ${replacement.version}`
      : `Change #${replacement.number}`;
  return `This version is no longer ${ON_PREVIEW}. ${there} is there now.`;
}

/** A deploy counts as Stage for a merge only at an environment the ladder says follows main. */
export function changeStageDeployment(
  change: Pick<HqChange, "mergedSha">,
  { ladder, environments, stageScope }: ChangePlacement,
) {
  const mainStages = ladder?.mainStages ?? [];
  return changeOnStage(
    change,
    environments?.filter(({ id }) => mainStages.some((stage) => stage.id === id)),
    stageScope,
  );
}

/** HQ's waiting position names a release only where Mate can deliver production. */
export function changeWaitsForRelease(
  release: ReleaseStanding | undefined,
  production: ApplicationLadder["production"],
): boolean {
  return release === "waiting" && production !== "none" && production !== "outside";
}

/** Resolve only the actor HQ names for this move. */
export function changeNextActor(
  next: HqChangeNext | null | undefined,
  reader: Pick<StandingReader, "mateName" | "userId" | "person">,
) {
  const who = next?.who;
  if (who == null) return undefined;
  if (who === "mate") return { name: reader.mateName, plural: false };
  if (who === "mergers") return { name: "a merger", plural: false };
  if (who.length === 0) return undefined;
  const names = who.map((id) =>
    id === reader.userId ? "you" : (reader.person(id) ?? "a teammate"),
  );
  return { name: PEOPLE.format(names), plural: names.length > 1 || names[0] === "you" };
}

/** The change reference HQ resolved from the build holding the Preview stage. */
export function previewStageHolder(next: HqChangeNext | null | undefined, repo: string) {
  const on = next?.move === "wait-stage" ? next.on : undefined;
  if (on === undefined) return undefined;
  return on.repo === repo ? `#${on.number}` : `${on.repo} #${on.number}`;
}

function previewBuildState(
  change: ChangeFacts,
  row: StandingRow | undefined,
  reader: StandingReader,
):
  | { readonly origin: "accept" | "rebuild"; readonly state: Exclude<BuildState, { kind: "live" }> }
  | undefined {
  const phrase = row?.phraseKey;
  const draft = change.standing?.draft;
  const build = change.previewBuild;
  const rebuild =
    phrase === "rebuilding" ||
    phrase === "rebuild-failed" ||
    (phrase == null && build?.origin === "rebuild");
  const origin = rebuild ? "rebuild" : "accept";
  const workBuild = build?.origin === "work" && change.acceptedVersion === undefined;
  const accepting = draft?.kind === "accepting";
  if (
    phrase === "failed" ||
    phrase === "rebuild-failed" ||
    ((phrase === "rule-stopped" || workBuild) && build?.state === "failed")
  ) {
    const part = build?.parts?.find(({ outcome }) => outcome === "failed");
    const step = part ?? buildProgress(build?.steps).find(({ state }) => state === "failed");
    const reason = part?.reason ?? build?.reason;
    return {
      origin,
      state: {
        kind: "failed",
        ...(step === undefined ? {} : { step }),
        ...(reason === undefined ? {} : { reason }),
        ...(row?.notice === "taken" ? { told: reader.mateName } : {}),
      },
    };
  }
  if (phrase === "ready-stopped" || ((accepting || workBuild) && build?.state === "stopped")) {
    const actor = changePastActor(build?.stoppedBy, reader);
    const stoppedBy = actor === "you" ? "You" : actor;
    return {
      origin,
      state: { kind: "stopped", ...(stoppedBy === undefined ? {} : { stoppedBy }) },
    };
  }

  // HQ can report work builds, and Rebuild before its standing arrives.
  const reporting =
    (build?.state === "building" || build?.state === "queued") &&
    (build.origin === "work" || (rebuild && phrase == null));
  if (!accepting && phrase !== "rebuilding" && !reporting) return undefined;

  const mate = reader.mateName;
  if (accepting && draft.reason === "unavailable") {
    return {
      origin,
      state: { kind: "waiting", reason: { kind: "retry", mate, at: reader.clock(draft.retryAt) } },
    };
  }
  if (phrase === "accepting-waiting-offline" || build?.wait === "offline") {
    return { origin, state: { kind: "waiting", reason: { kind: "offline", mate } } };
  }
  if (
    phrase === "accepting-waiting-stage" ||
    build?.wait === "stage" ||
    build?.reason === "stage_unavailable" ||
    build?.retryAt !== undefined
  ) {
    const holder = previewStageHolder(change.next, change.repo);
    return { origin, state: waitingForPreviewStage(build, mate, holder, reader.clock) };
  }
  if (build?.state === "queued" || (rebuild && build?.state !== "building")) {
    return { origin, state: { kind: "waiting", reason: { kind: "queued" } } };
  }
  return { origin, state: previewBuildInProgress(build?.steps) };
}

const STUCK_WORDS: Partial<Record<StandingPhraseKey, string>> = {
  conflict: "conflicts with main",
  "base-dropped": "its base was dropped",
  "base-first": "its base must merge first",
  "blocked-base-not-accepted": "built on a draft",
  "blocked-base-dropped": "its base was dropped",
  "blocked-holds-other-work": "contains other work",
  "rule-stopped": "automatic accept stopped",
  "ready-could-not-build": "could not go on the Preview",
  "sending-diverged": "differs from GitHub",
  "not-merged": "was not merged",
  "not-merged-conflict": "was not merged",
  "not-merged-refused": "was not merged",
  "not-merged-check-failed": "was not merged",
  "not-merged-no-right": "was not merged",
  "not-merged-turned-off": "was not merged",
  "not-merged-not-now": "was not merged",
};

const OPEN_WORDS: Partial<Record<StandingPhraseKey, string>> = {
  working: "in progress",
  "ready-after-failure": "changed since it did not pass",
  "ready-first-version": "ready",
  "ready-built-while-working": "ready",
  "preview-not-yet": "has not been on the Preview yet",
  "newer-work": "has newer work",
  "sending-pending": "on its way to GitHub",
  "sending-behind": "GitHub has an earlier version",
  "github-wait-checks": "waits for GitHub's checks",
  "github-wait-review": "needs a review on GitHub",
  "merge-waits-review": "waiting for a GitHub review",
  "merge-waits-base": "waits for its base to merge",
  "merging-claimed": "merging",
  "merging-unknown": "waits for GitHub's answer",
  unknown: "status unknown",
};

/** The Work surfaces name an active check without exposing its pipeline steps. */
export function changeCheckingWords(status: ChangeStatus | undefined) {
  const build = status?.build;
  return build?.kind === "building" || build?.kind === "waiting" ? CHECKING_WORD : undefined;
}

/** What this reader can see and do at the change's current place. */
export function changeStatus(
  change: ChangeFacts,
  reader: StandingReader = unnamedStandingReader,
  placement: ChangePlacement = {},
): ChangeStatus {
  const title = displayChangeTitle(change);
  const phase = workState({ kind: "change", change, task: null }, change.release);
  if (phase === "merged" || phase === "live") {
    const merged = changeMergedWords(change, reader);
    const by = merged === undefined ? {} : { merged };
    const after = merged === undefined ? "" : `, ${merged}`;
    if (change.release === "live") {
      const release = change.liveIn;
      return {
        phase,
        place: "production",
        kind: "live",
        short: release === undefined ? "live" : `live ${release}`,
        ...by,
        sentence: `"${title}" is live in Production${release === undefined ? "" : ` in ${release}`}${after}`,
      };
    }
    const releaseWait = changeWaitsForRelease(change.release, placement.ladder?.production)
      ? "waits for a release"
      : undefined;
    const build = changeStageDeployment({ mergedSha: change.mergedSha ?? null }, placement);
    if (build === undefined) {
      // Merged and nowhere further: how it was merged is its state.
      return releaseWait === undefined && merged !== undefined
        ? { phase, kind: "arrived", short: merged, sentence: `"${title}" ${merged}` }
        : {
            phase,
            kind: "arrived",
            short: releaseWait ?? "merged",
            ...by,
            sentence: `Merged "${title}"${after}`,
          };
    }
    const input = { place: "stage", title, state: build } as const;
    const words = buildWords(input);
    return {
      phase,
      place: "stage",
      kind: build.kind === "live" ? "arrived" : build.kind,
      build,
      short:
        build.kind === "live" && releaseWait !== undefined ? releaseWait : shortBuildWords(input),
      ...by,
      sentence: `${words.line}${after}`,
      ...(build.kind === "failed" ? { failureLabel: BUILD_SUMMARY_WORDS.stage.failed } : {}),
      ...(words.verb === undefined ? {} : { press: words.verb }),
    };
  }
  const row = standingRow(change);
  const preview = previewBuildState(change, row, reader);
  if (preview !== undefined && change.state !== "closed") {
    const { origin, state: build } = preview;
    const revision = change.revision;
    const stop =
      (build.kind === "building" || build.kind === "waiting") &&
      row?.presses.includes("stop") &&
      change.previewBuild?.origin !== "work"
        ? stopPreviewBuildPin(
            change.previewBuild,
            revision?.head == null
              ? undefined
              : { expectedHead: revision.head, expectedText: revision.text },
          )
        : undefined;
    const input = {
      place: "preview",
      title: previewBuildTitle(change),
      origin,
      state: build,
    } as const;
    const words = buildWords(input);
    const place = build.kind === "stopped" ? "draft" : "preview";
    const short = shortBuildWords(input);
    return {
      phase,
      place,
      kind: build.kind,
      build,
      short,
      sentence: build.kind === "stopped" ? `"${title}" · ${words.line}` : words.line,
      ...(build.kind === "failed" ? { failureLabel: "Did not pass" } : {}),
      press:
        stop !== undefined
          ? "Stop"
          : build.kind === "failed" || row?.tone === "asks"
            ? "Review"
            : "View",
      ...(stop === undefined ? {} : { stop }),
    };
  }
  const phrase = row?.phraseKey;
  const version = change.acceptedVersion?.number;
  const draft = row?.draft || (row === undefined && version === undefined);
  const onPreview = version !== undefined && versionOnPreview(change, version, placement.previews);
  const place = draft
    ? placement.previews?.some(
        (part) =>
          part.kind === "work" && part.repo === change.repo && part.number === change.number,
      )
      ? "preview"
      : "draft"
    : onPreview
      ? "preview"
      : undefined;
  const previewNote =
    phrase === "mergeable" && placement.previews !== undefined
      ? onPreview
        ? ON_PREVIEW
        : OFF_PREVIEW
      : undefined;
  const stuck = phrase == null ? undefined : STUCK_WORDS[phrase];
  const asks = row?.tone === "asks";
  const kind =
    change.state === "closed" ? "stopped" : stuck !== undefined ? "stuck" : asks ? "asks" : "open";
  const merger =
    !asks && phrase === "mergeable" && change.next?.move === "merge"
      ? changeNextActor(change.next, reader)?.name
      : undefined;
  const checks =
    phrase === "merge-waits-checks"
      ? change.pullRequest?.checks === "pending"
        ? "checks running"
        : "waiting for GitHub checks"
      : undefined;
  const short =
    kind === "stopped"
      ? "dropped"
      : (stuck ??
        checks ??
        (change.standing?.change?.kind === "newer-work"
          ? OPEN_WORDS["newer-work"]
          : phrase == null
            ? undefined
            : OPEN_WORDS[phrase]) ??
        (draft
          ? "ready"
          : previewNote === OFF_PREVIEW
            ? `ready to merge · ${previewNote}`
            : merger === undefined
              ? "ready to merge"
              : `waits for ${merger} to merge`));
  return {
    phase,
    ...(place === undefined ? {} : { place }),
    kind,
    short,
    ...(phrase === "mergeable" && change.acceptedVersion !== undefined
      ? { accepted: changeAcceptedWords(change.acceptedVersion, reader) }
      : {}),
    sentence: [`"${title}"`, WORK_STATE_WORDS[phase], short].join(" · "),
    ...(previewNote === undefined ? {} : { previewNote }),
    ...(asks ? { press: "Review" as const } : {}),
  };
}

/** A Try builds the accepted title even when its Mate has described newer work. */
export function previewBuildTitle(change: ChangeFacts): string {
  const version = change.acceptedVersion;
  return change.previewBuild?.origin === "rebuild" && version !== undefined
    ? version.title
    : displayChangeTitle(change);
}
