import {
  baseRepairWords,
  repairRelated,
  blockingHolds,
  BUILD_PHASE_WORDS,
  buildStepWords,
  buildWords,
  changeNextActor,
  changeNextWords,
  changeMerger,
  changeNoticeWords,
  changeStageDeployment,
  changeUsesGithub,
  changeStatusWord,
  changeWorkStatus,
  changeReference,
  changeStandingWords,
  newerWorkTitle,
  previewNotYetWords,
  previewReplacementNote,
  previewPartPhases,
  reviewAddresses,
  stageDidNotTakeWords,
  standingTitle,
  PREVIEW_BUILD_MAY_FINISH,
  type AcceptedRunVersion,
  type AppAddress,
  type ApplicationLadder,
  type ChangePlacement,
} from "@t3tools/client-runtime/zerops";
import type { WorkCellId } from "@t3tools/client-runtime/zerops/phaseWords";
import type { AppWorkRow } from "@t3tools/client-runtime/data";
import type { ChangeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
import type { PreviewBuildPart } from "@t3tools/client-runtime/zerops/partLook";
import type { ProcessAct, ProcessStepView } from "@t3tools/client-runtime/zerops/work/processSteps";
import {
  ACCEPTANCE_MODE_WORDS,
  changeReconnect,
  notMergedReasonWords,
  WAIT_FOR_GITHUB_RECONNECT,
} from "@t3tools/client-runtime/zerops/standingTable";
import type { HqChange, HqPreview } from "@t3tools/shared/hqChanges";
import { agoWords } from "@t3tools/shared/timeWords";
import {
  changeReviewWriteOffers,
  workRevisionInProgress,
} from "@t3tools/client-runtime/zerops/work/changeReviewOffers";
import { githubConnectLocation, reconcileMirrorAsk } from "../gitMirror.logic";
import type { ProcessStep } from "../primitives";

/** GitHub's aggregate belongs to the published version served by the metadata read. */
export function reviewGithubCheck(change: HqChange, look: ChangeReviewLook) {
  if (look.draft) return undefined;
  const side = change.standing?.change;
  const required =
    (side?.kind === "github-wait" || side?.kind === "merge-waits") && side.reason === "checks";
  switch (change.pullRequest?.checks) {
    case "pending":
      return { required, words: "Running", tone: "busy" } as const;
    case "passing":
      return { required, words: "Passed", tone: "quiet" } as const;
    case "failing":
      return { required, words: "Failed", tone: "failed" } as const;
    case undefined:
      return required
        ? ({ required, words: "Waiting for GitHub", tone: "busy" } as const)
        : undefined;
  }
}

export function reviewGithubRecovery(
  change: Pick<HqChange, "repo" | "number" | "branch" | "standing">,
  mainPaused: boolean,
) {
  const side = change.standing?.change;
  if (side?.kind !== "sending") return undefined;
  switch (side.reason) {
    case "diverged":
      return {
        branch: change.branch,
        label: "bring in the GitHub work",
        prompt: `Bring the work pushed on GitHub into change #${change.number} in ${change.repo}. Keep the work from both sides in this change, then publish the updated branch for review. Leave merging to me.`,
      };
    case "behind":
    case "pending":
      return mainPaused
        ? {
            branch: "main",
            label: "bring the mains in step",
            prompt: reconcileMirrorAsk(change.repo),
          }
        : undefined;
    default:
      return undefined;
  }
}

/** The check and the launch address the same frozen tree in HQ's named repository. */
export function reviewRunTarget(change: HqChange, version: AcceptedRunVersion | undefined) {
  if (version?.builtTree == null) return undefined;
  return {
    repo: change.repo,
    change: change.number,
    version: version.number,
    builtRef: version.builtRef,
    builtTree: version.builtTree,
  };
}

export interface RelatedChange {
  readonly title: string;
  readonly authorUserId?: string | null | undefined;
}

export interface ChangeReviewDelivery {
  readonly ladder?: (ApplicationLadder & NonNullable<ChangePlacement["ladder"]>) | undefined;
  readonly environments?: ChangePlacement["environments"];
  readonly production: "outside" | "release" | "live" | { readonly liveTag: string } | undefined;
}

/** Show the Production position named by the Work verdict. */
export function reviewProduction(work: HqChange["work"]): ChangeReviewDelivery["production"] {
  const stands = work?.stands;
  if (work?.state === "live") return stands?.liveIn == null ? "live" : { liveTag: stands.liveIn };
  if (stands?.reason === "outside-production") return "outside";
  if (stands?.release === "carried" || stands?.release === "pending") return "release";
  return undefined;
}

const CLOCK = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const MERGER_NAMES = new Intl.ListFormat("en", { type: "disjunction" });
export function versionTime(at: string, now: number): string {
  const time = new Date(at);
  const today = new Date(now);
  if (time.toDateString() === today.toDateString()) return `today ${CLOCK.format(time)}`;
  today.setDate(today.getDate() - 1);
  return time.toDateString() === today.toDateString()
    ? `yesterday ${CLOCK.format(time)}`
    : DATE.format(time);
}

interface ReviewSheetWords {
  readonly title: string;
  readonly body: string;
  /** A quiet body that remains necessary even while the title already says the busy state. */
  readonly whySaid?: true;
  /** A fact that belongs on the same line as the GitHub link. */
  readonly statusDetail?: string;
  /** HQ's notes on the standing, one line each in HQ's order: facts, said beside any body. */
  readonly notes?: ReadonlyArray<string>;
  readonly previewProgress?: ReturnType<typeof reviewPreviewProgress>;
  readonly stage?: {
    readonly kind: "waiting" | "building" | "live" | "failed";
    readonly line: string;
  };
  readonly tone?: "asks" | "attention" | "failed" | "busy" | "done" | "quiet";
}

const MAIN_MOVED_NOTE = "Main has changed since this was built.";

export function failedParts(parts: ReadonlyArray<PreviewBuildPart>): string {
  return parts
    .flatMap(({ name, result }) => {
      if (result?.outcome !== "failed" && result?.outcome !== "unavailable") return [];
      const phase =
        result.phase === undefined ? "" : `${BUILD_PHASE_WORDS[result.phase].toLowerCase()} `;
      const state = result.outcome === "failed" ? "failed" : "did not answer";
      const reason = result.reason === undefined ? "" : `: ${result.reason.replace(/\.$/u, "")}`;
      return [`${name} · ${phase}${state}${reason}.`];
    })
    .join(" ");
}

function reviewPreviewProgress(
  parts: ReadonlyArray<PreviewBuildPart>,
  running: boolean,
  since: string | undefined,
) {
  const timelines = parts.flatMap(({ name, steps, result }) => {
    const remaining = previewPartPhases(steps);
    if (remaining.length === 0) return [];
    const timeline = remaining.map((phase): ProcessStep => {
      const step = { id: `${name}:${phase}`, label: `${name} · ${BUILD_PHASE_WORDS[phase]}` };
      const reported = steps.find((report) => report.phase === phase)?.state;
      if (reported === "started" && running) {
        return { ...step, state: "running", stateLabel: buildStepWords({ state: "building" }) };
      }
      if (reported === "passed") {
        return { ...step, state: "done", stateLabel: buildStepWords({ state: "live" }) };
      }
      if (reported === "failed") {
        return {
          ...step,
          state: "failed",
          stateLabel: buildStepWords({
            state: "failed",
            part: name,
            reason: result?.reason ?? null,
          }),
        };
      }
      return { ...step, state: "queued", stateLabel: buildStepWords({ state: "queued" }) };
    });
    return [{ name, steps: timeline }];
  });
  const counts = timelines.flatMap(({ name, steps }) => {
    const current = steps.findIndex(({ state }) => state === "running");
    if (current === -1) return [];
    const count = `Step ${current + 1} of ${steps.length}`;
    return [timelines.length > 1 ? `${name} · ${count}` : count];
  });
  return { steps: timelines.flatMap(({ steps }) => steps), count: counts.join(" · "), since };
}

/** Shape the sheet from HQ's standing and visible related changes. */
export function changeSheetVerdict(
  change: HqChange,
  look: ChangeReviewLook,
  {
    addresses = [],
    canViewBase,
    chatWorking,
    conflictCount,
    delivery,
    mateName,
    mirrorPaused,
    mayMerge,
    nameOf,
    now,
    parts,
    previews,
    relatedChange,
    viewerId,
    watching,
    workRow,
    writeRefused,
  }: {
    readonly addresses?: ReadonlyArray<AppAddress> | undefined;
    readonly canViewBase: boolean;
    /** The chat that holds the Draft works now; absent where nothing proves it. */
    readonly chatWorking?: true | undefined;
    readonly conflictCount: number;
    readonly delivery?: ChangeReviewDelivery | undefined;
    readonly mateName: string;
    readonly mirrorPaused?: boolean | undefined;
    readonly mayMerge?: boolean | undefined;
    readonly nameOf: (userId: string) => string | undefined;
    readonly now: number;
    readonly parts: ReadonlyArray<PreviewBuildPart>;
    readonly previews?: ReadonlyArray<HqPreview> | undefined;
    readonly relatedChange?: ((number: number) => RelatedChange | undefined) | undefined;
    readonly viewerId?: string | undefined;
    readonly watching?: boolean | undefined;
    readonly workRow?: AppWorkRow | undefined;
    readonly writeRefused?: boolean | undefined;
  },
) {
  const changeSide = change.standing?.change;
  const draftSide = change.standing?.draft;
  const mergeableNotes = changeSide?.kind === "mergeable" ? (changeSide.notes ?? []) : [];
  const { repo } = change;
  const reconnect = changeReconnect(change);
  const ladder = delivery?.ladder;
  const context = { ...ladder, repo, mergeRoute: change.mergeRoute };
  const standing = workRow === undefined ? change.standing : workRow.standing;
  const revising = workRevisionInProgress(standing ?? undefined, workRow);
  const { firstAccept, writes } = changeReviewWriteOffers(change, look, {
    ladder,
    mateName,
    nameOf,
  });
  const reader = {
    mateName,
    userId: viewerId,
    person: nameOf,
    clock: (iso: string) => CLOCK.format(new Date(iso)),
    relatedChange: (repo: string, number: number) =>
      repo === change.repo ? relatedChange?.(number) : undefined,
    workRows: workRow === undefined ? undefined : new Map([[workRow.key, workRow]]),
  };
  const placement = { previews, ladder, environments: delivery?.environments };
  const status = changeWorkStatus({ ...change, work: workRow ?? change.work }, reader, placement);
  const { step } = status;
  const { cell } = step;
  const work =
    cell === "C10-not-yet" && firstAccept !== undefined
      ? "draft"
      : (look.row?.workKind ?? (look.draft ? "draft" : "change"));
  const readerWords = changeStandingWords(change, look.row, reader, {
    mateName,
    working: chatWorking,
  });
  const { authorSubject, accept, acceptor, acceptedVersion, newerWork } = readerWords;
  // The body says the rest in the sheet's own sentences.
  const title = standingTitle(step, readerWords.draftLabel);
  const titleOf = (number: number) => relatedChange?.(number)?.title;
  const baseNumber = change.base?.number;
  const baseTitle = baseNumber === undefined ? undefined : titleOf(baseNumber);
  const base = baseNumber === undefined ? "its base" : changeReference(baseNumber, () => baseTitle);
  const basePresses = (look.row?.basePresses ?? [])
    .filter((press) => (watching ? press.kind === "view-base" : writes.length > 0 || writeRefused))
    .map((press) => {
      const related =
        press.kind === "view-base"
          ? changeReference(press.number, titleOf)
          : repairRelated(press, titleOf);
      return {
        press,
        label:
          press.kind === "view-base"
            ? `View ${related}`
            : baseRepairWords(press.kind, mateName, `"${look.title}"`, related).label,
      };
    });
  const notice = changeNoticeWords(look.row?.notice, mateName);
  const { draft: draftSite, previews: previewLinks } = reviewAddresses(addresses, change, look);
  const sheet = (words: Omit<ReviewSheetWords, "title">, offeredBases = basePresses) => ({
    ...words,
    title,
    cell,
    speaks: standingSpeaks(cell, status.build?.kind === "waiting"),
    ...(notice === undefined
      ? {}
      : {
          body: [words.body, `${notice}.`].filter(Boolean).join(" "),
          whySaid: true as const,
        }),
    notes: words.notes ?? [],
    kindLabel: work === "draft" ? ("Draft" as const) : ("Change" as const),
    basePresses: offeredBases,
    writes,
    reconnect: reconnect === "reconnect" ? githubConnectLocation(change.appId, repo) : undefined,
    firstAccept,
    draftSite,
    previewLinks,
    chatWorking: firstAccept === undefined ? undefined : readerWords.chatWorking,
  });
  const acceptedAt = change.acceptedVersion?.acceptedAt;
  const acceptedTime = acceptedAt === undefined ? undefined : CLOCK.format(new Date(acceptedAt));
  const build = change.previewBuild;
  const note = look.row?.noteKey;
  const rule = note === "accepted-by-rule" ? ACCEPTANCE_MODE_WORDS["accepted-by-rule"] : undefined;
  const previewing = (body: string, running: boolean) =>
    sheet({
      body,
      tone: "busy",
      whySaid: true,
      previewProgress: reviewPreviewProgress(parts, running, build?.at),
    });
  const failure = failedParts(parts);
  const failureLine = failure !== "" ? `${failure} ` : "";
  const namedMergers = () =>
    MERGER_NAMES.format((change.mergeCandidates ?? []).flatMap((id) => nameOf(id) ?? []));
  const next = changeNextWords(change, reader);
  const describes =
    change.next?.move === "describe" ? changeNextActor(change.next, reader) : undefined;
  const undescribed =
    describes === undefined
      ? "This work has no description yet."
      : `${describes.name} ${describes.plural ? "have" : "has"} not described this work yet.`;
  const builtOnDropped = `Built on ${base}, which was dropped. This ${work} still contains the base's work.`;
  const rebuildProgress = () => {
    const state = status.build;
    if (
      (changeSide?.kind === "rebuilding" || build?.origin === "rebuild") &&
      (state?.kind === "building" || state?.kind === "waiting")
    ) {
      const { detail } = buildWords({
        place: "preview",
        origin: "rebuild",
        title: look.title,
        state,
      });
      return previewing(state.kind === "waiting" ? detail : "", state.kind === "building");
    }
    return undefined;
  };
  if (cell === "C13") {
    return sheet({ body: reconnect === "wait" ? WAIT_FOR_GITHUB_RECONNECT : "", whySaid: true });
  }
  if (revising && look.draft) return sheet({ body: step.explain ?? "", whySaid: true });
  if (
    (draftSide?.kind === "ready" || draftSide?.kind === "working") &&
    changeSide?.kind === "newer-work"
  ) {
    return sheet({
      body: `${newerWork}. The change still has ${acceptedVersion}${acceptedTime === undefined ? "" : ` from ${acceptedTime}`}. ${draftSide.kind === "ready" ? `${accept} offers this version instead.` : undescribed}`,
      ...(next === undefined || firstAccept !== undefined ? {} : { whySaid: true }),
    });
  }
  if (step.state === "merged" || step.state === "live") {
    if (changeSide?.kind !== "merged") return sheet({ body: "", tone: "done" });
    if (changeSide.reason === "as part of") {
      const carrier =
        change.landedWith === undefined
          ? "another change"
          : changeReference(change.landedWith, titleOf);
      return sheet({ body: `Merged as part of ${carrier}.`, tone: "done" });
    }
    const at = agoWords(change.mergedAt, now, { style: "sentence" });
    const stage = changeStageDeployment(change, placement);
    const place = delivery?.production;
    const production =
      typeof place === "object"
        ? `Live in ${place.liveTag}.`
        : place === "outside"
          ? "Production is outside Mate."
          : place === "live"
            ? "Live in Production."
            : place === "release"
              ? "It reaches Production with a release."
              : "";
    const merger = changeMerger(change, reader);
    const by = merger === undefined ? "" : ` by ${merger}`;
    const merged =
      note === "merged-by-rule"
        ? "Merged automatically."
        : changeSide.reason === "on GitHub"
          ? `Merged on GitHub${by}.`
          : at === undefined
            ? `Merged${by}.`
            : `Merged${by} ${at}.`;
    return sheet({
      body: [merged, production].filter(Boolean).join(" "),
      ...(stage === undefined
        ? {}
        : {
            stage: {
              kind: stage.kind,
              line:
                stage.kind === "failed"
                  ? stageDidNotTakeWords(stage.reason)
                  : buildWords({ place: "stage", title: look.title, state: stage }).line,
            },
          }),
      tone: "done",
    });
  }
  switch (cell) {
    case "D1":
      return sheet({ body: undescribed, ...(describes === undefined ? {} : { whySaid: true }) });
    case "D2":
    case "D3":
    case "D4":
    case "D5":
    case "D9": {
      const ready = draftSide?.kind === "ready" ? draftSide.note : undefined;
      if (draftSide?.kind !== "ready") return sheet({ body: step.explain ?? "" });
      if (ready === "stopped") return sheet({ body: PREVIEW_BUILD_MAY_FINISH });
      if (ready === "first version" || ready === "built while working") {
        const onPreview = status.place === "preview";
        const first = ready === "first version" ? "Its first version." : "";
        return sheet({
          body: onPreview
            ? [
                first,
                `It is already on the Preview: ${mateName} built it there while working.${previewLinks.length === 0 ? "" : " Open the Preview, then accept it."} Accept only checks that it still answers.`,
              ]
                .filter(Boolean)
                .join(" ")
            : first,
          ...(onPreview ? { whySaid: true } : {}),
        });
      }
      const canMerge = readerWords.isAuthor && mayMerge === true;
      const mergers = canMerge ? "You" : namedMergers() || "A merger";
      return sheet({
        body: changeUsesGithub(context) ? "" : `${mergers} can merge it once it passes.`,
        ...(next === undefined || firstAccept !== undefined ? {} : { whySaid: true }),
      });
    }
    case "D10":
      return sheet({
        body: `${newerWorkTitle(change.next, reader)}. You see the version accepted${acceptedTime === undefined ? "" : ` at ${acceptedTime}`}.${next === undefined ? "" : ` ${next}.`}`,
        ...(next === undefined ? {} : { whySaid: true }),
      });
    case "C1":
    case "C2": {
      if (draftSide?.kind !== "accepting") return rebuildProgress() ?? sheet({ body: "" });
      const state = status.build;
      const words =
        state === undefined || state.kind === "live"
          ? undefined
          : buildWords({ place: "preview", origin: "accept", title: look.title, state });
      const detail =
        draftSide.reason === "building" &&
        build?.alreadyBuilt === true &&
        state?.kind === "building"
          ? "Already built · checking that it answers"
          : words?.detail;
      return previewing(
        [words?.title ?? `Putting "${look.title}" on the Preview`, detail]
          .filter(Boolean)
          .join(" · "),
        state?.kind === "building",
      );
    }
    case "D6":
      return sheet({
        body: `${failureLine}This version did not become a change.${acceptedAt === undefined ? "" : ` The change still has ${acceptedVersion}.`}`,
        tone: "failed",
      });
    case "D7": {
      const explanation = "It did not pass on the Preview again.";
      const offersAccept = look.row?.presses.includes("accept")
        ? " You can still accept it yourself."
        : "";
      return sheet({ body: `${explanation}${offersAccept}`, tone: "failed" });
    }
    case "D8":
      switch (draftSide?.kind === "blocked" ? draftSide.reason : undefined) {
        case "base not accepted":
          return sheet(
            { body: `Built on ${base}, which is not accepted yet. Accept ${base} first.` },
            canViewBase && baseNumber !== undefined && baseTitle !== undefined
              ? [{ press: { kind: "view-base", number: baseNumber }, label: `Review ${base}` }]
              : [],
          );
        case "base dropped":
          return sheet({ body: builtOnDropped });
        case "holds other work": {
          const numbers = blockingHolds(change.holds);
          const names = numbers.map((number) => {
            const label = changeReference(number, titleOf);
            const author = relatedChange?.(number)?.authorUserId;
            const owner = author == null ? undefined : nameOf(author);
            return owner === undefined ? label : `${owner}'s ${label}`;
          });
          return sheet({
            body: `It contains ${names.length > 0 ? names.join(", ") : "other work"}. ${mateName} can declare a base or remove the held work.`,
          });
        }
        default:
          return sheet({
            body: `${failureLine}This version did not become a change.`,
            tone: "failed",
          });
      }
    case "C6c":
      if (changeSide?.kind === "base-dropped") return sheet({ body: builtOnDropped });
      if (changeSide?.kind === "merge-waits")
        return sheet({ body: `It merges when ready, after ${base} merges.` });
      return sheet({
        body: `"${look.title}" is built on ${base}. It can merge once ${base} is merged.`,
      });
    case "C7": {
      const reason = changeSide?.kind === "sending" ? changeSide.reason : undefined;
      return sheet({
        body:
          reason === "diverged"
            ? "GitHub's branch has work Mate did not put there."
            : mirrorPaused
              ? "The GitHub connection is paused: the two main branches each have commits the other doesn't. Pushing resumes after a change that holds both histories merges in Mate."
              : reason === "behind"
                ? change.pullRequest !== undefined
                  ? "The PR on GitHub still has the earlier version."
                  : "GitHub has an earlier version."
                : "Mate is putting it on GitHub.",
      });
    }
    case "C3":
    case "C4":
    case "C4b":
    case "C5": {
      const replaced = previewReplacementNote(change, look.version?.number, previews);
      const previewNote = status.place === "preview" ? undefined : status.previewNote;
      // The title is the cell's word, so where the version stands against the Preview is a note;
      // a replacement's note already says it is no longer there.
      const previewNotes =
        replaced !== undefined
          ? [replaced]
          : previewNote === undefined
            ? []
            : [`This version is ${previewNote}.`];
      const at = agoWords(acceptedAt, now, { style: "sentence" });
      const accepted =
        acceptor === undefined
          ? ""
          : `${acceptor} accepted this version${at === undefined ? "" : ` ${at}`}.`;
      if (!look.row?.presses.includes("merge")) {
        const asked = change.asked === undefined ? undefined : nameOf(change.asked.userId);
        const ago = agoWords(change.asked?.at, now, { style: "sentence" });
        const who = change.next?.move === "merge" && next !== undefined ? `${next}.` : "";
        const offersTry = writes.some(({ press }) => press === "rebuild");
        return sheet({
          body: [
            accepted,
            who,
            asked === undefined
              ? ""
              : `${authorSubject} asked ${asked}${ago === undefined ? "" : ` ${ago}`}.`,
          ]
            .filter(Boolean)
            .join(" "),
          notes: offersTry ? [...previewNotes, MAIN_MOVED_NOTE] : previewNotes,
          ...(accepted === "" && who === "" ? {} : { whySaid: true }),
          ...(rule === undefined ? {} : { statusDetail: rule }),
        });
      }
      const tested =
        change.previewBuild?.state === "passed" &&
        parts.some(({ result }) => result?.outcome === "ok")
          ? `It passed on ${mateName}'s Preview.`
          : "";
      const body = [accepted, tested].filter(Boolean).join(" ");
      const checks =
        change.pullRequest?.checks === "pending"
          ? ["GitHub's checks are running."]
          : change.pullRequest?.checks === "failing"
            ? ["GitHub's checks failed."]
            : [];
      return sheet({
        body,
        ...(rule === undefined ? {} : { statusDetail: rule }),
        ...(body.length === 0 ? {} : { whySaid: true }),
        notes: [
          ...previewNotes,
          ...mergeableNotes.flatMap((noted) => {
            switch (noted) {
              case "main moved":
                return [MAIN_MOVED_NOTE];
              case "checks state":
                return checks;
              // The version's acceptance is already accounted for.
              default:
                return [];
            }
          }),
        ],
      });
    }
    case "C6":
    case "C6b":
      return changeSide?.kind === "merge-waits"
        ? sheet({
            body: "It merges by itself once GitHub allows it.",
            statusDetail: changeStatusWord(status),
          })
        : sheet({ body: "It can merge once GitHub allows it." });
    case "C9":
      return sheet({
        body:
          changeSide?.kind === "not-merged"
            ? (notMergedReasonWords(changeSide.reason, change.mergeRefusal, titleOf) ?? "")
            : "",
        tone: "failed",
      });
    case "C8": {
      const files =
        conflictCount === 0
          ? ""
          : conflictCount === 1
            ? "1 file conflicts with main."
            : `${conflictCount} files conflict with main.`;
      const refused =
        changeSide?.kind === "not-merged"
          ? `It was not merged. ${notMergedReasonWords(changeSide.reason, change.mergeRefusal, titleOf) ?? ""}`.trim()
          : "";
      return sheet({ body: [refused, files].filter(Boolean).join(" "), tone: "attention" });
    }
    case "C10-not-yet": {
      const { detail } = previewNotYetWords(mateName, accept, work);
      return sheet({ body: detail, tone: look.row?.tone === "asks" ? "asks" : "quiet" });
    }
    case "C10":
      return sheet({
        body: `${failureLine}It did not pass on the current main and cannot merge until a version passes.`,
        tone: "failed",
      });
    case "C10-unavailable":
      return sheet({ body: step.explain ?? "", tone: "failed" });
    case "C11":
      return sheet({
        body:
          changeSide?.kind === "merging" &&
          changeSide.reason === "unknown" &&
          changeUsesGithub(context)
            ? "Waiting for GitHub's answer."
            : "",
        tone: "busy",
      });
    case "C12":
      return sheet({
        body: `${changeSide?.kind === "dropped" && changeSide.reason === "on GitHub" ? "Closed on GitHub. " : ""}${change.closedByMate ? `${mateName} dropped it. ` : ""}Its branch stays in ${mateName}'s code.`,
        tone: "done",
      });
    default:
      return rebuildProgress() ?? sheet({ body: "" });
  }
}

/**
 * The cells the work's moment says whole: a Draft being made or ready, its check running, ready to
 * merge, merging (Merge running in place), GitHub's lost connection (its hold says it), and every
 * merged and live cell.
 */
const MOMENT_SAYS: ReadonlySet<WorkCellId> = new Set<WorkCellId>([
  "D1",
  "D2",
  "D3",
  "D4",
  "D5",
  "D9",
  "C1",
  "C2",
  "C3",
  "C4",
  "C4b",
  "C5",
  "C11",
  "C13",
  "M1",
  "M1g",
  "M2",
  "M3",
  "M4",
  "M5",
  "M6",
  "M7",
  "M8",
  "M9",
  "M10",
  "M11",
  "M12",
  "M13",
  "M14",
  "M14b",
  "M2+M14",
  "M15",
  "M16",
  "M17",
  "M18",
  "M19",
  "L1",
  "L2",
  "L3",
  "L4",
  "L5",
]);

/**
 * Whether a change's sheet says its standing in its own words under the work's moment: every cell
 * the moment does not say whole (a conflict, a refusal, a wait, a stop), and a check that waits
 * (the moment says it checks, not why it waits), so Now never hides why the work stands still.
 */
export function standingSpeaks(cell: WorkCellId, checkWaits: boolean): boolean {
  if ((cell === "C1" || cell === "C2") && checkWaits) return true;
  return !MOMENT_SAYS.has(cell);
}

/** The acts of the reader's step that write to HQ, and the offer each one runs. */
const WRITE_ACTS: Partial<Record<ProcessAct, string>> = {
  "accept-draft": "accept",
  "accept-merge": "accept-merge",
  merge: "merge",
  "stop-check": "stop",
};

/**
 * The write a press of the work's steps runs: HQ's offer for its act, pinned to what the sheet
 * read (a plain Accept falls back to HQ's first Accept). None for an act that writes nothing, and
 * none where the sheet's read of the change holds no such offer yet.
 */
export function stepPressWrite<Write extends { readonly press: string }>(
  act: ProcessAct,
  writes: ReadonlyArray<Write>,
  firstAccept: string | undefined,
): Write | undefined {
  const offer = WRITE_ACTS[act];
  if (offer === undefined) return undefined;
  const offered = writes.find(({ press }) => press === offer);
  return (
    offered ??
    (act === "accept-draft" ? writes.find(({ press }) => press === firstAccept) : undefined)
  );
}

/**
 * Whether the reader's step draws a press its sheet cannot run yet: HQ's Work already gives the
 * reader the step (Merge, after an Accept), while the sheet's read of the change was made before
 * and holds no pinned offer for it. The sheet then reads the change again, its presses waiting.
 */
export function stepAheadOfRead<Write extends { readonly press: string }>(
  steps: ReadonlyArray<ProcessStepView>,
  writes: ReadonlyArray<Write>,
  firstAccept: string | undefined,
): boolean {
  return steps.some(
    (step) =>
      step.kind === "person" &&
      step.presses.some(
        ({ act }) =>
          WRITE_ACTS[act] !== undefined && stepPressWrite(act, writes, firstAccept) === undefined,
      ),
  );
}

/**
 * Which of a change sheet's folds start open: What changed beside the conversation (never wide),
 * and a Draft's Files, which its reader tries before Accept; while the sheet walks several Drafts
 * both start closed, so each Draft reads by its Now first.
 */
export function sheetFoldsOpen(facts: { readonly draft: boolean; readonly walking: boolean }): {
  readonly whatChanged: boolean;
  readonly files: boolean;
} {
  return { whatChanged: !facts.walking, files: facts.draft && !facts.walking };
}

/** How many files a wide sheet opens on their diff at most: Now beside them stays the point. */
const WIDE_OPEN_FILES = 2;

/**
 * Which of a change sheet's files start open on their diff: wide, the first two that change lines
 * of their own (a new file is all additions, its diff no change to read); opened from What changed
 * beside the conversation, its first file; otherwise none.
 */
export function sheetFilesOpen(facts: {
  readonly wide: boolean;
  readonly fromWhatChanged: boolean;
  readonly files: ReadonlyArray<{ readonly path: string; readonly deletions: number }>;
}): ReadonlyArray<string> {
  if (facts.wide)
    return facts.files
      .filter((file) => file.deletions > 0)
      .slice(0, WIDE_OPEN_FILES)
      .map((file) => file.path);
  return facts.fromWhatChanged ? facts.files.slice(0, 1).map((file) => file.path) : [];
}
