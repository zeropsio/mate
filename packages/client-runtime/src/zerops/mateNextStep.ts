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
  type StopBuildPin,
} from "@t3tools/shared/hqChanges";
import type { HqPullRequest } from "@t3tools/shared/hqGithub";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import type { ServiceStatusToneId } from "@t3tools/shared/brand";

import { buildProgress } from "./buildProgress.ts";
import { blockingHolds, changeReference } from "./baseNote.ts";
import { displayChangeTitle, type FlowPullRequest, type MateFlowChange } from "./projectFlow.ts";
import { askMateLabel } from "./changeAct.ts";
import { isBrowsableUrl } from "./mateParts.ts";
import {
  changeNumberLabel,
  notMergedReasonWords,
  standingRow,
  type StandingPhraseKey,
  type StandingRow,
} from "./standingTable.ts";

/** How many of its waiting changes the strip lists, each with its own Review. */
/**
 * How many changes the strip lists before it folds the rest behind "+ n more": five, and then the
 * first four, so the fold never hides one row at the cost of a line of its own.
 */
const MATE_NEXT_STEP_LINES = 5;

/** What heads the things that wait on the reader, on the Board's box and in a conversation. */
export const WAITING_FOR_YOU = "Waiting for you";

type GitHubLink = Pick<HqPullRequest, "number" | "url">;
type StandingDetail = string | { readonly github: GitHubLink; readonly after?: string };
export const ASK_TO_MERGE = "Ask to merge";

type RowButton = "Review" | "View";
type StripButton = RowButton | "Stop" | "Not now" | typeof ASK_TO_MERGE;

interface StandingWords {
  readonly title: string;
  readonly detail: StandingDetail;
  /** The standing's same-line status when a larger surface gives it its own slot. */
  readonly statusDetail?: string;
  readonly mateTold?: boolean;
  readonly summary?: string;
  /**
   * Where it stands alone, where `summary` also says how it came to be: a row that is the task
   * itself (the Board's), or one among several, says this much.
   */
  readonly state?: string;
  /** How it came to be, after where it stands: "accepted by rule · task from GitHub issue #12". */
  readonly origin?: string;
  /**
   * What a row adds after its state: never the change's title, nor what the state already says.
   * Absent: its `detail`.
   */
  readonly facts?: StandingDetail;
  readonly listDetail?: string;
  readonly button?: StripButton | null;
  readonly namedAsk?: string;
  readonly next?: NextMove;
}

/**
 * Who moves next on open work whose next move is not the reader's, as a row in review says it: a
 * Draft ready that its author accepts, an accepted change that a merger merges (the person HQ
 * asked, else its `mergeCandidates`), else nobody named: it waits for a merger.
 */
export interface NextMove {
  /** The person who moves, where HQ names them: a row that already names them says only the move. */
  readonly who?: string | undefined;
  /** The move after `who` ("accepts next"), or all of it where nobody is named. */
  readonly move: string;
}

/** A next move in a row's words: "Karlos accepts next", or "Accepts next" where `named` is Karlos. */
export function nextMoveWords(next: NextMove, named?: string): string {
  const said =
    next.who === undefined || next.who === named ? next.move : `${next.who} ${next.move}`;
  return said.charAt(0).toUpperCase() + said.slice(1);
}

const WAITS_FOR_A_MERGER: NextMove = { move: "waits for a merger" };

export interface MateStandingLine {
  readonly repository: string;
  readonly number: number;
  readonly title: string;
  readonly kind: "draft" | "change";
  readonly phraseKey: StandingPhraseKey;
  /**
   * Where it stands in a few words, as a row says it after the change's number: whom it asks, whose
   * draft it is, else its short state; `undefined` where HQ says nothing more than its title.
   */
  readonly state: string | undefined;
  /** How it came to be, where its one row says so after its state; empty: nothing. */
  readonly origin: string;
  /** What the row adds after its state (`StandingWords.facts`); empty: nothing. */
  readonly facts: StandingDetail;
  /** The ink its state is said in (`changeLineTone`): trouble, on its way, or quiet. */
  readonly tone: "attention" | "busy" | "quiet";
  readonly asks: boolean;
  readonly draftFor?: string;
  readonly busy: boolean;
  readonly button: RowButton;
  readonly github?: GitHubLink;
  readonly stop?: StopBuildPin;
  readonly askMate?: ChangeVersionPin & { readonly label: ReturnType<typeof askMateLabel> };
  readonly waitingVersion?: number;
  readonly viewBase?: { readonly number: number; readonly label: `View ${string}` };
  readonly words: StandingWords;
}

export interface StandingReader {
  readonly mateName: string;
  readonly ownerName?: string | undefined;
  readonly userId?: string | undefined;
  readonly person: (userId: string) => string | undefined;
  readonly clock: (iso: string) => string;
  readonly relatedChange?: (
    repo: string,
    number: number,
  ) => Pick<ChangeStandingFacts, "title" | "authorUserId"> | undefined;
}

type ChangeStandingFacts = Pick<MateFlowChange, "repo" | "number" | "title"> & {
  readonly [
    Field in
      | "standing"
      | "may"
      | "asks"
      | "authorUserId"
      | "pullRequest"
      | "previewBuild"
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
  readonly draftLabel: "Draft" | undefined;
  readonly words?: string | undefined;
  /** Where it stands alone, without how it came to be: a row that is the task itself says this. */
  readonly state?: string | undefined;
  readonly namedAsk?: string | undefined;
  readonly detail?: string | undefined;
  readonly button?: RowButton | undefined;
  /** Who moves next where it is not the reader (`NextMove`); absent: the reader, or nobody said. */
  readonly next?: NextMove | undefined;
}

const unnamedReader: StandingReader = {
  mateName: "Its Mate",
  person: () => undefined,
  clock: (iso) => iso,
};

/** Actor and Draft words shared by the sheet and the compact standing rows. */
export function changeStandingWords(
  change: Pick<ChangeStandingFacts, "authorUserId" | "asks">,
  row: StandingRow | undefined,
  reader: Pick<StandingReader, "userId" | "person">,
  holder?: { readonly mateName: string; readonly working: true | undefined },
) {
  const authorId = change.authorUserId;
  const authorName = authorId == null ? undefined : reader.person(authorId);
  const isAuthor = authorId != null && authorId === reader.userId;
  const authorSubject = isAuthor ? "You" : (authorName ?? "The author");
  const authorInSentence = isAuthor ? "you" : (authorName ?? "the author");
  const accept = change.asks === true ? "Accept" : `${authorName ?? "The author"}'s Accept`;
  return {
    authorName,
    isAuthor,
    authorSubject,
    authorInSentence,
    accept,
    ready: `${accept} puts this version on the Preview.`,
    /** Said beside an Accept press while the chat that holds the Draft works. */
    chatWorking:
      holder?.working === true
        ? `${holder.mateName} is still working in this draft's chat. Accept takes the version shown here; what it pushes later becomes the next version.`
        : undefined,
    // HQ admits the Draft's author to Stop its Accept build.
    stopped: authorId == null ? "It was stopped." : `${authorSubject} stopped it.`,
    draftLabel: row?.workKind === "draft" ? ("Draft" as const) : undefined,
    draftFor:
      row?.workKind === "draft" &&
      row.draft &&
      row.phraseKey !== null &&
      row.phraseKey !== "unknown" &&
      row.phraseKey !== "working" &&
      !row.phraseKey.startsWith("accepting-") &&
      row.presses.length === 0
        ? (authorName ?? "its author")
        : undefined,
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
  reader: StandingReader = unnamedReader,
): ChangeStandingLine | undefined {
  return changeStandingLine({ ...pull, repo: pull.repository }, reader);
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
  change: ChangeStandingFacts,
  reader: StandingReader = unnamedReader,
): ChangeStandingLine | undefined {
  const row = standingRow(change);
  if (row === undefined) return undefined;
  const title = displayChangeTitle(change);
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
        });
  const said =
    row.phraseKey === "unknown"
      ? "Change status unknown"
      : row.phraseKey === "working"
        ? "Draft"
        : (words?.summary ?? (words?.title === title ? undefined : words?.title));
  // A Draft ready that is not the reader's to accept (`draftFor`) is its author's next.
  const next =
    readerWords.draftFor !== undefined && row.phraseKey?.startsWith("ready") === true
      ? readerWords.authorName === undefined
        ? { move: "its author accepts next" }
        : { who: readerWords.authorName, move: "accepts next" }
      : words?.next;
  return {
    ...row,
    repository: change.repo,
    number: change.number,
    numberLabel: changeNumberLabel(change.number, row),
    title,
    draftLabel: readerWords.draftLabel,
    words: said,
    state: words?.state ?? said,
    detail: words?.listDetail,
    namedAsk: words?.namedAsk,
    button: canViewChange(row) ? standingButton(row, words) : undefined,
    ...(next === undefined ? {} : { next }),
  };
}

export function mateStandingRows(
  changes: ReadonlyArray<MateFlowChange>,
  reader: StandingReader,
  surface: "pill" | "strip" = "pill",
  crewmatesFor?: (change: MateFlowChange) => ReadonlyArray<string | undefined> | undefined,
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
    const stop =
      presses.includes("stop") &&
      change.previewBuild?.origin === "accept" &&
      change.revision?.head != null
        ? {
            buildId: change.previewBuild.id,
            expectedHead: change.revision.head,
            expectedText: change.revision.text,
          }
        : undefined;
    const waitingVersion = presses.includes("not-now") ? change.acceptedVersion?.number : undefined;
    const readerWords = changeStandingWords(change, row, reader);
    const words = working
      ? standingWords(change, { crewmates: crewmates ?? [] })
      : standingWords(change, { reader, readerWords, github: link, row, surface });
    const { draftFor } = readerWords;
    const title = displayChangeTitle(change);
    const titleOf = (number: number) =>
      reader.relatedChange?.(change.repo, number)?.title ??
      changes.find((other) => other.repo === change.repo && other.number === number)?.title;
    const viewBase = row.basePresses?.find((press) => press.kind === "view-base");
    const said =
      draftFor === undefined
        ? (words.namedAsk ??
          words.state ??
          words.summary ??
          (words.title === title ? undefined : words.title))
        : `Draft for ${draftFor}`;
    const state = said === undefined ? undefined : said.charAt(0).toUpperCase() + said.slice(1);
    const given = words.facts ?? words.detail;
    const inked = changeLineTone(row);
    const line: MateStandingLine = {
      repository: change.repo,
      number: change.number,
      title,
      kind,
      phraseKey,
      state,
      origin: draftFor === undefined ? (words.origin ?? "") : "",
      // A fact that only repeats the state is not said twice.
      facts: typeof given === "string" && given.toLowerCase() === state?.toLowerCase() ? "" : given,
      tone: inked === "attention" ? "attention" : inked === "busy" ? "busy" : "quiet",
      asks,
      ...(draftFor === undefined ? {} : { draftFor }),
      busy:
        crewmates !== undefined ||
        phraseKey.startsWith("accepting-") ||
        phraseKey.startsWith("sending-") ||
        phraseKey.startsWith("merging-"),
      button: standingButton(row, words),
      ...(link === undefined ? {} : { github: link }),
      ...(stop === undefined ? {} : { stop }),
      ...(presses.includes("ask-mate") && change.acceptedVersion !== undefined
        ? {
            askMate: {
              expectedVersion: change.acceptedVersion.number,
              label: askMateLabel(reader.mateName),
            },
          }
        : {}),
      ...(waitingVersion === undefined ? {} : { waitingVersion }),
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
 * trouble. One change is one row: its title, then its number, state and facts (`facts`), and its
 * one press (`button`). Several are headed (`heading`) by their described Draft count or how
 * many wait for the reader, then listed one line each (`lines`), the rest behind `more`.
 */
export type MateStandingStrip = {
  /** Its name to a screen reader: the one change and its state, or the heading and its count. */
  readonly title: string;
  /** Several changes: what heads them. One change: none, the row says it all. */
  readonly heading:
    | { readonly words: string; readonly count: number; readonly asks: boolean }
    | undefined;
  /** One change: what its row adds after its state, and that its Mate was told where it was. */
  readonly facts: StandingDetail;
  readonly button?: StripButton | undefined;
  readonly askMate?: MateStandingLine["askMate"];
  readonly viewBase?: MateStandingLine["viewBase"];
  readonly lead: MateStandingLine;
  readonly rows: ReadonlyArray<MateStandingLine>;
  readonly lines: ReadonlyArray<MateStandingLine>;
  readonly more: number;
  readonly asking: ReadonlyArray<MateStandingLine>;
  readonly reviewAll: boolean;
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

export function openAcceptedVersionNumber(
  change: Pick<HqNavigationChange, "state" | "acceptedVersion"> | undefined,
): number | undefined {
  return change !== undefined && isActiveChange(change.state)
    ? change.acceptedVersion?.number
    : undefined;
}

/** The base stays pinned even if that change has accepted a version since the lease began. */
export function mateStartingFrom(
  start: ZeropsLeaseStart | undefined,
  hasChange: boolean | undefined,
  change: (
    pin: ChangeStartVersion | number,
  ) => { readonly title: string; readonly acceptedAt?: string | undefined } | undefined,
  clock: StandingReader["clock"],
) {
  if (start === undefined || hasChange !== false) return undefined;
  if (start.base !== undefined) {
    const base = start.base;
    const found = change(base);
    const label = changeReference(base.number, () => found?.title);
    const accepted = found?.acceptedAt === undefined ? "" : `, accepted ${clock(found.acceptedAt)}`;
    return { kind: "base", title: `Starting from ${label}${accepted}.` } as const;
  }
  if (start.without.length > 0) {
    const leftOut = start.without.map((number) =>
      changeReference(number, () => change(number)?.title),
    );
    return {
      kind: "without",
      title: `Starting from main. This work leaves out ${new Intl.ListFormat("en").format(leftOut)}.`,
    } as const;
  }
  return { kind: "main", title: "Starting from main." } as const;
}

export type MateStartingFrom = NonNullable<ReturnType<typeof mateStartingFrom>>;

function previewHealthFailed(build: ChangeStandingFacts["previewBuild"]): boolean {
  return (
    build?.parts?.some((part) => part.outcome === "failed" && part.phase === "health") === true
  );
}

/** Why a change was not merged, as a row's fact: the review's sentence in the line's own case. */
function notMergedFact(phrase: StandingPhraseKey) {
  const words = notMergedReasonWords(phrase)?.replace(/\.$/, "") ?? "";
  return words.startsWith("GitHub") ? words : words.charAt(0).toLowerCase() + words.slice(1);
}

/**
 * Whether a failed Draft says its Mate was told, as HQ records it for every reader: not after a failed
 * health check, where the person is asked to tell it.
 */
export function saysMateTold(
  change: Pick<ChangeStandingFacts, "standing" | "previewBuild">,
): boolean {
  const draft = change.standing?.draft;
  return (
    draft?.kind === "failed" && draft.mateTold === true && !previewHealthFailed(change.previewBuild)
  );
}

export function mateStandingStrip(
  rows: ReadonlyArray<MateStandingLine>,
  mateName: string,
): MateStandingStrip | undefined {
  const [lead] = rows;
  if (lead === undefined) return undefined;
  const asking = rows.filter((row) => row.asks);
  if (rows.length === 1) {
    const { button, mateTold: told } = lead.words;
    const { askMate, facts } = lead;
    const viewBase = askMate === undefined ? lead.viewBase : undefined;
    const offeredButton =
      viewBase !== undefined ? "View" : lead.draftFor === undefined ? button : lead.button;
    const resolvedButton =
      offeredButton === null
        ? undefined
        : offeredButton === "Stop" && lead.stop === undefined
          ? "View"
          : offeredButton === "Not now" && lead.waitingVersion === undefined
            ? lead.button
            : (offeredButton ?? lead.button);
    return {
      title: [lead.title, lead.state].filter((said) => said !== undefined).join(" · "),
      heading: undefined,
      facts:
        told && typeof facts === "string"
          ? [facts, `${mateName} was told`].filter(Boolean).join(" · ")
          : facts,
      button: askMate === undefined ? resolvedButton : "Review",
      askMate,
      viewBase,
      lead,
      rows,
      lines: [],
      more: 0,
      asking,
      reviewAll: false,
    };
  }

  const describedDrafts = rows.every((row) => row.kind === "draft" && row.phraseKey !== "working");
  const heading = describedDrafts
    ? { words: `${mateName}'s drafts`, count: rows.length, asks: asking.length > 0 }
    : asking.length > 0
      ? { words: WAITING_FOR_YOU, count: asking.length, asks: true }
      : { words: `${mateName}'s changes`, count: rows.length, asks: false };
  const lines =
    rows.length <= MATE_NEXT_STEP_LINES ? rows : rows.slice(0, MATE_NEXT_STEP_LINES - 1);
  return {
    title: `${heading.words} · ${String(heading.count)}`,
    heading,
    facts: "",
    lead,
    rows,
    lines,
    more: rows.length - lines.length,
    asking,
    reviewAll: asking.length > 1,
  };
}

const phaseWords = { build: "Build", deploy: "Deploy", health: "Health check" } as const;

function buildFailure(change: Pick<ChangeStandingFacts, "previewBuild">): string {
  const part = change.previewBuild?.parts?.find((result) => result.outcome === "failed");
  if (part === undefined) return "";
  return part.phase === undefined
    ? part.part
    : `${part.part} · ${phaseWords[part.phase].toLowerCase()} failed`;
}

export function standingWords(
  change: ChangeStandingFacts,
  context:
    | { readonly crewmates: ReadonlyArray<string | undefined> }
    | {
        readonly reader: StandingReader;
        readonly readerWords: ReturnType<typeof changeStandingWords>;
        readonly github: GitHubLink | undefined;
        readonly row: StandingRow;
        readonly surface?: "pill" | "strip";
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
    return { title, detail: changeTitle, summary: title, facts: "" };
  }

  const { reader, readerWords, github, row, surface } = context;
  const { phraseKey: phrase, noteKey: note, taskWords, tone, presses } = row;
  const asks = tone === "asks";
  const mayAsk = presses.includes("ask");
  const label = `"${changeTitle}"`;
  const titleOf = (number: number) => reader.relatedChange?.(change.repo, number)?.title;
  const base =
    change.base === undefined ? "its base" : changeReference(change.base.number, titleOf);
  const { mateName } = reader;
  const authorId = change.authorUserId;
  const { authorName: author, authorInSentence } = readerWords;
  const someoneElses = authorId != null && reader.userId !== undefined && !readerWords.isAuthor;
  const named = author === undefined ? "The change" : `${author}'s change`;
  const preview = { title: `${label} is on the Preview`, detail: "" };
  const thenMerges = note === "then-merges" ? " · then it merges" : "";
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
      title: `New work since ${authorInSentence} accepted ${label}`,
      detail: `The change still has the version ${authorInSentence} accepted`,
      summary: "has newer work",
      facts: `the change still has the version ${authorInSentence} accepted`,
    };
  }

  switch (phrase) {
    case "ready":
    case "ready-first-version":
    case "ready-built-while-working": {
      const title = phrase === "ready-first-version" ? "First version ready" : "Draft ready";
      const facts =
        phrase === "ready-built-while-working"
          ? "changes the setup · already on the Preview"
          : phrase === "ready-first-version"
            ? "already on the Preview"
            : "";
      const detail = [changeTitle, facts].filter(Boolean).join(" · ");
      return { title, detail, facts, ...(surface === "strip" ? { summary: title } : {}) };
    }
    case "ready-after-failure":
      return {
        title: "Draft ready",
        detail: `${changeTitle} · changed since it did not pass`,
        summary: "changed since it did not pass",
        facts: "",
      };
    case "ready-stopped":
      return {
        title: "Draft ready",
        detail: `${changeTitle} · ${readerWords.stopped}`,
        summary: "stopped",
        facts: "",
      };
    case "ready-could-not-build":
      return {
        title: "Draft ready",
        detail: `${changeTitle} · ${mateName} could not put it on the Preview`,
        summary: "could not go on the Preview",
        facts: "",
      };
    case "accepting-already-built":
      return {
        ...accepting,
        detail: "Already built · checking that it answers",
        facts: "already built · checking that it answers",
        button: "Stop",
      };
    case "accepting-building": {
      const active = buildProgress(change.previewBuild?.steps).find(
        (step) => step.state === "started",
      );
      const detail = active === undefined ? "" : `${active.part} · ${phaseWords[active.phase]}`;
      const facts =
        active === undefined ? "" : `${active.part} · ${phaseWords[active.phase].toLowerCase()}`;
      return { ...accepting, detail, facts, button: "Stop" };
    }
    case "accepting-waiting-offline":
      return {
        ...accepting,
        detail: `${mateName} is offline`,
        summary: `${mateName} is offline`,
        button: "Stop",
      };
    case "accepting-waiting-stage":
      return {
        ...accepting,
        detail: `Waiting for a stage on ${mateName}`,
        summary: "waits for a stage",
        facts: "",
        button: "Stop",
      };
    case "accepting-unavailable": {
      const standing = change.standing?.draft;
      const time =
        standing?.kind === "accepting" && standing.reason === "unavailable"
          ? reader.clock(standing.retryAt)
          : "";
      return {
        ...accepting,
        detail: `A stage did not answer.${time === "" ? "" : ` ${mateName} tries again at ${time}.`}`,
        summary: "a stage did not answer",
        facts: time === "" ? "" : `${mateName} tries again at ${time}`,
        button: "Stop",
      };
    }
    case "failed": {
      const failure = buildFailure(change);
      const health = previewHealthFailed(change.previewBuild);
      return {
        title: `${label} did not pass on the Preview`,
        detail: [failure, health ? `Tell ${mateName} what to change` : ""]
          .filter(Boolean)
          .join(" · "),
        mateTold: saysMateTold(change),
        summary: "did not pass on the Preview",
      };
    }
    case "rule-stopped":
      return {
        title: `Automatic accept stopped for ${label}`,
        detail: change.previewBuild?.state === "failed" ? "It did not pass on the Preview." : "",
        summary: "automatic accept stopped",
        facts: change.previewBuild?.state === "failed" ? "it did not pass on the Preview" : "",
        button: "Review",
      };
    case "blocked-not-your-mate":
      return {
        title:
          reader.ownerName === undefined
            ? `${mateName}'s draft needs its owner`
            : `${mateName} works with ${reader.ownerName} now`,
        detail: `Only ${reader.ownerName ?? `${mateName}'s owner`} can accept its drafts`,
        summary: "waits for its Mate's owner",
        facts: `only ${reader.ownerName ?? `${mateName}'s owner`} can accept its drafts`,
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
        facts: `built on ${base}`,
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
        facts: "not started from it",
      };
    }
    case "base-first":
      return { title: `Merge ${base} first`, detail: "", summary: `merge ${base} first` };
    case "merge-waits-base":
      return {
        title: `${label} merges when ready`,
        detail: `Waiting for ${base} to merge`,
        summary: `waits for ${base} to merge`,
        facts: "",
        button: "Not now",
      };
    case "sending-pending":
      return {
        ...preview,
        detail: "GitHub does not have this version yet",
        summary: "on its way to GitHub",
        facts: "",
      };
    case "sending-behind":
      return {
        ...preview,
        detail:
          github === undefined
            ? "GitHub still has the earlier version"
            : { github, after: " still has the earlier version" },
        summary: "GitHub has an earlier version",
        facts: pr(),
      };
    case "sending-diverged":
      return {
        ...preview,
        detail: "The version on GitHub differs",
        summary: "differs from GitHub",
        facts: "",
      };
    case "mergeable": {
      const acceptedByRule = note === "accepted-by-rule";
      const accepted = acceptedByRule ? "Accepted by rule · " : "";
      const acceptedSuffix = acceptedByRule ? " · accepted by rule" : "";
      const task = taskWords === undefined ? "" : ` · ${taskWords}`;
      const summary = `ready to merge${acceptedSuffix}${task}`;
      const origin = [acceptedByRule ? "accepted by rule" : "", taskWords ?? ""]
        .filter(Boolean)
        .join(" · ");
      const titleDetail = `${changeTitle}${acceptedSuffix}${task}`;
      const recipient = change.asked?.userId;
      const mayMerge = presses.includes("merge");
      const candidates = change.mergeCandidates ?? [];
      const waitingOn = recipient ?? (candidates.length === 1 ? candidates[0] : undefined);
      const waitingOnName = waitingOn === undefined ? undefined : reader.person(waitingOn);
      if ((mayAsk && recipient === undefined) || (!mayMerge && someoneElses)) {
        const names = (recipient === undefined ? candidates : [recipient]).map(reader.person);
        const named = names.length > 0 && names.every((name) => name !== undefined);
        const people = named
          ? new Intl.ListFormat("en", { type: "disjunction" }).format(names)
          : "a merger";
        return {
          ...preview,
          detail: `${acceptedByRule ? "Accepted by rule" : "It is a change now"} · ${people} can merge it${task}`,
          summary,
          state: "ready to merge",
          origin,
          facts: `${people} can merge it`,
          button: mayAsk && recipient === undefined ? ASK_TO_MERGE : "View",
          next: named ? { who: people, move: "can merge it" } : WAITS_FOR_A_MERGER,
        };
      }
      if (recipient !== undefined && recipient === reader.userId && asks) {
        const namedAsk =
          author === undefined ? "You were asked to merge" : `${author} asks you to merge`;
        return {
          title: `${namedAsk} ${label}`,
          detail: titleDetail,
          summary,
          facts: origin,
          namedAsk,
        };
      }
      if (!mayMerge) {
        const merger = waitingOnName ?? "a merger";
        return {
          ...preview,
          detail: `${accepted}Waits for ${merger}${task}`,
          summary: `waits for ${merger}${task}`,
          state: `waits for ${merger}`,
          origin: taskWords ?? "",
          facts: acceptedByRule ? "accepted by rule" : "",
          button: "View",
          next:
            waitingOnName === undefined
              ? WAITS_FOR_A_MERGER
              : { who: waitingOnName, move: "can merge it" },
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
          ? titleDetail
          : github === undefined
            ? `${accepted}On the Preview${task}`
            : pr(`${accepted}${checkWords}${task}`),
        summary,
        state: "ready to merge",
        origin,
        // The row says ready to merge, by which rule and for which task, and adds GitHub's.
        facts: someoneElses || github === undefined ? "" : pr(checkWords),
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
      const checksRunning = change.pullRequest?.checks === "pending";
      const statusDetail =
        phrase === "merge-waits-review"
          ? "Waiting for a GitHub review"
          : checksRunning
            ? "Checks running"
            : "Waiting for GitHub checks";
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
        detail: notMergedReasonWords(phrase) ?? "",
        summary: "was not merged",
        facts: notMergedFact(phrase),
        button: "Review",
      };
    case "conflict": {
      const files = change.conflictPaths?.length;
      const count =
        files === undefined || files === 0
          ? ""
          : `${String(files)} ${files === 1 ? "file" : "files"}`;
      const standing = change.standing?.change;
      const told = standing?.kind === "conflict" && standing.mateAsked === true;
      return {
        title: `${label} conflicts with main`,
        detail: [count, told ? `${mateName} was told` : ""].filter(Boolean).join(" · "),
        summary: "conflicts with main",
        button: asks ? "Review" : "View",
      };
    }
    case "preview-not-yet": {
      const words = previewNotYetWords(mateName, readerWords.accept);
      return { ...words, summary: words.title, facts: "", listDetail: words.detail };
    }
    case "rebuild-failed":
      return {
        title: `${label} did not pass on the current main`,
        detail: buildFailure(change),
        summary: "did not pass on the current main",
      };
    case "newer-work": {
      const time =
        change.acceptedVersion === undefined ? "" : reader.clock(change.acceptedVersion.acceptedAt);
      return {
        ...preview,
        detail: `${author ?? "Its author"} has newer work${time === "" ? "" : ` · you see the version accepted at ${time}`}`,
        summary: "has newer work",
        facts: time === "" ? "" : `you see the version accepted at ${time}`,
      };
    }
    case "merging-claimed":
    case "merging-unknown":
      return {
        title: `Merging ${label}`,
        detail: phrase === "merging-unknown" ? "Waiting for GitHub's answer" : "",
        summary: "merging",
        facts: phrase === "merging-unknown" ? "waiting for GitHub's answer" : "",
        button: null,
      };
    case "merged-in-mate":
      return { title: note === "merged-by-rule" ? "Merged by rule" : "Merged", detail: "" };
    case "merged-on-github":
      return {
        title: note === "merged-by-rule" ? "Merged by rule on GitHub" : "Merged on GitHub",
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
