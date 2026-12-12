import { acceptedTime } from "./acceptedTime.ts";
import type { HqChange, StopBuildPin } from "@t3tools/shared/hqChanges";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";

import { buildProgress, previewBuildInProgress } from "./buildProgress.ts";
import { buildWords, type BuildState, type PreviewBuildOrigin } from "./buildWords.ts";
import { stopPreviewBuildPin } from "./changeAct.ts";
import type { HqDeliveryEnvironment } from "./hq/environments.ts";
import {
  changeWorkStep,
  MERGEABLE_CELLS,
  type WorkChangeEvidence,
  type WorkStep,
} from "./work/workStep.ts";
import { CHECKING_WORD } from "./phaseWords.ts";
import { changeWorkTitle } from "./work/workTitle.ts";
import { stepInks } from "./work/workCard.ts";
import { changeOnStage, type StageLandings } from "./stageMarks.ts";
import { standingFacts, type StandingFacts } from "./standingTable.ts";

import { changePastActor, unnamedStandingReader, type StandingReader } from "./standingReader.ts";
export { changePastActor, unnamedStandingReader, type StandingReader } from "./standingReader.ts";

/** The accepted version's receipt, in the reader's words and clock (`acceptedTime`). */
export function changeAcceptedWords(
  change: Pick<ChangeFacts, "previewBuild"> & {
    readonly acceptedVersion: NonNullable<ChangeFacts["acceptedVersion"]>;
  },
  reader: StandingReader,
): string {
  const version = change.acceptedVersion;
  const by = changePastActor(version.acceptedBy, reader);
  const accepted =
    version.byRule === true
      ? "Accepted automatically"
      : by === undefined
        ? "Accepted"
        : `Accepted by ${by}`;
  return `${accepted} ${reader.clock(acceptedTime(change))}`;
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

type ChangeIdentity = Pick<HqChange, "number">;
type ChangeFacts = ChangeIdentity &
  Pick<HqChange, "title"> & {
    readonly liveTag?: string | undefined;
    /** Each repository the change touches, with its pull request and landing there. */
    readonly repos?: WorkChangeEvidence["repos"];
    readonly acceptedVersion?: WorkChangeEvidence["acceptedVersion"];
    readonly asked?: HqChange["asked"] | undefined;
    readonly authorUserId?: HqChange["authorUserId"] | undefined;
  } & {
    readonly [
      Field in
        | "asks"
        | "may"
        | "merge"
        | "next"
        | "open"
        | "previewBuild"
        | "revision"
        | "standing"
        | "state"
    ]?: HqNavigationChange[Field] | undefined;
  } & {
    /** HQ's Work verdict, carried by the change's detail record only. */
    readonly work?: HqChange["work"] | undefined;
  };

export interface ChangePlacement {
  readonly ladder?:
    | {
        readonly mainStages: ReadonlyArray<{ readonly id: string }>;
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
  readonly word: string;
  readonly summary?: string;
  /** The version's acceptance receipt while the change is ready to merge. */
  readonly accepted?: string;
  readonly sentence: string;
  readonly press?: "Review" | "View" | "Stop" | "See progress" | "See why";
  readonly stop?: StopBuildPin;
}

const ON_PREVIEW = "on the Preview";
const OFF_PREVIEW = "not on the Preview now";

/** HQ's `open` is the change's preview: its latest Accepted version runs there. */
const previewOpen = (change: Pick<ChangeFacts, "open">): boolean => change.open?.slot === "preview";

/**
 * Name the version the change's preview runs in place of an earlier Accepted version the sheet
 * shows: a preview runs only the latest.
 */
export function previewReplacementNote(
  change: Pick<ChangeFacts, "open" | "acceptedVersion"> & {
    readonly versions?: ReadonlyArray<{ readonly number: number }> | undefined;
  },
  version: number | undefined,
): string | undefined {
  const latest = Math.max(
    change.acceptedVersion?.number ?? 0,
    ...(change.versions ?? []).map(({ number }) => number),
  );
  if (version === undefined || latest === 0 || latest === version) return undefined;
  return previewOpen(change)
    ? `This version is no longer ${ON_PREVIEW}. Version ${latest} is there now.`
    : undefined;
}

/** A deploy counts as Stage for a merge only at an environment the ladder says follows main. */
export function changeStageDeployment(
  change: StageLandings,
  { ladder, environments, stageScope }: ChangePlacement,
) {
  const mainStages = ladder?.mainStages ?? [];
  return changeOnStage(
    change,
    environments?.filter(({ id }) => mainStages.some((stage) => stage.id === id)),
    stageScope,
  );
}

/** Use Work's Stage verdict and attach the matching deploy receipt for its progress or reason. */
export function stageWorkStatus(
  change: ChangeFacts,
  placement: ChangePlacement,
): ChangeStatus | undefined {
  const step = changeWorkStep(change, unnamedStandingReader);
  const failed = step.cell === "M2";
  const busy = step.cell === "M1";
  if (!failed && !busy && change.work?.stands?.stage !== true) return undefined;
  const observed = changeStageDeployment({ repos: change.repos ?? [] }, placement);
  const build =
    failed && observed?.kind === "failed"
      ? observed
      : busy && (observed?.kind === "building" || observed?.kind === "waiting")
        ? observed
        : !failed && !busy && observed?.kind === "live"
          ? observed
          : undefined;
  const kind = failed
    ? "failed"
    : busy
      ? build?.kind === "waiting"
        ? "waiting"
        : "building"
      : "arrived";
  const sentence =
    build === undefined
      ? (step.explain ?? step.word)
      : buildWords({ place: "stage", title: change.title, state: build }).line;
  return {
    place: "stage",
    kind,
    word: build?.kind === "failed" && build.reason ? `${step.word} · ${build.reason}` : step.word,
    sentence,
    ...(build === undefined ? {} : { build }),
    ...(failed
      ? { failureLabel: step.word, press: "See why" }
      : busy
        ? { press: "See progress" }
        : {}),
  };
}

function previewBuildState(
  change: ChangeFacts,
  step: WorkStep,
  facts: StandingFacts | undefined,
  reader: StandingReader,
):
  | { readonly origin: PreviewBuildOrigin; readonly state: Exclude<BuildState, { kind: "live" }> }
  | undefined {
  const { cell } = step;
  const draft = change.standing?.draft;
  const side = change.standing?.change;
  const build = change.previewBuild;
  // The check of the accepted version on today's main: C1 checks either version, HQ's standing
  // says which.
  const rebuilding = draft == null && side?.kind === "rebuilding";
  const rebuildFailed = cell === "C10" || cell === "C10-unavailable";
  const unstated = draft == null && side == null;
  const rebuild = rebuilding || rebuildFailed || (unstated && build?.origin === "rebuild");
  // HQ's stage check of a described revision runs as a build of its own origin, and stands its
  // Draft at checking while it is open, as an Accept's stands it at accepting.
  const describe = !rebuild && (draft?.kind === "checking" || build?.origin === "describe");
  const origin: PreviewBuildOrigin = rebuild ? "rebuild" : describe ? "describe" : "accept";
  const accepting = draft?.kind === "accepting" || draft?.kind === "checking";
  if (
    cell === "D6" ||
    draft?.kind === "failed" ||
    rebuildFailed ||
    (cell === "D7" && build?.state === "failed")
  ) {
    const part = build?.parts?.find(({ outcome }) => outcome === "failed");
    const failed = part ?? buildProgress(build?.steps).find(({ state }) => state === "failed");
    const reason = part?.reason ?? build?.reason;
    return {
      origin,
      state: {
        kind: "failed",
        ...(failed === undefined ? {} : { step: failed }),
        ...(reason === undefined ? {} : { reason }),
        ...(facts?.notice === "taken" ? { told: reader.mateName } : {}),
      },
    };
  }
  if (
    (draft?.kind === "ready" && draft.note === "stopped") ||
    (accepting && build?.state === "stopped")
  ) {
    const actor = changePastActor(build?.stoppedBy, reader);
    const stoppedBy = actor === "you" ? "You" : actor;
    return {
      origin,
      state: { kind: "stopped", ...(stoppedBy === undefined ? {} : { stoppedBy }) },
    };
  }

  // HQ can report Rebuild before its standing arrives.
  const reporting =
    (build?.state === "building" || build?.state === "queued") && rebuild && unstated;
  if (!accepting && !rebuilding && !reporting) return undefined;

  const mate = reader.mateName;
  if (accepting && draft.reason === "unavailable") {
    return {
      origin,
      state: { kind: "waiting", reason: { kind: "retry", mate, at: reader.clock(draft.retryAt) } },
    };
  }
  const waits = accepting && draft.reason === "waiting" ? draft.wait : undefined;
  if (waits === "offline" || build?.wait === "offline") {
    return { origin, state: { kind: "waiting", reason: { kind: "offline", mate } } };
  }
  // Zerops or a part's preview did not answer: the Mate tries again at `retryAt`.
  if (build?.wait === "unavailable" || build?.retryAt !== undefined) {
    const at = build.retryAt === undefined ? undefined : reader.clock(build.retryAt);
    return {
      origin,
      state: {
        kind: "waiting",
        reason: { kind: "retry", mate, ...(at === undefined ? {} : { at }) },
      },
    };
  }
  if (build?.state === "queued" || (rebuild && build?.state !== "building")) {
    return { origin, state: { kind: "waiting", reason: { kind: "queued" } } };
  }
  return { origin, state: previewBuildInProgress(build?.steps) };
}

/** The status word said on its own, as a title or a same-line status detail. */
export function changeStatusWord(status: Pick<ChangeStatus, "word">): string {
  return status.word.charAt(0).toUpperCase() + status.word.slice(1);
}

export function changeCheckingWords(status: ChangeStatus | undefined) {
  const build = status?.build;
  return build?.kind === "building" || build?.kind === "waiting" ? CHECKING_WORD : undefined;
}

/** Work's standing with whether HQ's `open` is the change's preview, and its pinned Stop, when present. */
export function changeWorkStatus(
  change: ChangeFacts,
  reader: StandingReader = unnamedStandingReader,
  placement: ChangePlacement = {},
): ChangeStatus & { readonly step: WorkStep } & ReturnType<typeof stepInks> {
  const status = workStatus(change, reader, placement);
  return { ...status, ...stepInks(status.step) };
}

function workStatus(
  change: ChangeFacts,
  reader: StandingReader,
  placement: ChangePlacement,
): ChangeStatus & { readonly step: WorkStep } {
  const title = changeWorkTitle(change);
  const facts = standingFacts(change);
  const step = changeWorkStep(change, reader);
  const { word, waits: asks } = step;
  if (step.state === "merged" || step.state === "live") {
    const stage = step.state === "merged" ? stageWorkStatus(change, placement) : undefined;
    const merged = changeMergedWords(change, reader);
    const sentence = [`"${title}"`, stage?.word ?? word, merged].filter(Boolean).join(" · ");
    return {
      step,
      ...(stage ??
        (step.state === "live"
          ? { place: "production" as const, kind: "live" as const }
          : { kind: "arrived" as const })),
      word: stage?.word ?? word,
      sentence,
    };
  }
  const preview = previewBuildState(change, step, facts, reader);
  if (preview !== undefined && change.state !== "closed") {
    const { origin, state: build } = preview;
    const revision = change.revision;
    const stop =
      (build.kind === "building" || build.kind === "waiting") && facts?.presses.includes("stop")
        ? stopPreviewBuildPin(
            change.previewBuild,
            revision === undefined || Object.keys(revision.heads).length === 0
              ? undefined
              : { expectedHeads: revision.heads, expectedText: revision.text },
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
    return {
      step,
      place,
      kind: build.kind,
      build,
      word,
      sentence: build.kind === "stopped" ? `"${title}" · ${words.line}` : words.line,
      ...(build.kind === "failed" ? { failureLabel: "Did not pass" } : {}),
      press: stop !== undefined ? "Stop" : build.kind === "failed" || asks ? "Review" : "View",
      ...(stop === undefined ? {} : { stop }),
    };
  }
  const mergeable = MERGEABLE_CELLS.has(step.cell);
  const version = change.acceptedVersion?.number;
  const draft = facts?.draft || (facts === undefined && version === undefined);
  const onPreview = version !== undefined && previewOpen(change);
  const place = draft ? "draft" : onPreview ? "preview" : undefined;
  // Where HQ names what the change offers to open: whether that is its preview. Nothing to open
  // says nothing: a passed check's preview is offered once its Mate reports it runs.
  const previewNote =
    mergeable && change.open != null ? (onPreview ? ON_PREVIEW : OFF_PREVIEW) : undefined;
  const kind =
    step.state === "ended" ? "stopped" : step.tone === "failed" ? "stuck" : asks ? "asks" : "open";
  return {
    step,
    ...(place === undefined ? {} : { place }),
    kind,
    word,
    ...(step.summary === undefined ? {} : { summary: step.summary }),
    ...(mergeable && change.acceptedVersion !== undefined
      ? {
          accepted: changeAcceptedWords(
            { acceptedVersion: change.acceptedVersion, previewBuild: change.previewBuild },
            reader,
          ),
        }
      : {}),
    sentence: word === "" ? `"${title}"` : `"${title}" · ${word}`,
    ...(previewNote === undefined ? {} : { previewNote }),
    ...(asks ? { press: "Review" as const } : {}),
  };
}

/** A Try builds the accepted title even when its Mate has described newer work. */
export function previewBuildTitle(change: ChangeFacts): string {
  const version = change.acceptedVersion;
  return change.previewBuild?.origin === "rebuild" && version !== undefined
    ? version.title
    : changeWorkTitle(change);
}
