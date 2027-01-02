import { changeCheck } from "./work/checkWords.ts";
import { changeListTone, listChangeWords, type ChangeWords } from "./changeWords.ts";
import { acceptedTime } from "./acceptedTime.ts";
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";

import { buildWords, type BuildState } from "./buildWords.ts";
import { deployFollowText } from "./hq/deployAnswer.ts";
import type { HqDeliveryEnvironment } from "./hq/environments.ts";
import {
  namedWorkRow,
  repairAsk,
  workStep,
  type WorkChangeEvidence,
  type WorkStep,
} from "./work/workStep.ts";
import { changeWorkTitle } from "./work/workTitle.ts";
import { stepInks } from "./work/workCard.ts";
import { changeOnStage, type StageEnvironment, type StageLandings } from "./stageMarks.ts";
import { changeRow } from "./standingTable.ts";

import { mergedByOf } from "./work/changeByline.ts";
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

/**
 * Who merged a change, as HQ recorded it: "you" for that person, none where it named no one, as for
 * a merge made on GitHub while Mate's own was under way (`mergedByOf`).
 */
export function changeMerger(
  change: { readonly merge?: HqChange["merge"] | undefined },
  reader: Pick<StandingReader, "userId" | "person">,
): string | undefined {
  return changePastActor(mergedByOf(change.merge), reader);
}

/**
 * How a merged change was merged, in the words its line says after its state: "merged by Ada K.",
 * "merged automatically", "merged on GitHub"; none where HQ recorded neither a rule nor a person.
 */
function changeMergedWords(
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
    /** Where HQ's open copy runs, by its runs' own slot (`openCopyAt`); unknown while unread. */
    readonly copyAt?: "draft" | "preview" | undefined;
    /** Each repository the change touches, with its pull request and landing there. */
    readonly repos?: WorkChangeEvidence["repos"];
    readonly acceptedVersion?: WorkChangeEvidence["acceptedVersion"];
    readonly mergeAsks?: HqChange["mergeAsks"] | undefined;
    readonly authorUserId?: HqChange["authorUserId"] | undefined;
  } & {
    readonly [
      Field in
        | "asks"
        | "said"
        | "mateWork"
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
          Partial<Pick<HqDeliveryEnvironment, "release" | "stage">> &
          Pick<StageEnvironment, "services">
      >
    | undefined;
  readonly stageScope?: Parameters<typeof changeOnStage>[2];
}

export interface ChangeStatus {
  readonly display?: ChangeWords["now"];
  readonly beside?: ChangeWords["beside"];
  /** The place reported for the change, or the destination of its displayed build. */
  readonly place?: "draft" | "preview" | "stage" | "production";
  readonly kind:
    | "asks"
    | "open"
    | "stuck"
    | "waiting"
    | "building"
    | "not-known"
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
  readonly press?: "Review" | "View" | "See progress" | "See why";
}

const ON_PREVIEW = "on the Preview";
const OFF_PREVIEW = "not on the Preview now";

/** HQ's `open` is the change's preview, by its runs' own slot: its latest Accepted version runs there. */
const previewOpen = (change: Pick<ChangeFacts, "copyAt">): boolean => change.copyAt === "preview";

/**
 * Name the version the change's preview runs in place of an earlier Accepted version the sheet
 * shows: a preview runs only the latest.
 */
export function previewReplacementNote(
  change: Pick<ChangeFacts, "copyAt" | "acceptedVersion" | "open"> & {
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
    : change.copyAt === "draft" && change.open?.address
      ? "This version is not on the Preview now."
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
  const step = workStep(namedWorkRow(change), unnamedStandingReader);
  const failed = step.cell === "M2";
  const busy = step.cell === "M1";
  const observed = changeStageDeployment({ repos: change.repos ?? [] }, placement);
  if (observed?.kind === "not-known")
    return {
      place: "stage",
      kind: observed.kind,
      word: "Stage status unknown",
      sentence: deployFollowText(observed.job)!,
    };
  if (!failed && !busy && change.work?.stands?.stage !== true) return undefined;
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
/** The status word said on its own, as a title or a same-line status detail. */
export function changeStatusWord(status: Pick<ChangeStatus, "word">): string {
  return status.word.charAt(0).toUpperCase() + status.word.slice(1);
}

/** Work's standing with whether HQ's `open` is the change's preview, and its pinned Stop, when present. */
export function statusOfWork(
  change: ChangeFacts,
  reader: StandingReader = unnamedStandingReader,
  placement: ChangePlacement = {},
  reading = listChangeWords(change, reader),
): ChangeStatus & { readonly step: WorkStep } & ReturnType<typeof stepInks> {
  const step = workStep(namedWorkRow(change), reader);
  if (reading && step.state !== "merged" && step.state !== "live") {
    const { now, beside, facts } = reading;
    const waits =
      change.asks === true &&
      (repairAsk(change.work?.ask) !== undefined ||
        !reading.may.some((item) => "not" in item && item.not === "mate-works"));
    const tone = changeListTone(now);
    const failed = tone === "failed";
    const ended = step.state === "ended";
    const check = changeCheck(change, {
      mate: reader.mateName,
      ...(reader.mate?.stopped && { host: { stopped: true, canStart: true } }),
    });
    const build = check?.progress;
    const mergeable =
      now.word === "mergeable" ||
      now.word === "mergeable-changing" ||
      now.word === "mergeable-others";
    const place = build
      ? "preview"
      : facts.side === "draft"
        ? "draft"
        : previewOpen(change)
          ? "preview"
          : undefined;
    return {
      ...(build && { build }),
      ...(mergeable &&
        change.open?.address != null &&
        change.copyAt !== undefined && {
          previewNote: previewOpen(change) ? ON_PREVIEW : OFF_PREVIEW,
        }),
      display: now,
      beside,
      word: now.label,
      summary: now.label,
      sentence: now.line,
      kind:
        ended || now.word === "ready-stopped"
          ? "stopped"
          : failed
            ? "failed"
            : waits
              ? "asks"
              : build?.kind === "waiting"
                ? "waiting"
                : now.moving
                  ? "building"
                  : "open",
      ...(place && { place }),
      ...(waits ? { press: "Review" as const } : build ? { press: "View" as const } : {}),
      step,
      ink:
        failed || waits || now.tone === "warning"
          ? "attention"
          : now.moving
            ? "busy"
            : now.tone === "success"
              ? "ok"
              : "off",
      rung: failed ? "failed" : waits ? "your-turn" : tone,
    };
  }
  const status = workStatus(change, reader, placement, step);
  if (reading)
    return {
      ...status,
      ...stepInks(step),
      display: reading.now,
      beside: reading.beside,
      sentence: reading.now.line,
    };
  return { ...status, ...stepInks(status.step) };
}

function workStatus(
  change: ChangeFacts,
  reader: StandingReader,
  placement: ChangePlacement,
  step: WorkStep,
): ChangeStatus & { readonly step: WorkStep } {
  const title = changeWorkTitle(change);
  const facts = changeRow(change);
  const { word, waits: asks } = step;
  if (step.state === "merged" || step.state === "live") {
    const status = step.state === "merged" ? stageWorkStatus(change, placement) : undefined;
    const stage = status?.kind === "not-known" ? undefined : status;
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
  const version = change.acceptedVersion?.number;
  const draft = facts?.draft || (facts === undefined && version === undefined);
  const onPreview = version !== undefined && previewOpen(change);
  const place = draft ? "draft" : onPreview ? "preview" : undefined;
  const kind =
    step.state === "ended" ? "stopped" : step.tone === "failed" ? "stuck" : asks ? "asks" : "open";
  return {
    step,
    ...(place === undefined ? {} : { place }),
    kind,
    word,
    ...(step.summary === undefined ? {} : { summary: step.summary }),
    sentence: word === "" ? `"${title}"` : `"${title}" · ${word}`,
  };
}

/** A Try builds the accepted title even when its Mate has described newer work. */
export function previewBuildTitle(change: ChangeFacts): string {
  const version = change.acceptedVersion;
  return change.previewBuild?.origin === "rebuild" && version !== undefined
    ? version.title
    : changeWorkTitle(change);
}
