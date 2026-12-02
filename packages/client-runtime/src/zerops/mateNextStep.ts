/**
 * The conversation's strip and header share rows from HQ's change standing.
 *
 * @module mateNextStep
 */

import type {
  ChangeStartVersion,
  OrchestrationThreadShell,
  ZeropsLeaseStart,
} from "@t3tools/contracts";
import { RECIPE_REPO } from "@t3tools/shared/hqRecipe";
import {
  isActiveChange,
  type ChangeVersionPin,
  type HqChangeNext,
  type HqChangeNotice,
} from "@t3tools/shared/hqChanges";
import type { HqPullRequest } from "@t3tools/shared/hqGithub";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import type { ServiceStatusToneId } from "@t3tools/shared/brand";

import { blockingHolds, changeReference } from "./baseNote.ts";
import { failureWords } from "./buildWords.ts";
import {
  changeNextActor,
  changePastActor,
  changeStatus,
  previewBuildTitle,
  unnamedStandingReader,
  previewStageHolder,
  type ChangePlacement,
  type ChangeStatus,
  type StandingReader,
} from "./changeStatus.ts";
import { displayChangeTitle, type FlowPullRequest, type MateFlowChange } from "./projectFlow.ts";
import { changePressWords, type AskToMergeWords } from "./applicationLadder.ts";
import { waitingHead, type WaitingHead } from "./waitingHead.ts";
import { isBrowsableUrl } from "./mateParts.ts";
import {
  ACCEPTANCE_MODE_WORDS,
  acceptanceMode,
  changeNumberLabel,
  MERGED_AUTOMATICALLY,
  notMergedReasonWords,
  readerMove,
  standingRow,
  type ReaderMove,
  type StandingPhraseKey,
  type StandingRow,
} from "./standingTable.ts";

/**
 * How many changes the strip lists before it folds the rest behind "Show n more": five, and then
 * the first four, so the fold never hides one row at the cost of a line of its own.
 */
const MATE_NEXT_STEP_LINES = 5;

type GitHubLink = Pick<HqPullRequest, "number" | "url">;
type StandingDetail = string | { readonly github: GitHubLink; readonly after?: string };
const HAS_NEWER_WORK = "Has newer work";

type RowButton = "Review" | "View";
type StripButton = RowButton | "Stop" | "Not now" | AskToMergeWords["label"];

interface StandingWords {
  readonly title: string;
  readonly detail: StandingDetail;
  /** The standing's same-line status when a larger surface gives it its own slot. */
  readonly statusDetail?: string;
  readonly summary?: string;
  /**
   * Where it stands alone, where `summary` also says how it came to be: a row that is the task
   * itself (the Board's), or one among several, says this much.
   */
  readonly state?: string;
  readonly listDetail?: string;
  readonly button?: StripButton | null;
  readonly askToMerge?: AskToMergeWords;
  readonly namedAsk?: string;
}

export interface MateStandingLine {
  readonly repository: string;
  readonly number: number;
  readonly title: string;
  readonly kind: "draft" | "change";
  readonly phraseKey: StandingPhraseKey;
  readonly status: ChangeStatus;
  /**
   * Where it stands in a few words, as a row says it after the change's number: whom it asks, whose
   * draft it is, else its short state; `undefined` where HQ says nothing more than its title.
   */
  readonly state: string | undefined;
  /** The ink its state is said in (`changeLineTone`): trouble, on its way, or quiet. */
  readonly tone: "attention" | "busy" | "quiet";
  readonly asks: boolean;
  readonly busy: boolean;
  readonly button: RowButton;
  readonly askMate?: ChangeVersionPin & ReturnType<typeof changePressWords>;
  readonly waitingVersion?: number;
  readonly viewBase?: { readonly number: number; readonly label: `View ${string}` };
  /** What the reader does next on it (`readerMove`), in their words: "Accept". */
  readonly move?: string;
  readonly words: StandingWords;
}

type ChangeStandingFacts = Pick<MateFlowChange, "repo" | "number" | "title"> & {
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
  ]?: MateFlowChange[Field] | undefined;
};

/** The code changes that HQ includes in the reader's Waiting on you. */
export function changeWaitsOnViewer(
  change: Pick<ChangeStandingFacts, "repo" | "standing" | "may" | "asks">,
): boolean {
  return change.repo !== RECIPE_REPO && standingRow(change)?.tone === "asks";
}

export interface ChangeStandingLine extends StandingRow {
  readonly repository: string;
  readonly number: number;
  readonly numberLabel: string;
  readonly title: string;
  readonly status: ChangeStatus;
  readonly draftLabel: "Draft" | undefined;
  readonly words?: string | undefined;
  /** Where it stands alone, without how it came to be: a row that is the task itself says this. */
  readonly state?: string | undefined;
  readonly namedAsk?: string | undefined;
  readonly detail?: string | undefined;
  readonly button?: RowButton | undefined;
  readonly askToMerge?: StandingWords["askToMerge"];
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

/** The reader's own next move (`readerMove`), said to them after where the change stands. */
export function readerMoveWords(move: ReaderMove, mateName: string, merger = "a merger"): string {
  return changePressWords(move, { mateName, mergerName: merger }).label;
}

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
  change: Pick<ChangeStandingFacts, "next" | "repo">,
  reader: NextReader,
  alreadyNamed?: string,
): string | undefined {
  const { next } = change;
  if (next == null) return undefined;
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

/**
 * The status colour for a compact change line, from the words it says: every surface that lists a
 * change inks its state by this one answer.
 */
export function changeLineTone(row: StandingRow | undefined): ServiceStatusToneId {
  const phrase = row?.phraseKey;
  if (phrase === undefined || phrase === null) return "off";
  if (phrase.startsWith("merged-")) return "ok";
  if (
    phrase.startsWith("accepting-") ||
    phrase === "rebuilding" ||
    phrase.startsWith("merging-") ||
    phrase === "sending-pending"
  )
    return "busy";
  if (
    phrase === "failed" ||
    phrase === "rule-stopped" ||
    phrase.startsWith("not-merged") ||
    phrase === "rebuild-failed" ||
    phrase === "conflict" ||
    phrase === "github-wait-checks" ||
    phrase === "sending-diverged" ||
    phrase === "base-dropped" ||
    phrase.startsWith("blocked-")
  )
    return "attention";
  return "off";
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

/** The same reading as the strip's list, including rows it has no reason to surface. */
export function changeStandingLine(
  change: ChangeStandingFacts &
    Pick<Parameters<typeof changeStatus>[0], "mergedSha" | "release" | "liveIn" | "merge">,
  reader: StandingReader = unnamedStandingReader,
  placement?: ChangePlacement,
): ChangeStandingLine | undefined {
  const row = standingRow(change);
  if (row === undefined) return undefined;
  const status = changeStatus(change, reader, placement);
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
  const said =
    row.phraseKey === "unknown"
      ? "Change status unknown"
      : row.phraseKey === "working"
        ? "Draft"
        : (words?.summary ?? (words?.title === title ? undefined : words?.title));
  return {
    ...row,
    repository: change.repo,
    number: change.number,
    numberLabel: changeNumberLabel(change.number, row),
    title,
    status,
    draftLabel: readerWords.draftLabel,
    words: said,
    state: words?.state ?? said,
    detail: words?.listDetail,
    namedAsk: words?.namedAsk,
    button: canViewChange(row) ? standingButton(row, words) : undefined,
    askToMerge: words?.askToMerge,
  };
}

export function mateStandingRows(
  changes: ReadonlyArray<MateFlowChange>,
  reader: StandingReader,
  surface: "pill" | "strip" = "pill",
  crewmatesFor?: (change: MateFlowChange) => ReadonlyArray<string | undefined> | undefined,
  previews?: ChangePlacement["previews"],
): ReadonlyArray<MateStandingLine> {
  const open = changes.flatMap((change) => {
    if (change.heldBy !== undefined && change.standing?.draft != null) return [];
    const row = standingRow(change);
    return row?.workKind === undefined || (row.tone === "none" && row.phraseKey !== "working")
      ? []
      : [{ change, row, kind: row.workKind }];
  });
  const lines = open.flatMap(({ change, row, kind }) => {
    if (row.phraseKey === null) return [];
    const working = row.phraseKey === "working";
    const crewmates = working ? crewmatesFor?.(change) : undefined;
    const { phraseKey, presses } = row;
    const asks = row.tone === "asks";
    const github = change.pullRequest;
    const link = github !== undefined && isBrowsableUrl(github.url) ? github : undefined;
    const status = changeStatus(change, reader, { previews });
    const waitingVersion = presses.includes("not-now") ? change.acceptedVersion?.number : undefined;
    const readerWords = changeStandingWords(change, row, reader);
    const words = working
      ? standingWords(change, { reader, crewmates: crewmates ?? [] })
      : standingWords(change, { reader, readerWords, github: link, row, surface, status });
    const title =
      status.place === "preview" && status.build !== undefined
        ? previewBuildTitle(change)
        : displayChangeTitle(change);
    const titleOf = (number: number) =>
      reader.relatedChange?.(change.repo, number)?.title ??
      changes.find((other) => other.repo === change.repo && other.number === number)?.title;
    const viewBase = row.basePresses?.find((press) => press.kind === "view-base");
    const said =
      words.namedAsk ??
      words.state ??
      words.summary ??
      (words.title === title ? undefined : words.title);
    const state = said === undefined ? undefined : said.charAt(0).toUpperCase() + said.slice(1);
    const inked = changeLineTone(row);
    const move = readerMove(change, reader.userId);
    const line: MateStandingLine = {
      repository: change.repo,
      number: change.number,
      title,
      kind,
      phraseKey,
      status,
      state,
      tone: inked === "attention" ? "attention" : inked === "busy" ? "busy" : "quiet",
      asks,
      busy: crewmates !== undefined || inked === "busy" || phraseKey.startsWith("sending-"),
      button: standingButton(row, words),
      ...(presses.includes("ask-mate") && change.acceptedVersion !== undefined
        ? {
            askMate: {
              expectedVersion: change.acceptedVersion.number,
              ...changePressWords("ask-mate", { mateName: reader.mateName }),
            },
          }
        : {}),
      ...(waitingVersion === undefined ? {} : { waitingVersion }),
      ...(move === undefined
        ? {}
        : {
            move: readerMoveWords(
              move,
              reader.mateName,
              move === "ask" ? mergeRecipient(change, reader) : undefined,
            ),
          }),
      ...(viewBase === undefined
        ? {}
        : {
            viewBase: {
              number: viewBase.number,
              label: `View ${changeReference(viewBase.number, titleOf)}`,
            },
          }),
      words,
    };
    return [{ line, updatedAt: change.updatedAt }];
  });
  return lines
    .sort(
      (left, right) =>
        Number(right.line.asks) - Number(left.line.asks) ||
        Number(right.line.busy) - Number(left.line.busy) ||
        right.updatedAt.localeCompare(left.updatedAt) ||
        right.line.number - left.line.number ||
        left.line.repository.localeCompare(right.line.repository),
    )
    .map(({ line }) => line);
}

/**
 * What stands on top of a Mate's composer: its changes that ask someone, are on their way, or are in
 * trouble. One change is one row: its title and number, then its status, and its
 * one press (`button`). The heading says how many wait for the reader, including one. Several
 * rows have a heading even when none asks, then one line each (`lines`), the rest behind `more`.
 */
export type MateStandingStrip = {
  /** Its name to a screen reader: the one change and its state, or the heading and its count. */
  readonly title: string;
  /** What heads the list (`waitingHead`), also shown for a single row that asks the reader. */
  readonly heading: WaitingHead | undefined;
  readonly button?: StripButton | undefined;
  readonly sentence?: string | undefined;
  readonly askMate?: MateStandingLine["askMate"];
  readonly viewBase?: MateStandingLine["viewBase"];
  readonly lead: MateStandingLine;
  readonly rows: ReadonlyArray<MateStandingLine>;
  readonly lines: ReadonlyArray<MateStandingLine>;
  readonly more: number;
  readonly asking: ReadonlyArray<MateStandingLine>;
};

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

/** A visible result card takes over the strip's row, except for its Ask Mate offer. */
export function mateStandingRowsOutsideCards(
  rows: ReadonlyArray<MateStandingLine>,
  cardInView: (row: MateStandingLine) => boolean,
): ReadonlyArray<MateStandingLine> {
  return rows.filter((row) => row.askMate !== undefined || !cardInView(row));
}

export function mateStandingStrip(
  rows: ReadonlyArray<MateStandingLine>,
  mateName: string,
  visible = rows,
): MateStandingStrip | undefined {
  const [lead] = visible;
  if (lead === undefined) return undefined;
  const asking = rows.filter((row) => row.asks);
  const heading = waitingHead(rows, mateName);
  if (visible.length === 1 && asking.length <= Number(lead.asks)) {
    const { button, askToMerge } = lead.words;
    const {
      askMate,
      status: { stop },
    } = lead;
    const viewBase = askMate === undefined ? lead.viewBase : undefined;
    const offeredButton = viewBase !== undefined ? "View" : button;
    const resolvedButton =
      offeredButton === null
        ? undefined
        : offeredButton === "Stop" && stop === undefined
          ? "View"
          : offeredButton === "Not now" && lead.waitingVersion === undefined
            ? lead.button
            : (offeredButton ?? lead.button);
    return {
      title: heading.asks ? `${heading.words} · ${lead.status.sentence}` : lead.status.sentence,
      heading: heading.asks ? heading : undefined,
      button: askMate === undefined ? resolvedButton : "Review",
      sentence: resolvedButton === askToMerge?.label ? askToMerge?.sentence : undefined,
      askMate,
      viewBase,
      lead,
      rows: visible,
      lines: [],
      more: 0,
      asking,
    };
  }

  const lines =
    visible.length <= MATE_NEXT_STEP_LINES ? visible : visible.slice(0, MATE_NEXT_STEP_LINES - 1);
  return {
    title: heading.words,
    heading,
    lead,
    rows: visible,
    lines,
    more: visible.length - lines.length,
    asking,
  };
}

export function standingWords(
  change: ChangeStandingFacts,
  context:
    | { readonly reader: StandingReader; readonly crewmates: ReadonlyArray<string | undefined> }
    | {
        readonly reader: StandingReader;
        readonly readerWords: ReturnType<typeof changeStandingWords>;
        readonly github: GitHubLink | undefined;
        readonly row: StandingRow;
        readonly surface?: "pill" | "strip";
        readonly status: ChangeStatus;
      },
): StandingWords {
  const changeTitle = displayChangeTitle(change);
  if ("crewmates" in context) {
    const { crewmates } = context;
    const names = crewmates.filter((name) => name !== undefined).slice(0, 2);
    const more = crewmates.length - names.length;
    const title =
      names.length > 0
        ? `${names.join(", ")}${more > 0 ? ` +${more}` : ""} building`
        : crewmates.length > 0
          ? "Crew building"
          : "Working";
    return {
      title,
      detail: changeTitle,
      summary: title,
    };
  }

  const { reader, readerWords, github, row, surface, status } = context;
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
  const accepting = {
    title: `Putting ${label} on the Preview${thenMerges}`,
    summary: `on its way to the Preview${thenMerges}`,
  };
  const pr = (after?: string): StandingDetail =>
    github === undefined
      ? (after ?? "")
      : { github, ...(after === undefined ? {} : { after: ` · ${after}` }) };

  if (phrase === "ready" && change.standing?.change?.kind === "newer-work") {
    return {
      title: readerWords.newerWork,
      detail: `The change still has ${acceptedVersion}`,
      summary: HAS_NEWER_WORK,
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
      return { title, detail, ...(surface === "strip" ? { summary: title } : {}) };
    }
    case "ready-after-failure":
      return {
        title: "Draft ready",
        detail: `${changeTitle} · changed since it did not pass`,
        summary: "changed since it did not pass",
      };
    case "ready-stopped":
      return {
        title: "Draft ready",
        detail: `${changeTitle} · ${status.short}`,
        summary: "stopped",
      };
    case "ready-could-not-build":
      return {
        title: "Draft ready",
        detail: `${changeTitle} · ${mateName} could not put it on the Preview`,
        summary: "could not go on the Preview",
      };
    case "accepting-already-built":
    case "accepting-building":
    case "accepting-waiting-offline":
    case "accepting-waiting-stage":
    case "accepting-unavailable": {
      const { short } = status;
      return {
        ...accepting,
        detail: short,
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
      const summary =
        phrase === "failed" ? "did not pass on the Preview" : "did not pass on the current main";
      return {
        title: `${label} ${summary}`,
        detail: [failure, notice ?? (health ? `Tell ${mateName} what to change` : "")]
          .filter(Boolean)
          .join(" · "),
        summary,
      };
    }
    case "rule-stopped":
      return {
        title: `Automatic accept stopped for ${label}`,
        detail: change.previewBuild?.state === "failed" ? "It did not pass on the Preview." : "",
        summary: "automatic accept stopped",
        button: "Review",
      };
    case "blocked-base-not-accepted":
      return {
        title: `${label} is built on ${base}, which is not accepted yet`,
        detail: `Accept ${base} first`,
        summary: "built on a draft",
      };
    case "blocked-base-dropped":
    case "base-dropped":
      return {
        title: `${label} is built on ${base}, which was dropped`,
        detail: "",
        summary: "its base was dropped",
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
        summary: `contains ${held}`,
      };
    }
    case "base-first":
      return { title: `Merge ${base} first`, detail: "", summary: `merge ${base} first` };
    case "merge-waits-base":
      return {
        title: `${label} merges when ready`,
        detail: `Waiting for ${base} to merge`,
        summary: `waits for ${base} to merge`,
        button: "Not now",
      };
    case "sending-pending":
      return {
        ...preview,
        detail: "GitHub does not have this version yet",
        summary: "on its way to GitHub",
      };
    case "sending-behind":
      return {
        ...preview,
        detail:
          github === undefined
            ? "GitHub still has the earlier version"
            : { github, after: " still has the earlier version" },
        summary: "GitHub has an earlier version",
      };
    case "sending-diverged":
      return {
        ...preview,
        detail: "The version on GitHub differs",
        summary: "differs from GitHub",
      };
    case "mergeable": {
      const modeKey =
        note === "accepted-by-rule" ? acceptanceMode(authorId, reader.userId) : undefined;
      const mode = modeKey === undefined ? undefined : ACCEPTANCE_MODE_WORDS[modeKey];
      const accepted = mode === undefined ? "" : `${mode} · `;
      const acceptedSuffix = mode === undefined ? "" : ` · ${mode}`;
      const task = taskWords === undefined ? "" : ` · ${taskWords}`;
      const offPreview = onPreview ? undefined : status.previewNote;
      const ready = offPreview === undefined ? "ready to merge" : status.short;
      const summary = `${ready}${acceptedSuffix}${task}`;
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
          summary,
          state: ready,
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
          summary,
          namedAsk,
        };
      }
      if (!mayMerge) {
        return {
          ...preview,
          detail: `${offPreview === undefined ? "" : `${capital(ready)} · `}${accepted}Waits for ${merger}${task}`,
          summary: offPreview === undefined ? `waits for ${merger}${task}` : summary,
          state: offPreview === undefined ? `waits for ${merger}` : ready,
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
        summary,
        state: ready,
      };
    }
    case "github-wait-checks": {
      const failed = change.pullRequest?.checks === "failing";
      const handoff = change.checksGivenUp != null && readerWords.isAuthor;
      return failed
        ? {
            title: `GitHub's checks failed on ${label}`,
            detail: pr(handoff ? `Tell ${mateName} what to change` : undefined),
            summary: "GitHub's checks failed",
            ...(handoff ? { button: "Review" as const } : {}),
          }
        : {
            title: `${label} waits for GitHub's checks`,
            detail: pr(
              change.pullRequest?.checks === "pending"
                ? "required checks running"
                : "required checks have not passed",
            ),
            summary: "waits for GitHub's checks",
          };
    }
    case "github-wait-review":
      return {
        title: `${label} needs a review on GitHub`,
        detail: pr(),
        summary: "needs a review on GitHub",
      };
    case "merge-waits-checks":
    case "merge-waits-review": {
      const statusDetail = capital(status.short);
      return {
        title: `${label} merges when ready`,
        detail: pr(statusDetail),
        statusDetail,
        summary: "merges when ready",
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
        detail: [notMergedReasonWords(phrase), notice].filter(Boolean).join(" · "),
        summary: "was not merged",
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
        summary: "conflicts with main",
        button: asks || (notice !== undefined && presses.includes("review")) ? "Review" : "View",
      };
    }
    case "preview-not-yet": {
      const words = previewNotYetWords(mateName, readerWords.accept);
      return { ...words, summary: words.title, listDetail: words.detail };
    }
    case "newer-work": {
      const time =
        change.acceptedVersion === undefined ? "" : reader.clock(change.acceptedVersion.acceptedAt);
      return {
        ...preview,
        detail: `${newerWorkTitle(change.next, reader)}${time === "" ? "" : ` · you see the version accepted at ${time}`}`,
        summary: HAS_NEWER_WORK,
      };
    }
    case "merging-claimed":
    case "merging-unknown":
      return {
        title: `Merging ${label}`,
        detail: phrase === "merging-unknown" ? "Waiting for GitHub's answer" : "",
        summary: "merging",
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
