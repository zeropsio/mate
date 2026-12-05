/**
 * The Mate and change detail share words from HQ's change standing.
 *
 * @module mateNextStep
 */

import type {
  ChangeStartVersion,
  OrchestrationThreadShell,
  ZeropsLeaseStart,
} from "@t3tools/contracts";
import { isActiveChange, type HqChangeNext, type HqChangeNotice } from "@t3tools/shared/hqChanges";
import type { HqPullRequest } from "@t3tools/shared/hqGithub";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import type { ServiceStatusToneId } from "@t3tools/shared/brand";

import { blockingHolds, changeReference } from "./baseNote.ts";
import { failureWords } from "./buildWords.ts";
import {
  changeNextActor,
  changePastActor,
  changeWorkStatus,
  previewBuildTitle,
  unnamedStandingReader,
  previewStageHolder,
  type ChangePlacement,
  type ChangeStatus,
  type StandingReader,
} from "./changeStatus.ts";
import { displayChangeTitle, type FlowPullRequest, type MateFlowChange } from "./projectFlow.ts";
import { changePressWords, type AskToMergeWords } from "./applicationLadder.ts";
import { isBrowsableUrl } from "./mateParts.ts";
import {
  ACCEPTANCE_MODE_WORDS,
  acceptanceMode,
  changeNumberLabel,
  changeReconnect,
  GITHUB_DISCONNECTED,
  MERGED_AUTOMATICALLY,
  notMergedReasonWords,
  readerMove,
  standingRow,
  WAIT_FOR_GITHUB_RECONNECT,
  type StandingRow,
} from "./standingTable.ts";
import { changeWorkStep, type WorkStep } from "./work/workStep.ts";
import { workRungTone } from "./work/workLadder.ts";

type GitHubLink = Pick<HqPullRequest, "number" | "url">;
type StandingDetail = string | { readonly github: GitHubLink; readonly after?: string };

type RowButton = "Review" | "View";

interface StandingSheetWords {
  readonly title: string;
  readonly detail: StandingDetail;
  /** The standing's same-line status when a larger surface gives it its own slot. */
  readonly statusDetail?: string;
  readonly listDetail?: string;
  readonly button?: RowButton | "Stop" | "Not now" | AskToMergeWords["label"] | null;
  readonly askToMerge?: AskToMergeWords;
  readonly namedAsk?: string;
}

interface StandingWords extends StandingSheetWords {
  readonly summary?: string | undefined;
  readonly state?: string | undefined;
}

type ChangeStandingFacts = Pick<MateFlowChange, "repo" | "number" | "title"> & {
  readonly liveTag?: string | undefined;
} & {
  readonly [
    Field in
      | "standing"
      | "may"
      | "asks"
      | "next"
      | "authorUserId"
      | "pullRequest"
      | "previewBuild"
      | "revision"
      | "conflictPaths"
      | "asked"
      | "mergeCandidates"
      | "checksGivenUp"
      | "acceptedVersion"
      | "state"
      | "base"
      | "holds"
      | "task"
      | "mergeRefusal"
      | "work"
  ]?: MateFlowChange[Field] | undefined;
};

export interface ChangeStandingLine extends StandingRow {
  readonly repository: string;
  readonly number: number;
  readonly numberLabel: string;
  readonly title: string;
  readonly status: ChangeStatus;
  readonly step: WorkStep;
  /** Named review instructions and the button's pinned-change context. */
  readonly review: StandingWords | undefined;
  readonly draftLabel: "Draft" | undefined;
  readonly words?: string | undefined;
  /** Where it stands alone, without how it came to be: a row that is the task itself says this. */
  readonly state?: string | undefined;
  readonly namedAsk?: string | undefined;
  readonly detail?: string | undefined;
  readonly button?: RowButton | undefined;
  readonly askToMerge?: StandingWords["askToMerge"];
  readonly move?: string | undefined;
}

type NextReader = Pick<StandingReader, "mateName" | "userId" | "person">;

export function newerWorkTitle(next: HqChangeNext | null | undefined, reader: NextReader) {
  const actor = changeNextActor(next, reader);
  return actor === undefined
    ? "There is newer work"
    : `${capital(actor.name)} ${actor.plural ? "have" : "has"} newer work`;
}

const canRebuild = `can ${changePressWords("rebuild").label.toLowerCase()}`;

const moveWords: Partial<Record<HqChangeNext["move"], readonly [string, string]>> = {
  accept: ["accepts next", "accept next"],
  review: ["reviews next", "review next"],
  "try-again": ["can let it try again", "can let it try again"],
  "ask-mate": ["can ask its Mate to merge main", "can ask its Mate to merge main"],
  rebuild: [canRebuild, canRebuild],
  merge: ["can merge it", "can merge it"],
  describe: ["describes it next", "describe it next"],
  "merge-main": ["merges main into it", "merge main into it"],
  "build-preview": ["builds it on the Preview", "build it on the Preview"],
};

function capital(words: string): string {
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function mergeRecipient(change: ChangeStandingFacts, reader: StandingReader): string {
  const next = change.next?.move === "merge" ? change.next : undefined;
  const who = Array.isArray(next?.who) ? next.who : (change.mergeCandidates ?? next?.who);
  return changeNextActor({ move: "merge", who: who ?? null }, reader)?.name ?? "a merger";
}

/** Name the next move where HQ gives a reader, a Mate, or a stage holder. */
export function changeNextWords(
  change: Pick<ChangeStandingFacts, "asks" | "next" | "repo">,
  reader: NextReader,
  alreadyNamed?: string,
): string | undefined {
  const { next } = change;
  if (next == null) return undefined;
  const reconnect = changeReconnect(change);
  if (reconnect !== undefined) return reconnect === "wait" ? WAIT_FOR_GITHUB_RECONNECT : undefined;
  const holder = previewStageHolder(next, change.repo);
  if (holder !== undefined) return `Waits for ${holder} on the Preview stage`;
  if (next.who === "mergers" && next.move === "merge") return "Waits for a merger";
  const actor = changeNextActor(next, reader);
  const move = moveWords[next.move];
  if (actor === undefined || move === undefined) return undefined;
  const name = capital(actor.name);
  const words = move[actor.plural ? 1 : 0];
  return name === alreadyNamed ? capital(words) : `${name} ${words}`;
}

/** Draft wording and attribution of past actions shared by the sheet and compact rows. */
export function changeStandingWords(
  change: Pick<ChangeStandingFacts, "authorUserId" | "next" | "acceptedVersion">,
  row: StandingRow | undefined,
  reader: NextReader,
  holder?: { readonly mateName: string; readonly working: true | undefined },
) {
  const authorId = change.authorUserId;
  const author = authorId == null ? undefined : reader.person(authorId);
  const isAuthor = authorId != null && authorId === reader.userId;
  const authorSubject = isAuthor ? "You" : (author ?? "The author");
  const actor = change.next?.move === "accept" ? changeNextActor(change.next, reader) : undefined;
  const accept =
    actor === undefined || actor.name === "you" ? "Accept" : `${capital(actor.name)}'s Accept`;
  const version = change.acceptedVersion;
  const acceptor =
    version?.byRule === true ? undefined : changePastActor(version?.acceptedBy, reader);
  const acceptedVersion =
    acceptor === undefined ? "the accepted version" : `the version ${acceptor} accepted`;
  return {
    author,
    isAuthor,
    authorSubject,
    accept,
    acceptor: acceptor === undefined ? undefined : capital(acceptor),
    acceptedVersion,
    newerWork: `New work since ${acceptor === undefined ? "Accept" : `${acceptor} accepted it`}`,
    ready: `${accept} puts this version on the Preview.`,
    /** Said beside an Accept press while the chat that holds the Draft works. */
    chatWorking:
      holder?.working === true
        ? `${holder.mateName} is still working in this draft's chat. Accept takes the version shown here; what it pushes later becomes the next version.`
        : undefined,
    draftLabel: row?.workKind === "draft" ? ("Draft" as const) : undefined,
  };
}

/** The standing of an imported change whose accepted version has never been on the Preview. */
export function previewNotYetWords(mateName: string, accept: string, work?: "draft" | "change") {
  return {
    title: "Not on the Preview yet",
    detail: `${mateName} built ${work === undefined ? "it" : `this ${work}`} before the Preview existed. ${accept} puts it there.`,
  };
}

/** The same row when a surface reads a change through the application flow. */
export function flowStandingLine(
  pull: FlowPullRequest,
  reader: StandingReader = unnamedStandingReader,
  placement?: ChangePlacement,
): ChangeStandingLine | undefined {
  return changeStandingLine(
    { ...pull, repo: pull.repository, mergedSha: pull.mergeCommitSha },
    reader,
    placement,
  );
}

/** A flow's compact change record carries the same Work verdict as the named change. */
export function flowWorkStep(pull: FlowPullRequest) {
  return changeWorkStep({ ...pull, repo: pull.repository }, {}, unnamedStandingReader);
}

/** Navigation links use the named change's read and write offers. */
export function canOpenNamedChange(
  change: Pick<MateFlowChange, "standing" | "may" | "asks">,
  verb?: "draft" | "accept" | "merge",
) {
  const row = standingRow(change);
  if (row === undefined || !canViewChange(row)) return false;
  return verb === "draft" ? row.draft : verb === undefined || row.presses.includes(verb);
}

function standingButton(row: StandingRow, words: StandingWords | undefined): RowButton {
  if (row.draft && row.presses.length === 0) return "View";
  if (words?.button === "Review" || words?.button === "View") return words.button;
  return row.tone === "asks" || row.presses.includes("merge") || row.presses.includes("ask")
    ? "Review"
    : "View";
}

/** A Draft can be read even when HQ offers the reader no presses. */
export function canViewChange(row: StandingRow): boolean {
  return row.presses.length > 0 || (row.draft && row.phraseKey !== "unknown");
}

/** Wording and the offered Review or View press for a named change. */
export function changeStandingLine(
  change: ChangeStandingFacts & Pick<Parameters<typeof changeWorkStatus>[0], "merge" | "mergedSha">,
  reader: StandingReader = unnamedStandingReader,
  placement?: ChangePlacement,
): ChangeStandingLine | undefined {
  const row = standingRow(change);
  if (row === undefined) return undefined;
  const { step, ...status } = changeWorkStatus(change, reader, placement);
  const title =
    status.place === "preview" && status.build !== undefined
      ? previewBuildTitle(change)
      : displayChangeTitle(change);
  const github = change.pullRequest;
  const readerWords = changeStandingWords(change, row, reader);
  const words =
    row.phraseKey === null
      ? undefined
      : standingWords(change, {
          reader,
          readerWords,
          github: github !== undefined && isBrowsableUrl(github.url) ? github : undefined,
          row,
          status,
        });
  const main = step.summary ?? (step.word || undefined);
  const said = main === undefined ? undefined : [main, row.taskWords].filter(Boolean).join(" · ");
  const move = step.waits ? readerMove(change, reader.userId) : undefined;
  return {
    ...row,
    repository: change.repo,
    number: change.number,
    numberLabel: changeNumberLabel(change.number, row),
    title,
    status,
    step,
    review: words,
    draftLabel: readerWords.draftLabel,
    words: said,
    state: said,
    detail: words?.listDetail,
    namedAsk: words?.namedAsk,
    button: canViewChange(row) ? standingButton(row, words) : undefined,
    askToMerge: words?.askToMerge,
    move: move === undefined ? undefined : changePressWords(move, reader).label,
  };
}

/** The ink used for Work standing on compact change rows. */
export function workChangeTone(step: WorkStep | undefined): ServiceStatusToneId {
  if (step === undefined) return "off";
  const tone = workRungTone(step);
  if (tone === "failed") return "attention";
  if (tone === "busy") return "busy";
  if (step.state === "merged" || step.state === "live") return "ok";
  return "off";
}

export function mateStartQuestion(
  pendingAsk: OrchestrationThreadShell["pendingAsk"],
  mayAnswer = false,
  mateName?: string,
) {
  if (pendingAsk !== "start") return undefined;
  return {
    kind: "question",
    words: "Asks where to start",
    title: mateName === undefined ? "Asks where to start" : `${mateName} asks where to start`,
    button: mayAnswer ? "Answer" : undefined,
  } as const;
}

export type MateStartQuestion = NonNullable<ReturnType<typeof mateStartQuestion>>;

/**
 * Where a change offered as the start of new work stands now: open at its accepted version, merged
 * (main has it), or no start any more (closed, unknown, or open with nothing accepted).
 */
export function startCandidateStanding(
  change: Pick<HqNavigationChange, "state" | "acceptedVersion"> | undefined,
):
  | {
      readonly kind: "accepted";
      readonly version: NonNullable<HqNavigationChange["acceptedVersion"]>;
    }
  | { readonly kind: "merged" | "gone" } {
  if (change !== undefined && isActiveChange(change.state) && change.acceptedVersion !== undefined)
    return { kind: "accepted", version: change.acceptedVersion };
  return { kind: change?.state === "merged" ? "merged" : "gone" };
}

/**
 * Where new work started, while its branch has no change yet: only a start that differs from main as
 * it is, built on an accepted change or leaving out changes still open. A plain start from main is
 * the default and says nothing, so it never stands over the composer. The base stays pinned even if
 * that change has accepted a version since the lease began.
 */
export function mateStartingFrom(
  start: ZeropsLeaseStart | undefined,
  hasChange: boolean | undefined,
  change: (
    pin: ChangeStartVersion | number,
  ) => { readonly title: string; readonly acceptedAt?: string | undefined } | undefined,
  clock: StandingReader["clock"],
  stillOpen: (number: number) => boolean = () => true,
) {
  if (start === undefined || hasChange !== false) return undefined;
  if (start.base !== undefined) {
    const base = start.base;
    const found = change(base);
    const label = changeReference(base.number, () => found?.title);
    const accepted = found?.acceptedAt === undefined ? "" : `, accepted ${clock(found.acceptedAt)}`;
    return { kind: "base", title: `Starting from ${label}${accepted}.` } as const;
  }
  const without = start.without.filter(stillOpen);
  if (without.length > 0) {
    const leftOut = without.map((number) => changeReference(number, () => change(number)?.title));
    return {
      kind: "without",
      title: `Starting from main. This work leaves out ${new Intl.ListFormat("en").format(leftOut)}.`,
    } as const;
  }
  return undefined;
}

export type MateStartingFrom = NonNullable<ReturnType<typeof mateStartingFrom>>;

export function changeNoticeWords(notice: HqChangeNotice | undefined, mateName: string) {
  switch (notice) {
    case "waiting":
      return `Notice waiting for ${mateName}`;
    case "taken":
      return `${mateName} was told`;
    default:
      return undefined;
  }
}

function standingSummary(word: string, row: StandingRow): string | undefined {
  return word === "" ? undefined : [word, row.taskWords].filter(Boolean).join(" · ");
}

export function standingWords(
  change: ChangeStandingFacts,
  options: Parameters<typeof standingSheetWords>[1],
): StandingWords {
  const { status, row } = options;
  return {
    ...standingSheetWords(change, options),
    summary: standingSummary(status.summary ?? status.word, row),
    state: row.phraseKey === "mergeable" && status.word !== "" ? status.word : undefined,
  };
}

function standingSheetWords(
  change: ChangeStandingFacts,
  {
    reader,
    readerWords,
    github,
    row,
    status,
  }: {
    readonly reader: StandingReader;
    readonly readerWords: ReturnType<typeof changeStandingWords>;
    readonly github: GitHubLink | undefined;
    readonly row: StandingRow;
    readonly status: ChangeStatus;
  },
): StandingSheetWords {
  const changeTitle = displayChangeTitle(change);
  const { phraseKey: phrase, noteKey: note, taskWords, tone, presses } = row;
  const asks = tone === "asks";
  const mayAsk = presses.includes("ask");
  const label = `"${changeTitle}"`;
  const titleOf = (number: number) => reader.relatedChange?.(change.repo, number)?.title;
  const base =
    change.base === undefined ? "its base" : changeReference(change.base.number, titleOf);
  const { mateName } = reader;
  const notice = changeNoticeWords(row.notice, mateName);
  const authorId = change.authorUserId;
  const { author, acceptedVersion } = readerWords;
  const someoneElses = authorId != null && reader.userId !== undefined && !readerWords.isAuthor;
  const named = author === undefined ? "The change" : `${author}'s change`;
  const onPreview = status.place === "preview";
  const preview = {
    title: onPreview ? `${label} is on the Preview` : label,
    detail: "",
  };
  const thenMerges =
    note === "then-merges"
      ? ` · ${changePressWords("merge-after-preview").label.toLowerCase()}`
      : "";
  const pr = (after?: string): StandingDetail =>
    github === undefined
      ? (after ?? "")
      : { github, ...(after === undefined ? {} : { after: ` · ${after}` }) };

  if (phrase === "ready" && change.standing?.change?.kind === "newer-work") {
    return {
      title: readerWords.newerWork,
      detail: `The change still has ${acceptedVersion}`,
    };
  }

  switch (phrase) {
    case "ready":
    case "ready-first-version":
    case "ready-built-while-working": {
      const title = phrase === "ready-first-version" ? "First version ready" : "Draft ready";
      const next = asks ? undefined : changeNextWords(change, reader);
      const standing =
        phrase === "ready-built-while-working"
          ? onPreview
            ? "changes the setup · already on the Preview"
            : "changes the setup"
          : phrase === "ready-first-version"
            ? onPreview
              ? "already on the Preview"
              : ""
            : "";
      const facts = [standing, next].filter(Boolean).join(" · ");
      const detail = [changeTitle, facts].filter(Boolean).join(" · ");
      return { title, detail };
    }
    case "ready-after-failure":
      return {
        title: "Draft ready",
        detail: `${changeTitle} · changed since it did not pass`,
      };
    case "ready-stopped":
      return {
        title: "Draft ready",
        detail: `${changeTitle} · ${status.word}`,
      };
    case "ready-could-not-build":
      return {
        title: "Draft ready",
        detail: `${changeTitle} · ${mateName} could not put it on the Preview`,
      };
    case "accepting-already-built":
    case "accepting-building":
    case "accepting-waiting-offline":
    case "accepting-waiting-stage":
    case "accepting-unavailable": {
      const { word } = status;
      return {
        title: `Putting ${label} on the Preview${thenMerges}`,
        detail: word,
        button: "Stop",
      };
    }
    case "rebuilding": {
      const { sentence, press } = status;
      return { title: sentence, detail: "", button: press === "Stop" ? press : "View" };
    }
    case "failed":
    case "rebuild-failed": {
      const { build } = status;
      const failed = build?.kind === "failed" ? build : undefined;
      const failure = failureWords(failed?.step, failed?.reason);
      const health = failed?.step?.phase === "health" && phrase === "failed";
      const outcome =
        phrase === "failed" ? "did not pass on the Preview" : "did not pass on the current main";
      return {
        title: `${label} ${outcome}`,
        detail: [failure, notice ?? (health ? `Tell ${mateName} what to change` : "")]
          .filter(Boolean)
          .join(" · "),
      };
    }
    case "rule-stopped":
      return {
        title: `Automatic accept stopped for ${label}`,
        detail: change.previewBuild?.state === "failed" ? "It did not pass on the Preview." : "",
        button: "Review",
      };
    case "blocked-github-disconnected":
      return {
        title: GITHUB_DISCONNECTED,
        detail: changeNextWords(change, reader) ?? "",
      };
    case "blocked-base-not-accepted":
      return {
        title: `${label} is built on ${base}, which is not accepted yet`,
        detail: `Accept ${base} first`,
      };
    case "blocked-base-dropped":
    case "base-dropped":
      return {
        title: `${label} is built on ${base}, which was dropped`,
        detail: "",
      };
    case "blocked-holds-other-work": {
      const [number] = blockingHolds(change.holds);
      const held = number === undefined ? "other work" : changeReference(number, titleOf);
      const authorId =
        number === undefined
          ? undefined
          : reader.relatedChange?.(change.repo, number)?.authorUserId;
      const heldBy = authorId == null ? undefined : reader.person(authorId);
      return {
        title: `${label} contains ${heldBy === undefined ? held : `${heldBy}'s ${held}`}`,
        detail: "It was not started from it",
      };
    }
    case "base-first":
      return { title: `Merge ${base} first`, detail: "" };
    case "merge-waits-base":
      return {
        title: `${label} merges when ready`,
        detail: `Waiting for ${base} to merge`,
        button: "Not now",
      };
    case "sending-pending":
      return {
        ...preview,
        detail: "GitHub does not have this version yet",
      };
    case "sending-behind":
      return {
        ...preview,
        detail:
          github === undefined
            ? "GitHub still has the earlier version"
            : { github, after: " still has the earlier version" },
      };
    case "sending-diverged":
      return {
        ...preview,
        detail: "The version on GitHub differs",
      };
    case "mergeable": {
      const modeKey =
        note === "accepted-by-rule" ? acceptanceMode(authorId, reader.userId) : undefined;
      const mode = modeKey === undefined ? undefined : ACCEPTANCE_MODE_WORDS[modeKey];
      const accepted = mode === undefined ? "" : `${mode} · `;
      const acceptedSuffix = mode === undefined ? "" : ` · ${mode}`;
      const task = taskWords === undefined ? "" : ` · ${taskWords}`;
      const offPreview = onPreview ? undefined : status.previewNote;
      const ready = offPreview === undefined ? "ready to merge" : status.word;
      const titleDetail = `${changeTitle}${acceptedSuffix}${task}`;
      const recipient = change.asked?.userId;
      const mayMerge = presses.includes("merge");
      const merger = mergeRecipient(change, reader);
      if ((mayAsk && recipient === undefined) || (!mayMerge && someoneElses)) {
        const askToMerge =
          mayAsk && recipient === undefined
            ? changePressWords("ask", { mergerName: merger })
            : undefined;
        const introduction =
          mode ??
          (offPreview === undefined && (change.acceptedVersion?.number ?? 1) === 1
            ? "It is a change now"
            : undefined);
        return {
          ...preview,
          detail: [
            introduction,
            offPreview === undefined ? undefined : capital(ready),
            `${merger} can merge it${task}`,
          ]
            .filter(Boolean)
            .join(" · "),
          button: askToMerge?.label ?? "View",
          ...(askToMerge === undefined ? {} : { askToMerge }),
        };
      }
      if (recipient !== undefined && recipient === reader.userId && asks) {
        const namedAsk =
          author === undefined ? "You were asked to merge" : `${author} asks you to merge`;
        return {
          title: `${namedAsk} ${label}`,
          detail: offPreview === undefined ? titleDetail : `${titleDetail} · ${ready}`,
          namedAsk,
        };
      }
      if (!mayMerge) {
        return {
          ...preview,
          detail: `${offPreview === undefined ? "" : `${capital(ready)} · `}${accepted}Waits for ${merger}${task}`,
          button: "View",
        };
      }
      const checks = change.pullRequest?.checks;
      const checkWords =
        checks === undefined
          ? "no checks"
          : checks === "pending"
            ? "checks running"
            : `checks ${checks === "passing" ? "passing" : "failed"}`;
      return {
        title: someoneElses ? `${named} is ready to merge` : `${label} is ready to merge`,
        detail: someoneElses
          ? [titleDetail, offPreview].filter(Boolean).join(" · ")
          : github === undefined
            ? `${accepted}${capital(status.previewNote ?? "")}${task}`
            : pr(
                `${accepted}${checkWords}${offPreview === undefined ? "" : ` · ${offPreview}`}${task}`,
              ),
      };
    }
    case "github-wait-checks": {
      const failed = change.pullRequest?.checks === "failing";
      const handoff = change.checksGivenUp != null && readerWords.isAuthor;
      return failed
        ? {
            title: `GitHub's checks failed on ${label}`,
            detail: pr(handoff ? `Tell ${mateName} what to change` : undefined),
            ...(handoff ? { button: "Review" as const } : {}),
          }
        : {
            title: `${label} waits for GitHub's checks`,
            detail: pr(
              change.pullRequest?.checks === "pending"
                ? "required checks running"
                : "required checks have not passed",
            ),
          };
    }
    case "github-wait-review":
      return {
        title: `${label} needs a review on GitHub`,
        detail: pr(),
      };
    case "merge-waits-checks":
    case "merge-waits-review": {
      const statusDetail = capital(status.word);
      return {
        title: `${label} merges when ready`,
        detail: pr(statusDetail),
        statusDetail,
        button: "Not now",
      };
    }
    case "not-merged":
    case "not-merged-conflict":
    case "not-merged-refused":
    case "not-merged-check-failed":
    case "not-merged-no-right":
    case "not-merged-turned-off":
    case "not-merged-not-now":
      return {
        title: `${label} was not merged`,
        detail: [notMergedReasonWords(phrase, change.mergeRefusal, titleOf), notice]
          .filter(Boolean)
          .join(" · "),
        button: "Review",
      };
    case "conflict": {
      const files = change.conflictPaths?.length;
      const count =
        files === undefined || files === 0
          ? ""
          : `${String(files)} ${files === 1 ? "file" : "files"}`;
      return {
        title: `${label} conflicts with main`,
        detail: [count, notice].filter(Boolean).join(" · "),
        button: asks || (notice !== undefined && presses.includes("review")) ? "Review" : "View",
      };
    }
    case "preview-not-yet": {
      const words = previewNotYetWords(mateName, readerWords.accept);
      return { ...words, listDetail: words.detail };
    }
    case "newer-work": {
      const time =
        change.acceptedVersion === undefined ? "" : reader.clock(change.acceptedVersion.acceptedAt);
      return {
        ...preview,
        detail: `${newerWorkTitle(change.next, reader)}${time === "" ? "" : ` · you see the version accepted at ${time}`}`,
      };
    }
    case "merging-claimed":
    case "merging-unknown":
      return {
        title: `Merging ${label}`,
        detail: phrase === "merging-unknown" ? "Waiting for GitHub's answer" : "",
        button: null,
      };
    case "merged-in-mate":
      return { title: note === "merged-by-rule" ? MERGED_AUTOMATICALLY : "Merged", detail: "" };
    case "merged-on-github":
      return {
        title: note === "merged-by-rule" ? MERGED_AUTOMATICALLY : "Merged on GitHub",
        detail: "",
      };
    case "merged-as-part-of":
      return { title: "Merged as part of another change", detail: "" };
    case "dropped-in-mate":
      return { title: "Dropped", detail: "" };
    case "dropped-on-github":
      return { title: "Dropped on GitHub", detail: "" };
    default:
      return { title: changeTitle, detail: "" };
  }
}
