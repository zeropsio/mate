import {
  askMateLabel,
  askToMergeWords,
  baseRepairWords,
  blockingHolds,
  BUILD_PHASE_WORDS,
  buildStepWords,
  buildWords,
  changeNextActor,
  changeNextWords,
  changeNoticeWords,
  changeOnStage,
  changeReference,
  changeReviewActions,
  changeStandingWords,
  historyAge,
  newerWorkTitle,
  previewNotYetWords,
  previewStageHolder,
  readerMoveWords,
  rebuildPreviewWords,
  standingWords,
  type AcceptedRunVersion,
  type BuildState,
  type ReleaseStanding,
  type ReviewAction,
} from "@t3tools/client-runtime/zerops";
import type { ChangeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
import { reviewPreviewOf, type PreviewBuildPart } from "@t3tools/client-runtime/zerops/partLook";
import {
  notMergedReasonWords,
  type StandingPhraseKey,
} from "@t3tools/client-runtime/zerops/standingTable";
import type { HqChange, HqPreview } from "@t3tools/shared/hqChanges";
import type { Release } from "@t3tools/shared/hqRelease";
import { reconcileMirrorAsk } from "../gitMirror.logic";
import type { ProcessStep } from "../primitives";
import { isPreviewOf, type MatePreview } from "../SidebarProjectSites.logic";

function reviewPreviewLinks(
  change: Pick<HqChange, "repo" | "number">,
  look: ChangeReviewLook,
  previews: ReadonlyArray<MatePreview> | undefined,
) {
  if (!look.draft && look.version === undefined) return [];
  return (previews ?? []).flatMap((part) =>
    part.url !== undefined && isPreviewOf(part, change.repo, change.number, look.version?.number)
      ? [{ service: part.service, url: part.url }]
      : [],
  );
}

/** GitHub's aggregate belongs to the published version served by the metadata read. */
export function reviewGithubCheck(change: HqChange, look: ChangeReviewLook) {
  if (look.draft) return undefined;
  const phrase = look.row?.phraseKey;
  const required = phrase === "github-wait-checks" || phrase === "merge-waits-checks";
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
  change: Pick<HqChange, "repo" | "number" | "branch">,
  phrase: StandingPhraseKey | null | undefined,
  mainPaused: boolean,
) {
  switch (phrase) {
    case "sending-diverged":
      return {
        branch: change.branch,
        label: "bring in the GitHub work",
        prompt: `Bring the work pushed on GitHub into change #${change.number} in ${change.repo}. Keep the work from both sides in this change, then publish the updated branch for review. Leave merging to me.`,
      };
    case "sending-behind":
    case "sending-pending":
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
  readonly environments?: Parameters<typeof changeOnStage>[1];
  readonly production: "outside" | "release" | "live" | { readonly liveTag: string } | undefined;
}

/** Use release history to name the release and HQ's position to say where the change stands. */
export function reviewProduction(
  change: Pick<HqChange, "repo" | "number">,
  releases: ReadonlyArray<Pick<Release, "tag" | "history">> | undefined,
  liveTags: ReadonlySet<string>,
  position: ReleaseStanding | undefined,
  outside: boolean,
): ChangeReviewDelivery["production"] {
  const liveTag =
    liveTags.size === 0
      ? undefined
      : releases?.find(
          (release) =>
            liveTags.has(release.tag) &&
            release.history?.changes.some(
              ({ repo, number }) => repo === change.repo && number === change.number,
            ) === true,
        )?.tag;
  if (liveTag !== undefined) return { liveTag };
  if (position === "live") return "live";
  if (outside) return "outside";
  if (position === "waiting") return "release";
  return undefined;
}

type WriteAction = Exclude<ReviewAction, { press: "review" }>;

function reviewWriteWords(
  action: WriteAction,
  acceptOnly: boolean,
  github: boolean,
  nameOf: (userId: string) => string | undefined,
  mateName: string,
): { readonly label: string; readonly sentence?: string; readonly summary?: string } {
  switch (action.press) {
    case "accept":
      return acceptOnly
        ? { label: "Accept only", sentence: "Puts it on the Preview; it waits there to be merged." }
        : {
            label: "Accept",
            sentence: `Puts this version on ${mateName}'s Preview. If it passes, it becomes a change${github ? " and a PR on GitHub" : ""}.`,
            summary: `Accept puts it on ${mateName}'s Preview.`,
          };
    case "accept-merge":
      return {
        label: "Accept and merge",
        sentence: "Puts it on the Preview, then adds it to main by itself.",
      };
    case "not-now":
      return { label: "Not now" };
    case "try-again":
      return { label: "Let it try again" };
    case "stop":
      return { label: "Stop", sentence: "Stops putting it on the Preview. The draft stays." };
    case "rebuild":
      return rebuildPreviewWords;
    case "merge":
      return { label: "Merge", sentence: "Adds this change to main. Builds nothing." };
    case "ask": {
      const name =
        action.write.kind === "ask-version-merge"
          ? (nameOf(action.write.userId) ?? "a teammate")
          : "a merger";
      const { label, consequence: sentence } = askToMergeWords(name);
      return { label, sentence };
    }
    case "take-back":
      return { label: readerMoveWords(action.press, mateName) };
    case "ask-mate":
      return {
        label: askMateLabel(mateName),
        sentence: `${mateName} brings in main and gives you a new version to accept.`,
      };
    case "drop":
      return { label: "Drop it", sentence: "Closes it. Its code is kept." };
  }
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

interface StandingWords {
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

type BuildPhase = PreviewBuildPart["steps"][number]["phase"];
const BUILD_PHASES = Object.keys(BUILD_PHASE_WORDS) as BuildPhase[];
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
    const first = steps[0];
    if (first === undefined) return [];
    // A reused Preview can start at Health check. Only it and later phases belong to this run.
    const remaining = BUILD_PHASES.slice(BUILD_PHASES.indexOf(first.phase));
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

function reviewAge(at: string | undefined, now: number): string | undefined {
  const age = historyAge(at, now);
  if (age === undefined || age === "now") return age;
  return age.endsWith("m") ? `${age.slice(0, -1)} min ago` : `${age} ago`;
}

/** Shape the sheet from HQ's standing and visible related changes. */
export function changeSheetVerdict(
  change: HqChange,
  look: ChangeReviewLook,
  {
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
    sitesPreviews,
    viewerId,
    watching,
    writeRefused,
  }: {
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
    readonly sitesPreviews?: ReadonlyArray<MatePreview> | undefined;
    readonly viewerId?: string | undefined;
    readonly watching?: boolean | undefined;
    readonly writeRefused?: boolean | undefined;
  },
) {
  const key = look.row?.phraseKey;
  const changeSide = change.standing?.change;
  const mergeableNotes = changeSide?.kind === "mergeable" ? (changeSide.notes ?? []) : [];
  const mainMoved = key === "mergeable" && mergeableNotes.includes("main moved");
  const actions = changeReviewActions(change, look).filter(
    ({ press }) => press !== "rebuild" || mainMoved || key === "rebuild-failed",
  );
  const writes = actions.filter((action) => action.press !== "review");
  const firstAccept = writes.find(
    ({ press }) => press === "accept" || press === "accept-merge",
  )?.press;
  const github = change.mergeRoute?.via === "github";
  const offeredWrites = writes.map((action) => ({
    ...action,
    ...reviewWriteWords(action, firstAccept === "accept-merge", github, nameOf, mateName),
  }));
  const work =
    look.row?.phraseKey === "preview-not-yet" && firstAccept !== undefined
      ? "draft"
      : (look.row?.workKind ?? (look.draft ? "draft" : "change"));
  const reader = {
    mateName,
    userId: viewerId,
    person: nameOf,
    clock: (iso: string) => CLOCK.format(new Date(iso)),
    relatedChange: (repo: string, number: number) =>
      repo === change.repo ? relatedChange?.(number) : undefined,
  };
  const readerWords = changeStandingWords(change, look.row, reader, {
    mateName,
    working: chatWorking,
  });
  const { authorInSentence, authorSubject, accept, stopped } = readerWords;
  const wordsOf = (row: NonNullable<ChangeReviewLook["row"]>) =>
    standingWords(change, { reader, readerWords, github: change.pullRequest, row });
  const titleOf = (number: number) => relatedChange?.(number)?.title;
  const baseNumber = change.base?.number;
  const baseTitle = baseNumber === undefined ? undefined : titleOf(baseNumber);
  const base = baseNumber === undefined ? "its base" : changeReference(baseNumber, () => baseTitle);
  const basePresses = (look.row?.basePresses ?? [])
    .filter((press) => (watching ? press.kind === "view-base" : writes.length > 0 || writeRefused))
    .map((press) => {
      const related =
        press.number === undefined ? "its base" : changeReference(press.number, titleOf);
      return {
        press,
        label:
          press.kind === "view-base"
            ? `View ${related}`
            : baseRepairWords(press.kind, mateName, `"${look.title}"`, related).label,
      };
    });
  const notice = changeNoticeWords(look.row?.notice, mateName);
  const previewLinks = reviewPreviewLinks(change, look, sitesPreviews);
  const sheet = (words: StandingWords, offeredBases = basePresses) => ({
    ...words,
    ...(notice === undefined
      ? {}
      : {
          body: [words.body, `${notice}.`].filter(Boolean).join(" "),
          whySaid: true as const,
        }),
    notes: words.notes ?? [],
    kindLabel: work === "draft" ? ("Draft" as const) : ("Change" as const),
    basePresses: offeredBases,
    writes: offeredWrites,
    firstAccept,
    previewLinks,
    chatWorking: firstAccept === undefined ? undefined : readerWords.chatWorking,
  });
  const acceptedAt = change.acceptedVersion?.acceptedAt;
  const acceptedTime = acceptedAt === undefined ? undefined : CLOCK.format(new Date(acceptedAt));
  const build = change.previewBuild;
  const note = look.row?.noteKey;
  const thenMerges = note === "then-merges" ? "Then it merges." : "";
  const rule =
    note !== "accepted-by-rule"
      ? undefined
      : readerWords.isAuthor
        ? "Accepted by your setting"
        : change.authorUserId === null
          ? "Accepted by rule"
          : change.authorUserId === undefined
            ? "Accepted automatically"
            : `Accepted by ${authorInSentence}'s setting`;
  const previewing = (title: string, body: string, running: boolean) =>
    sheet({
      title,
      body,
      tone: "busy",
      whySaid: true,
      previewProgress: reviewPreviewProgress(parts, running, build?.at),
    });
  const accepting = (state: BuildState, note?: string) => {
    const { title, detail } = buildWords({
      place: "preview",
      origin: "accept",
      title: look.title,
      state,
    });
    return previewing(
      title,
      [detail, note, thenMerges].filter(Boolean).join(" · "),
      state.kind === "building",
    );
  };
  const retryingPreview = (at: string | undefined) =>
    accepting({
      kind: "waiting",
      reason: {
        kind: "retry",
        mate: mateName,
        ...(at === undefined ? {} : { at: reader.clock(at) }),
      },
    });
  const failure = failedParts(parts);
  const failureLine = failure !== "" ? `${failure} ` : "";
  // The sheet says where the change stands in the words of the row that opened it.
  const readyTitle = "Draft ready";
  const namedMergers = () =>
    MERGER_NAMES.format((change.mergeCandidates ?? []).flatMap((id) => nameOf(id) ?? []));
  const next = changeNextWords(change, reader);
  const describes =
    change.next?.move === "describe" ? changeNextActor(change.next, reader) : undefined;
  const undescribed =
    describes === undefined
      ? "This work has no description yet."
      : `${describes.name} ${describes.plural ? "have" : "has"} not described this work yet.`;
  if ((key === "ready" || key === "working") && change.standing?.change?.kind === "newer-work") {
    return sheet({
      title: `New work since ${authorInSentence} accepted it`,
      body: `The change still has the version ${authorInSentence} accepted${acceptedTime === undefined ? "" : ` at ${acceptedTime}`}. ${key === "ready" ? `${accept} offers this version instead.` : undescribed}`,
      ...(next === undefined || firstAccept !== undefined ? {} : { whySaid: true }),
    });
  }
  switch (key) {
    case "working":
      return sheet({
        title: "Draft",
        body: undescribed,
        ...(describes === undefined ? {} : { whySaid: true }),
      });
    case "ready":
    case "ready-after-failure":
    case "ready-could-not-build": {
      const canMerge = readerWords.isAuthor && mayMerge === true;
      const mergers = canMerge ? "You" : namedMergers() || "A merger";
      return sheet({
        title: readyTitle,
        body: github ? "" : `${mergers} can merge it once it passes.`,
        ...(next === undefined || firstAccept !== undefined ? {} : { whySaid: true }),
      });
    }
    case "ready-first-version":
    case "ready-built-while-working":
      return sheet({
        title: `${key === "ready-first-version" ? "First version ready" : readyTitle} · already on the Preview`,
        body: `${mateName} built it there while working.${previewLinks.length === 0 ? "" : " Open the Preview, then accept it."} Accept only checks that it still answers.`,
        whySaid: true,
      });
    case "accepting-already-built":
      return accepting({ kind: "building" }, "Already built · checking that it answers");
    case "accepting-building":
      return accepting({ kind: "building" });
    case "accepting-waiting-offline":
      return accepting({ kind: "waiting", reason: { kind: "offline", mate: mateName } });
    case "accepting-waiting-stage": {
      if (build?.reason === "stage_lock") {
        return accepting({
          kind: "waiting",
          reason: { kind: "held", change: previewStageHolder(change.next, change.repo) },
        });
      }
      return retryingPreview(build?.retryAt);
    }
    case "accepting-unavailable":
      return retryingPreview(
        change.standing?.draft?.kind === "accepting" &&
          change.standing.draft.reason === "unavailable"
          ? change.standing.draft.retryAt
          : undefined,
      );
    case "failed":
      return sheet({
        title: "Did not pass on the Preview",
        body: `${failureLine}This version did not become a change.${acceptedAt === undefined ? "" : ` The change still has the version ${authorInSentence} accepted before.`}`,
        tone: "failed",
      });
    case "rule-stopped": {
      const explanation = "It did not pass on the Preview again.";
      const next = look.row?.presses.includes("accept")
        ? ` Tell ${mateName} what to change, or accept it yourself.`
        : "";
      return sheet({
        title: "Automatic accept stopped",
        body: `${explanation}${next}`,
        tone: "failed",
      });
    }
    case "blocked-base-not-accepted":
      return sheet(
        {
          title: `Built on ${base}, which is not accepted yet`,
          body: `Accept ${base} first.`,
        },
        canViewBase && baseNumber !== undefined && baseTitle !== undefined
          ? [{ press: { kind: "view-base", number: baseNumber }, label: `Review ${base}` }]
          : [],
      );
    case "blocked-base-dropped":
    case "base-dropped":
      return sheet({
        title: `Built on ${base}, which was dropped`,
        body: `This ${work} still contains the base's work.`,
      });
    case "blocked-holds-other-work": {
      const numbers = blockingHolds(change.holds);
      const names = numbers.map((number) => {
        const label = changeReference(number, titleOf);
        const author = relatedChange?.(number)?.authorUserId;
        const owner = author == null ? undefined : nameOf(author);
        return owner === undefined ? label : `${owner}'s ${label}`;
      });
      return sheet({
        title: `Contains ${numbers.length === 1 ? changeReference(numbers[0]!, titleOf) : "other work"}`,
        body: `${names.length > 0 ? `It contains ${names.join(", ")}. ` : ""}${mateName} can declare a base or remove the held work.`,
      });
    }
    case "base-first":
      return sheet({
        title: `Merge ${base} first`,
        body: `"${look.title}" is built on ${base}. It can merge once ${base} is merged.`,
      });
    case "merge-waits-base":
      return sheet({
        title: "Merges when ready",
        body: `Waiting for ${base} to merge.`,
      });
    case "ready-stopped":
      return sheet({
        title: "Stopped",
        body: `${stopped} It changed nothing others see. A build that already started may still finish, so the Preview may show part of it.`,
      });
    case "sending-pending":
    case "sending-behind":
    case "sending-diverged":
      return sheet({
        title:
          key === "sending-diverged"
            ? "Differs from GitHub"
            : mirrorPaused
              ? "GitHub connection paused"
              : key === "sending-behind"
                ? "GitHub has an earlier version"
                : "On its way to GitHub",
        body:
          key === "sending-diverged"
            ? "GitHub's branch has work Mate did not put there."
            : mirrorPaused
              ? "The two main branches each have commits the other doesn't. Pushing resumes after a change that holds both histories merges in Mate."
              : key === "sending-behind" && change.pullRequest !== undefined
                ? "The PR on GitHub still has the earlier version."
                : "Mate is putting it on GitHub.",
      });
    case "mergeable": {
      const version = look.version?.number;
      const replacement =
        version === undefined ||
        reviewPreviewOf(change, previews).some((preview) => preview.version === version)
          ? undefined
          : previews?.find(
              ({ kind, repo, number }) =>
                kind === "version" &&
                repo === change.repo &&
                number !== undefined &&
                number > change.number,
            );
      const previewNotes =
        replacement?.number === undefined
          ? []
          : [
              `This version is no longer on the Preview. Change #${replacement.number} is there now.`,
            ];
      if (!look.row?.presses.includes("merge")) {
        const asked = change.asked === undefined ? undefined : nameOf(change.asked.userId);
        const ago = reviewAge(change.asked?.at, now);
        const who = change.next?.move === "merge" && next !== undefined ? `${next}.` : "";
        const offersTry = writes.some(({ press }) => press === "rebuild");
        return sheet({
          title: "Waiting for a merge",
          body: [
            who,
            asked === undefined
              ? ""
              : `${authorSubject} asked ${asked}${ago === undefined ? "" : ` ${ago}`}.`,
          ]
            .filter(Boolean)
            .join(" "),
          notes: offersTry ? [...previewNotes, MAIN_MOVED_NOTE] : previewNotes,
          ...(who === "" ? {} : { whySaid: true }),
          ...(rule === undefined ? {} : { statusDetail: rule }),
        });
      }
      const at = reviewAge(acceptedAt, now);
      const accepted =
        rule === undefined && at !== undefined
          ? `${authorSubject} accepted this version ${at}.`
          : "";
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
        title: "Ready to merge",
        ...(rule === undefined ? {} : { statusDetail: rule }),
        body,
        ...(body.length === 0 ? {} : { whySaid: true }),
        notes: [
          ...previewNotes,
          ...mergeableNotes.flatMap((said) => {
            switch (said) {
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
    case "github-wait-checks":
      return sheet({
        title:
          change.pullRequest?.checks === "failing"
            ? "GitHub's checks failed"
            : "Waits for GitHub's checks",
        body: "It can merge once GitHub allows it.",
      });
    case "github-wait-review":
      return sheet({
        title: "Needs a review on GitHub",
        body: "It can merge once GitHub allows it.",
      });
    case "merge-waits-checks":
    case "merge-waits-review": {
      const statusDetail = look.row === undefined ? undefined : wordsOf(look.row).statusDetail;
      return sheet({
        title: "Merges when ready",
        body: "",
        ...(statusDetail === undefined ? {} : { statusDetail }),
      });
    }
    case "not-merged":
    case "not-merged-conflict":
    case "not-merged-refused":
    case "not-merged-check-failed":
    case "not-merged-no-right":
    case "not-merged-turned-off":
    case "not-merged-not-now":
      return sheet({
        title: "Was not merged",
        body: notMergedReasonWords(key) ?? "",
        tone: "failed",
      });
    case "conflict":
      return sheet({
        title: "Conflicts with main",
        body:
          conflictCount === 0
            ? ""
            : conflictCount === 1
              ? "1 file conflicts with main."
              : `${conflictCount} files conflict with main.`,
        tone: "attention",
      });
    case "preview-not-yet": {
      const { title, detail } = previewNotYetWords(mateName, accept, work);
      return sheet({ title, body: detail, tone: look.row?.tone === "asks" ? "asks" : "quiet" });
    }
    case "rebuild-failed":
      return sheet({
        title: "Did not pass on the current main",
        body: `${failureLine}It cannot merge until a version passes.`,
        tone: "failed",
      });
    case "newer-work":
      return sheet({
        title: newerWorkTitle(change.next, reader),
        body: `You see the version accepted${acceptedTime === undefined ? "" : ` at ${acceptedTime}`}.${next === undefined ? "" : ` ${next}.`}`,
        ...(next === undefined ? {} : { whySaid: true }),
      });
    case "merging-claimed":
    case "merging-unknown":
      return sheet({
        title: "Merging",
        body:
          key === "merging-unknown" && change.mergeRoute?.via === "github"
            ? "Waiting for GitHub's answer."
            : "",
        tone: "busy",
      });
    case "merged-as-part-of": {
      const carrier =
        change.landedWith === undefined
          ? "another change"
          : changeReference(change.landedWith, titleOf);
      return sheet({ title: `Merged as part of ${carrier}`, body: "", tone: "done" });
    }
    case "merged-in-mate":
    case "merged-on-github": {
      const at = reviewAge(change.mergedAt ?? undefined, now);
      const stage = changeOnStage(change, delivery?.environments);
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
      return sheet({
        title:
          note === "merged-by-rule"
            ? "Merged automatically"
            : key === "merged-on-github"
              ? "Merged on GitHub"
              : at === undefined
                ? "Merged"
                : `Merged ${at}`,
        body: production,
        ...(stage === undefined
          ? {}
          : {
              stage: {
                kind: stage.kind,
                line:
                  stage.kind === "failed"
                    ? `Stage did not take it${stage.reason ? `: ${stage.reason}` : ""}`
                    : buildWords({ place: "stage", title: look.title, state: stage }).line,
              },
            }),
        tone: "done",
      });
    }
    case "dropped-in-mate":
    case "dropped-on-github":
      return sheet({
        title: key === "dropped-on-github" ? "Closed on GitHub" : "Dropped",
        body: `${change.closedByMate ? `${mateName} dropped it. ` : ""}Its branch stays in ${mateName}'s code.`,
        tone: "done",
      });
    case "rebuilding":
    case null: {
      const row = look.row;
      // HQ can still send null standing for an in-flight Rebuild until it publishes the kind.
      if (
        row !== undefined &&
        (key === "rebuilding" ||
          (build?.origin === "rebuild" && (build.state === "building" || build.state === "queued")))
      ) {
        const { title, detail } = wordsOf({ ...row, phraseKey: "rebuilding" });
        const running = build?.state === "building" && build.wait === undefined;
        return previewing(title, !running && typeof detail === "string" ? detail : "", running);
      }
      return sheet({ title: readerWords.draftLabel ?? "Change", body: "" });
    }
    default:
      return sheet({ title: readerWords.draftLabel ?? "Change", body: "" });
  }
}
