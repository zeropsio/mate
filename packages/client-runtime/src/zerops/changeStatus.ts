import type { HqChange, HqChangeNext, HqPreview, StopBuildPin } from "@t3tools/shared/hqChanges";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";

import type { ApplicationLadder } from "./applicationLadder.ts";
import { buildProgress, previewBuildInProgress, waitingForPreviewStage } from "./buildProgress.ts";
import { buildWords, type BuildState } from "./buildWords.ts";
import { stopPreviewBuildPin } from "./changeAct.ts";
import type { HqDeliveryEnvironment } from "./hq/environments.ts";
import { changeWorkStep, MERGEABLE_CELLS, type WorkStep } from "./work/workStep.ts";
import { CHECKING_WORD } from "./phaseWords.ts";
import { changeWorkTitle } from "./work/workTitle.ts";
import { changeOnStage } from "./stageMarks.ts";
import { standingFacts, type StandingFacts } from "./standingTable.ts";

import { changePastActor, unnamedStandingReader, type StandingReader } from "./standingReader.ts";
export { changePastActor, unnamedStandingReader, type StandingReader } from "./standingReader.ts";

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
    readonly liveTag?: string | undefined;
    readonly mergedSha?: HqChange["mergedSha"] | undefined;
    readonly asked?: HqChange["asked"] | undefined;
    readonly authorUserId?: HqChange["authorUserId"] | undefined;
  } & {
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
    /** HQ's Work verdict, carried by the change's detail record only. */
    readonly work?: HqChange["work"] | undefined;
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

/** Use Work's Stage verdict and attach the matching deploy receipt for its progress or reason. */
export function stageWorkStatus(
  change: ChangeFacts,
  placement: ChangePlacement,
): ChangeStatus | undefined {
  const step = changeWorkStep(change, {}, unnamedStandingReader);
  const failed = step.cell === "M2" || step.cell === "M2+M14";
  const busy = step.cell === "M1";
  if (!failed && !busy && change.work?.stands?.stage !== true) return undefined;
  const observed = changeStageDeployment(
    { ...change, mergedSha: change.mergedSha ?? null },
    placement,
  );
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

/** Resolve only the actor HQ names for this move. */
/** The roles HQ may name next in place of people, as a line names them. */
/** The roles HQ names in place of people, as a line names them. */
export const ROLE_ACTORS = {
  mergers: "a merger",
  "structure-writers": "an Owner or Admin",
} as const;

export function changeNextActor(
  next: HqChangeNext | null | undefined,
  reader: Pick<StandingReader, "mateName" | "userId" | "person">,
) {
  const who = next?.who;
  if (who == null) return undefined;
  if (who === "mate") return { name: reader.mateName, plural: false };
  if (who === "mergers" || who === "structure-writers")
    return { name: ROLE_ACTORS[who], plural: false };
  if (who.length === 0) return undefined;
  const names = who.map((id) =>
    id === reader.userId ? "you" : (reader.person(id) ?? "a teammate"),
  );
  return { name: PEOPLE.format(names), plural: names.length > 1 || names[0] === "you" };
}

/**
 * Who holds a change's move now, as a row's lead draws them: a person (the reader, `name` "you"),
 * its Mate, or nobody — work that merged, went live or ended, or a move a role holds (`words`).
 */
export type ChangeHolder =
  | { readonly kind: "person"; readonly userId: string; readonly name: string }
  | { readonly kind: "mate" }
  | { readonly kind: "nobody"; readonly words?: string };

/**
 * Who holds a change's move now: the reader where it asks them; else the first person HQ names
 * next, the reader where it names them among others; else its Mate while HQ names it or its Draft
 * is still in the making; else nobody — merged, live and ended work, or a move any merger or an
 * Owner or Admin may make (named in `words`).
 */
export function changeHolder(
  work: { readonly next: HqChangeNext | null | undefined; readonly state: WorkStep["state"] },
  reader: Pick<StandingReader, "userId" | "person">,
  asks: boolean,
): ChangeHolder {
  const { state, next } = work;
  if (state === "merged" || state === "live" || state === "ended") return { kind: "nobody" };
  const { userId } = reader;
  if (asks && userId !== undefined) return { kind: "person", userId, name: "you" };
  const who = next?.who;
  if (Array.isArray(who)) {
    const id = userId !== undefined && who.includes(userId) ? userId : who[0];
    if (id !== undefined)
      return {
        kind: "person",
        userId: id,
        name: id === userId ? "you" : (reader.person(id) ?? "a teammate"),
      };
  }
  if (who === "mergers" || who === "structure-writers")
    return { kind: "nobody", words: `Waits for ${ROLE_ACTORS[who]}` };
  if (who === "mate" || state === "making") return { kind: "mate" };
  return { kind: "nobody" };
}

/** The change reference HQ resolved from the build holding the Preview stage. */
export function previewStageHolder(next: HqChangeNext | null | undefined, repo: string) {
  const on = next?.move === "wait-stage" ? next.on : undefined;
  if (on === undefined) return undefined;
  return on.repo === repo ? `#${on.number}` : `${on.repo} #${on.number}`;
}

function previewBuildState(
  change: ChangeFacts,
  step: WorkStep,
  facts: StandingFacts | undefined,
  reader: StandingReader,
):
  | { readonly origin: "accept" | "rebuild"; readonly state: Exclude<BuildState, { kind: "live" }> }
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
  const origin = rebuild ? "rebuild" : "accept";
  const workBuild = build?.origin === "work" && change.acceptedVersion === undefined;
  const accepting = draft?.kind === "accepting";
  if (
    cell === "D6" ||
    draft?.kind === "failed" ||
    rebuildFailed ||
    ((cell === "D7" || workBuild) && build?.state === "failed")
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
    ((accepting || workBuild) && build?.state === "stopped")
  ) {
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
    (build.origin === "work" || (rebuild && unstated));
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
  if (
    waits === "stage" ||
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

/** The status word said on its own, as a title or a same-line status detail. */
export function changeStatusWord(status: Pick<ChangeStatus, "word">): string {
  return status.word.charAt(0).toUpperCase() + status.word.slice(1);
}

export function changeCheckingWords(status: ChangeStatus | undefined) {
  const build = status?.build;
  return build?.kind === "building" || build?.kind === "waiting" ? CHECKING_WORD : undefined;
}

/** Work's standing with the change's observed Preview and pinned Stop, when present. */
export function changeWorkStatus(
  change: ChangeFacts,
  reader: StandingReader = unnamedStandingReader,
  placement: ChangePlacement = {},
): ChangeStatus & { readonly step: WorkStep } {
  const title = changeWorkTitle(change);
  const facts = standingFacts(change);
  const step = changeWorkStep(change, {}, reader);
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
      (build.kind === "building" || build.kind === "waiting") &&
      facts?.presses.includes("stop") &&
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
    mergeable && placement.previews !== undefined
      ? onPreview
        ? ON_PREVIEW
        : OFF_PREVIEW
      : undefined;
  const kind =
    step.state === "ended" ? "stopped" : step.tone === "failed" ? "stuck" : asks ? "asks" : "open";
  return {
    step,
    ...(place === undefined ? {} : { place }),
    kind,
    word,
    ...(step.summary === undefined ? {} : { summary: step.summary }),
    ...(mergeable && change.acceptedVersion !== undefined
      ? { accepted: changeAcceptedWords(change.acceptedVersion, reader) }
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
