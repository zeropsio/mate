/** Words and action targets for the web's Needs you rows. */
import { countWords, listWords, oneOrMany } from "@t3tools/shared/listWords";
import { mateStartQuestion } from "@t3tools/client-runtime/zerops";
import {
  crewNeedAct,
  crewPossessive,
  crewShowOnDevAsk,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type { NeedsYouItem, NeedsYouPerson, NeedsYouStand } from "@t3tools/client-runtime/data";
import type { MateMarkState, MateShapeId, MateTintId } from "@t3tools/shared/brand";
import type { ThreadStatusKind } from "@t3tools/shared/threadStatus";
import {
  NEED_WORDS,
  NEEDS_YOU_WORD,
  WORK_PRESS_WORDS,
  showsWorkNumber,
  WORK_PHASE,
  type WorkStop,
} from "@t3tools/client-runtime/zerops/phaseWords";
import {
  sameHold,
  sharedHold,
  workAskPress,
  workNeedPhrase,
  workNeedWord,
  type SharedHold,
} from "@t3tools/client-runtime/zerops/work/workStep";
import type { HqWorkAsk } from "@t3tools/shared/hqWork";
import { organizationKeyRefused } from "@t3tools/shared/openCodeKeyProviders";
import { needsSignIn } from "@t3tools/client-runtime/zerops/signInWords";

/** A Mate's question on a Board task the viewer answers: the task, and which question (`at`, HQ's `askedAt`). */
export interface TaskAnswer {
  readonly appId: string;
  readonly taskId: string;
  readonly at: string;
}

/** A Board task that waits on the viewer, with its application's name. */
export interface BoardWait extends TaskAnswer {
  readonly appName: string;
  readonly title: string;
}

/**
 * What waits in a Mate's own conversation: its plan, its question, its stop, its change, its sign-in,
 * its reply to a task the viewer took, which HQ asks them to mark done (`mark-done`), or a task
 * somebody put for it on the Board, which HQ asks its owner to take (`take`).
 */
export type WaitingKind =
  | "plan"
  | "question"
  | "failed"
  | "change"
  | "sign-in"
  | "replied"
  | "given";

/**
 * A task somebody put on the Board for the viewer's own Mate: who put it, and the task the one
 * press takes into that Mate.
 */
export interface WaitingGiven {
  readonly appId: string;
  readonly taskId: string;
  readonly title: string;
  /** Who put it; absent where the member list does not hold them. */
  readonly by?: NeedsYouPerson | undefined;
  /** The Mate is stopped: the task taken into it waits until it starts. */
  readonly stopped?: true | undefined;
  /** The Mate's agent needs the viewer's sign-in first: its press is Sign in. */
  readonly signIn?: true | undefined;
}

/** A Mate's change that waits for the viewer's review: the review's own target. */
export interface WaitingChange {
  readonly groupId: string;
  /** Its project's name. */
  readonly appName: string;
  /** The repository its shared hold is about (`changeHoldRepo`), where its record is read. */
  readonly repository?: string | undefined;
  readonly number: number;
  readonly title: string;
  /** The current Work title and standing as the Mate's row says them. */
  readonly line?: string | undefined;
  /** What HQ's Work ask needs of the person on it (`workNeedWord`). */
  readonly need?: HqWorkAsk["kind"] | undefined;
  /** Who asked the person for it by name, as the author of a change asks one merger. */
  readonly askedBy?: NeedsYouPerson | undefined;
  /** Its ask would wake its Mate, which needs the person's sign-in first: they Sign in. */
  readonly signIn?: true | undefined;
  /**
   * Two or more of its Mate's changes the person reviews themselves, in the order reviewing them
   * together goes through (`reviewQueueOrder`): its Review steps through every one.
   */
  readonly queue?: ReadonlyArray<{ readonly number: number }> | undefined;
}

interface WaitingReviewCounts {
  readonly drafts: number;
  readonly changes: number;
}

export interface WaitingMate {
  readonly projectId: string;
  readonly name: string;
  readonly tint: MateTintId;
  /** The shape its person picked, else its tint's own (`mateShapeOf`). */
  readonly shape: MateShapeId;
  readonly face: MateMarkState;
  readonly kind: WaitingKind;
  /** Its words for it: the question, the plan, its stopped line, the change's title, the sign-in. */
  readonly text?: string | undefined;
  /** The raw error its run broke off on, for the fix request it sends; never shown as its line. */
  readonly error?: string | undefined;
  readonly startQuestion?: true;
  /** What its sign-in needs: its first, while it is set up, or again, its agent's sign-in gone. */
  readonly signInNeed?: Extract<NeedsYouItem, { readonly kind: "sign-in" }>["need"] | undefined;
  /** The project it works on, where it works on one. */
  readonly appName?: string | undefined;
  /** The Drafts and accepted changes waiting for the viewer's review. */
  readonly reviewCounts?: WaitingReviewCounts | undefined;
  /** Where its conversation is, for the list to answer it in place. */
  readonly environmentId?: string | undefined;
  readonly threadId?: string | undefined;
  /** Its change waiting for review, where that is what waits. */
  readonly change?: WaitingChange | undefined;
  /** When its conversation last moved (`ZeropsAgentActivity.at`): a new ask is a new revision. */
  readonly at?: string | undefined;
  /** The task given to it, where that is what waits. */
  readonly given?: WaitingGiven | undefined;
  /**
   * What it is on (`ZeropsAgentActivity.subject`): the task its plan or question is about, which
   * names the row where its own words are what it said, not what is asked.
   */
  readonly subject?: string | undefined;
  /** Its last words (`ZeropsAgentActivity.snippet`): the reply a `replied` wait opens to. */
  readonly reply?: string | undefined;
  /** The Board's task a `replied` wait is about, which its Mark done marks. */
  readonly boardTask?: { readonly appId: string; readonly taskId: string } | undefined;
}

/** A release the viewer pressed that did not reach production: it asks them to release again. */
export interface WaitingRelease {
  readonly groupId: string;
  readonly name: string;
  /** The version that failed. */
  readonly tag: string;
}

/** Merged work people asked the viewer to put live: one release carries it all. */
export interface WaitingReleaseAsk {
  readonly groupId: string;
  /** Its project's name. */
  readonly name: string;
  readonly by: ReadonlyArray<NeedsYouPerson>;
  /** How many merged changes they want live. */
  readonly count: number;
  /** The change's title, where they ask for one alone. */
  readonly title?: string | undefined;
}

/** Who on a Mate's crew needs the viewer, as its face shows it. */
interface WaitingCrewmate {
  readonly handle: string;
  readonly name: string;
  readonly tint: MateTintId;
  readonly shape: MateShapeId;
  /** Its chat, where what it asks stands; `null` before its first turn. */
  readonly threadId: string | null;
}

/**
 * What a crewmate of the viewer's own Mate needs from them, as the crew's digest says it: a row of
 * the crew's own *Needs you* list (its kind, an open vocabulary: `question`, `plan`,
 * `conflict`…), its chat asking with no such row, or a finished task for the viewer to review and
 * add to the Mate's code.
 */
export type WaitingCrewNeed =
  | {
      readonly kind: "row";
      readonly rowId: string;
      readonly row: string;
      /** The crew the row is of and the dev service it is about, where the Mate names them. */
      readonly crewId?: string | undefined;
      readonly host?: string | undefined;
    }
  | { readonly kind: "chat"; readonly turnId?: string }
  | { readonly kind: "ready"; readonly taskId: string };

/** A crew's Needs-you item (`needsYou`'s), as far as what it needs reads it. */
type CrewNeedsYouItem = { readonly sourceKey: string } & (
  | {
      readonly need: "attention";
      readonly code: string;
      readonly crewId?: string | undefined;
      readonly host?: string | undefined;
    }
  | { readonly need: "chat"; readonly turnId: string | undefined }
  | { readonly need: "ready" }
);

/** What a crew's Needs-you item needs of the viewer, as its row and its notice read it. */
export function crewWaitingNeed(item: CrewNeedsYouItem): WaitingCrewNeed {
  switch (item.need) {
    case "attention":
      return {
        kind: "row",
        rowId: item.sourceKey,
        row: item.code,
        ...(item.crewId === undefined ? {} : { crewId: item.crewId }),
        ...(item.host === undefined ? {} : { host: item.host }),
      };
    case "ready":
      return { kind: "ready", taskId: item.sourceKey };
    case "chat":
      return { kind: "chat", ...(item.turnId === undefined ? {} : { turnId: item.turnId }) };
  }
}

export interface WaitingCrew {
  /** The Mate whose crew it is. */
  readonly projectId: string;
  readonly mateName: string;
  readonly environmentId?: string | undefined;
  readonly crewmate: WaitingCrewmate;
  readonly need: WaitingCrewNeed;
  /** The work it waits on, by its title, where the Mate names it: a piece, or the lead's task. */
  readonly title?: string | undefined;
}

/** An automated Mate's task that waits for a person's answer (HQ's `task.waiting`). */
export interface WaitingTask {
  readonly projectId: string;
  readonly name: string;
  readonly tint: MateTintId;
  readonly shape: MateShapeId;
  readonly environmentId?: string | undefined;
  readonly taskId: string;
  readonly title: string;
  /** Where it came from, where its question was asked; none for a schedule's. */
  readonly url: string | null;
  /** When it last asked (`HqNavigationMateTask.askedAt`): a new question is a new revision. */
  readonly askedAt?: string | undefined;
  /**
   * The viewer put it on the Board from a chat: they answer it on their own card there (or on the
   * Board), not in the pool Mate's conversation.
   */
  readonly put?: true | undefined;
}

/**
 * Where the waiting work stands, as Needs you carries it (`NeedsYouStand`); none for a chat. `since`:
 * when it began asking, where that is known (HQ's ask, a Mate's question).
 */
export type WaitingItem = {
  readonly stand?: NeedsYouStand | undefined;
  readonly since?: string | undefined;
} & (
  | { readonly kind: WaitingKind; readonly key: string; readonly mate: WaitingMate }
  | { readonly kind: "crew"; readonly key: string; readonly crew: WaitingCrew }
  | { readonly kind: "task"; readonly key: string; readonly task: WaitingTask }
  | { readonly kind: "work"; readonly key: string; readonly change: WaitingChange }
  /**
   * A task the viewer put on a Board whose automated Mate asks them, as HQ's `answer` ask says it,
   * where no Mate row of theirs carries it: answered on the Board.
   */
  | { readonly kind: "asked"; readonly key: string; readonly board: BoardWait }
  /**
   * A held task the viewer put whose need broke (HQ's `broken-need` ask): it waits on them to drop that need
   * or stop it, on the Board.
   */
  | {
      readonly kind: "held";
      readonly key: string;
      readonly board: BoardWait;
      /** What HQ asks of the person on it (`workNeedWord`): a need that broke, a retry. */
      readonly need: HqWorkAsk["kind"];
    }
  | { readonly kind: "release"; readonly key: string; readonly release: WaitingRelease }
  | { readonly kind: "release-asked"; readonly key: string; readonly asked: WaitingReleaseAsk }
);

/** What waits in a Mate's own conversation: its plan, question, error, changes or sign-in. */
export type WaitingMateItem = Extract<WaitingItem, { readonly mate: WaitingMate }>;

export function isMateWait(item: WaitingItem): item is WaitingMateItem {
  return "mate" in item;
}

/** The Mate an item is about; none for a release or a Board's task. */
export function waitingProjectId(item: WaitingItem): string | undefined {
  switch (item.kind) {
    case "release":
    case "release-asked":
    case "work":
    case "asked":
    case "held":
      return undefined;
    case "crew":
      return item.crew.projectId;
    case "task":
      return item.task.projectId;
    default:
      return item.mate.projectId;
  }
}

/** The Needs you row drawn for an owner's conversation question. */
export function waitingKindOf(kind: ThreadStatusKind | undefined): "failed" | "plan" | "question" {
  if (kind === "failed") return "failed";
  return kind === "planReady" ? "plan" : "question";
}

/** The words for Drafts and accepted changes in an existing review wait. */
export function reviewWork(counts: WaitingReviewCounts | undefined): {
  readonly words: string;
  readonly single: boolean;
} {
  const { drafts, changes } = counts ?? { drafts: 0, changes: 1 };
  if (drafts + changes === 1) {
    return { words: oneOrMany(drafts, "draft", "change"), single: true };
  }
  const parts = [];
  if (drafts > 0) parts.push(`${String(drafts)} ${oneOrMany(drafts, "draft", "drafts")}`);
  if (changes > 0) parts.push(`${String(changes)} ${oneOrMany(changes, "change", "changes")}`);
  return { words: listWords(parts), single: false };
}

/** What waits, in its leading words: the menu's line, a card's and a page's say these first. */
export function waitingPhrase(item: WaitingItem): string {
  if (item.kind === "release") return `Release ${item.release.name} again`;
  if (item.kind === "release-asked") return workNeedPhrase("release", item.asked.name);
  if (item.kind === "task") return `Answer ${item.task.name}`;
  if (item.kind === "asked") return `Answer ${crewPossessive(item.board.appName)} task`;
  if (item.kind === "held")
    return workNeedPhrase(item.need, `${crewPossessive(item.board.appName)} task`);
  if (item.kind === "work") return changeNeedPhrase(item, item.change.title);
  if (item.kind === "crew") return crewNeedAct(item.crew.crewmate.name, item.crew.need).phrase;
  const { name } = item.mate;
  switch (item.kind) {
    case "plan":
      return `Accept ${name}'s plan`;
    case "change": {
      const work = mateWorkWords(item.mate);
      // Several Drafts and changes each need their own act: the line counts them, each row says it.
      return work.single ? changeNeedPhrase(item, work.whose) : work.whose;
    }
    case "failed":
      return stoppedByKey(item.mate) ? `See why ${name} stopped` : `Help ${name}`;
    case "question":
      return (
        mateStartQuestion(item.mate.startQuestion === true ? "start" : undefined, false, name)
          ?.title ?? `Answer ${name}`
      );
    case "sign-in":
      return `Sign ${name} in`;
    case "replied":
      return `${name} replied`;
    case "given":
      return item.mate.given?.signIn === true ? `Sign ${name} in` : `Take ${name}'s task`;
  }
}

/**
 * A Mate stopped because the organization's API key was refused: asking it to fix that would only be
 * refused again. Its press opens its conversation, which says who replaces the key, and where.
 */
export const stoppedByKey = ({ kind, error }: Pick<WaitingMate, "kind" | "error">): boolean =>
  kind === "failed" && organizationKeyRefused(error);

/** A Mate's changes in words, whose they are: "Raya's draft", "2 drafts from Raya". */
export function mateWorkWords({ name, reviewCounts }: WaitingMate): {
  readonly words: string;
  readonly single: boolean;
  readonly whose: string;
} {
  const work = reviewWork(reviewCounts);
  return {
    ...work,
    whose: work.single ? `${name}'s ${work.words}` : `${work.words} from ${name}`,
  };
}

/** Who gave a Mate a task, and what: "Karlos gave Nova a task: Fix the docs header". */
export function givenWords(name: string, given: WaitingGiven | undefined): string {
  const who = given?.by?.called ?? "Somebody";
  return given === undefined
    ? `${name} was given a task`
    : `${who} gave ${name} a task: ${given.title}`;
}

/** Who asks for a release, and of what: "Kim asks you to release: Gift cards at checkout". */
export function releaseAskWords({ by, count, title }: WaitingReleaseAsk): string {
  const who = by.length === 0 ? "Somebody" : listWords(by.map(({ called }) => called));
  const asks = `${who} ${oneOrMany(Math.max(by.length, 1), "asks", "ask")} you to release`;
  if (title !== undefined) return `${asks}: ${title}`;
  return count === 0 ? asks : `${asks} ${countWords(count, "change")}`;
}

/** The change an item waits on: a change without a Mate, or a Mate's. */
const changeOf = (item: WaitingItem): WaitingChange | undefined =>
  item.kind === "work" ? item.change : isMateWait(item) ? item.mate.change : undefined;

/** The press a change waits for: Sign in where its Mate needs one first, else its ask's. */
const changeNeedWord = (change: WaitingChange | undefined): string =>
  change?.signIn === true ? NEED_WORDS.signIn : workNeedWord(change?.need ?? "accept");

/** The act a change waits for, said on the work it waits for (`workNeedPhrase`). */
export function changeNeedPhrase(item: WaitingItem, what: string): string {
  return workNeedPhrase(changeOf(item)?.need ?? "accept", what);
}

/** How many Mates to sign in again stand open under their line; more all fold behind it. */
const SIGN_INS_SHOWN = 3;

/**
 * One press Needs you owes, as its row: one thing that waits, or the changes of a project one
 * press frees together (`SharedHold`), said once and counted, opening to the changes it holds.
 */
export type NeedsYouEntry =
  | ({ readonly kind: "one"; readonly key: string } & NeedsYouListRow)
  | {
      readonly kind: "hold";
      readonly key: string;
      readonly hold: SharedHold;
      /** The project whose changes it holds, and its name. */
      readonly groupId: string;
      readonly appName: string;
      /** What it holds, counted, and where: "4 changes wait · Plant shop". */
      readonly title: string;
      /** The press that frees them all (`workNeedWord`). */
      readonly word: string;
      /** The act, said on what it frees, where a line leads with it. */
      readonly phrase: string;
      /** The changes it holds, in the list's order, none saying its word again. */
      readonly items: ReadonlyArray<NeedsYouListRow>;
    };

/** A thing that waits, and its row as the list draws it where it stands. */
export interface NeedsYouListRow {
  readonly item: WaitingItem;
  readonly row: NeedsYouRow;
}

/**
 * Needs you as its list draws it, from what waits in its order (`useViewerWaits`): the work rows
 * first, in that order, where the changes one press frees together stand as one row in the place
 * of the first; then every Mate whose coding agent needs them to sign in again, under one line
 * that says it once, the first few shown and the rest folded. A Mate's first sign-in, while it is
 * set up, is work in hand: it stays among the work rows.
 */
export interface NeedsYouList {
  readonly work: ReadonlyArray<NeedsYouEntry>;
  /** Each says only its Mate and its project, and its own press. */
  readonly signIns: {
    readonly shown: ReadonlyArray<NeedsYouListRow>;
    readonly folded: ReadonlyArray<NeedsYouListRow>;
  };
  /** The presses the person owes: a row's changes freed by one press count one, each sign-in one. */
  readonly count: number;
}

/** A Mate whose coding agent needs the viewer to sign it in again: a chore, never work in hand. */
export const isSignInAgain = (item: WaitingItem): item is WaitingMateItem =>
  item.kind === "sign-in" && item.mate.signInNeed === "sign-in-again";

/** A hold's press beside its cause, which already says GitHub: the act alone. */
const HOLD_PRESSES: Partial<Record<HqWorkAsk["kind"], string>> = {
  reconnect: "Reconnect",
  disconnect: "Disconnect",
};

/** The asks a lost connection makes: one press frees what it holds. */
const CONNECTION_ASKS: ReadonlySet<HqWorkAsk["kind"]> = new Set([
  "reconnect",
  "disconnect",
  "unarchive",
]);

/** Who asked the viewer for it by name; none where a Mate asks, or nobody by name. */
export function waitAskers(item: WaitingItem): ReadonlyArray<NeedsYouPerson> {
  if (item.kind === "release-asked") return item.asked.by;
  const by =
    item.kind === "work"
      ? item.change.askedBy
      : isMateWait(item)
        ? (item.mate.given?.by ?? item.mate.change?.askedBy)
        : undefined;
  return by === undefined ? [] : [by];
}

/** A change somebody asked the viewer for by name: "Kim asks you to merge: Gift cards". */
export const askedWords = (by: NeedsYouPerson, change: WaitingChange): string =>
  `${by.called} asks you to ${workNeedWord(change.need ?? "merge").toLowerCase()}: ${change.title}`;

/**
 * How soon an entry needs the viewer: a release of theirs that failed; then whoever cannot go on
 * without them, GitHub's lost connection among them (it holds every change of its project); then
 * what somebody asks of them by name; then finished work to check.
 */
function waitRank(entry: NeedsYouEntry): number {
  if (entry.kind === "hold") return 1;
  const { item } = entry;
  const need = changeOf(item)?.need;
  if (need !== undefined && CONNECTION_ASKS.has(need)) return 1;
  switch (item.kind) {
    case "release":
      return 0;
    case "question":
    case "plan":
    case "failed":
    case "sign-in":
    case "task":
    case "asked":
      return 1;
    case "crew":
      return item.crew.need.kind === "ready" ? 3 : 1;
    case "given":
    case "release-asked":
      return 2;
    case "held":
      return item.need === "approve" ? 2 : 1;
    case "replied":
      return 3;
    case "change":
    case "work":
      return waitAskers(item).length > 0 ? 2 : 3;
  }
}

/** When an entry began asking, newest the greatest; one that asks now (no time told) newest of all. */
function askedAt(entry: NeedsYouEntry): number {
  const since =
    entry.kind === "hold"
      ? entry.items.map(({ item }) => item.since).find((at) => at !== undefined)
      : entry.item.since;
  const at = since === undefined ? Number.NaN : Date.parse(since);
  return Number.isNaN(at) ? Number.POSITIVE_INFINITY : at;
}

/** `NeedsYouList`, from what waits in its order. */
export function needsYouList(items: ReadonlyArray<WaitingItem>): NeedsYouList {
  // The changes of one project held alike (`sameHold`): one press frees them all, whatever stop
  // each stands at, so the project's one hold is one row however much of its Work is read.
  const groups: Array<{
    readonly change: WaitingChange;
    readonly hold: SharedHold;
    readonly items: Array<WaitingItem>;
  }> = [];
  const groupOf = new Map<WaitingItem, (typeof groups)[number]>();
  for (const item of items) {
    const change = changeOf(item);
    const hold =
      change?.need === undefined || change.repository === undefined
        ? undefined
        : sharedHold(change.need, change.repository);
    if (change === undefined || hold === undefined) continue;
    const found = groups.find(
      (group) => group.change.groupId === change.groupId && sameHold(group.hold, hold),
    );
    const group = found ?? { change, hold, items: [] };
    if (found === undefined) groups.push(group);
    group.items.push(item);
    groupOf.set(item, group);
  }
  const work: Array<NeedsYouEntry> = [];
  const placed = new Set<object>();
  const signIns: Array<NeedsYouListRow> = [];
  for (const item of items) {
    if (isSignInAgain(item)) {
      signIns.push({ item, row: needsYouRow(item) });
      continue;
    }
    const group = groupOf.get(item);
    if (group === undefined || group.items.length < 2) {
      work.push({ kind: "one", key: item.key, item, row: needsYouRow(item) });
      continue;
    }
    if (placed.has(group)) continue;
    placed.add(group);
    const { hold, change } = group;
    const counted = `${String(group.items.length)} changes`;
    work.push({
      kind: "hold",
      key: JSON.stringify([change.groupId, hold.need, hold.repo]),
      hold,
      groupId: change.groupId,
      appName: change.appName,
      title: `${counted} wait · ${change.appName}`,
      word: HOLD_PRESSES[hold.need] ?? workNeedWord(hold.need),
      phrase: workNeedPhrase(hold.need, `${counted} of ${change.appName}`),
      items: group.items.map((held) => ({ item: held, row: { ...needsYouRow(held), word: null } })),
    });
  }
  // The most urgent first (`waitRank`), newest first inside each, the list's order kept on a tie.
  const ordered = work
    .map((entry, at) => ({ entry, at, rank: waitRank(entry), since: askedAt(entry) }))
    .toSorted((a, b) => a.rank - b.rank || b.since - a.since || a.at - b.at)
    .map(({ entry }) => entry);
  return {
    work: ordered,
    signIns:
      signIns.length > SIGN_INS_SHOWN
        ? { shown: [], folded: signIns }
        : { shown: signIns, folded: [] },
    count: work.length + signIns.length,
  };
}

/**
 * What a bare count of the waiting things says it counts — its accessible name, and the line its
 * tooltip carries under its name (`NEEDS_YOU_WORD`): the first two presses in the list's order and
 * how many more — so a number never stands without its noun.
 */
export function waitingCountWords(
  list: NeedsYouList,
  count: number,
): {
  readonly label: string;
  readonly line: string;
} {
  const first = [
    ...list.work
      .slice(0, 2)
      .map((entry) => (entry.kind === "hold" ? entry.phrase : waitingPhrase(entry.item))),
    ...list.signIns.shown.map(({ item }) => waitingPhrase(item)),
  ].slice(0, 2);
  const words = first.join(" · ");
  const more = list.count - first.length;
  return {
    label: `${NEEDS_YOU_WORD}, ${String(count)}: ${words}${more > 0 ? `, ${String(more)} more` : ""}`,
    line: `${words}${more > 0 ? ` · ${String(more)} more` : ""}`,
  };
}

/** Where a Needs-you row goes: the conversation it waits in, the Board, the crew, its sheet. */
export type NeedsYouOpens = "conversation" | "board" | "crew" | "change" | "release";

/**
 * A Needs-you row's change, as its lead: its number in its phase's own ink or the failure ink; the
 * row's word says what it needs of the reader.
 */
interface NeedsYouMark {
  readonly phase: WorkStop;
  readonly number?: number | undefined;
  readonly tone: "own" | "failed";
}

/**
 * One row of Needs you, as the list draws it after its lead (who asks: a face, or the change's
 * number): the ask in its own words, where it is under it, the one act it needs (`NEED_WORDS`) as
 * its press, and where that press goes.
 */
export interface NeedsYouRow {
  /** The ask in its own words, never its act: the press says that. */
  readonly title: string;
  /** Where it is, on the line under its title: its project, and the Mate it is with. */
  readonly place?: string | undefined;
  readonly mark: NeedsYouMark | null;
  /** None where the row that holds it says it for all it holds. */
  readonly word: string | null;
  readonly opens: NeedsYouOpens;
}

const markOf = (stand: NeedsYouStand | undefined, number?: number): NeedsYouMark | null => {
  if (stand === undefined) return null;
  const phase = WORK_PHASE[stand.state];
  if (phase === null) return null;
  return {
    phase,
    number: showsWorkNumber(phase) ? (stand.number ?? number) : undefined,
    tone: stand.failed === true ? "failed" : "own",
  };
};

/** Where a row's ask is, on its second line: the parts known, in order, once each. */
const placeOf = (...parts: ReadonlyArray<string | undefined>): string | undefined => {
  const known = [
    ...new Set(parts.filter((part): part is string => part !== undefined && part !== "")),
  ];
  return known.length === 0 ? undefined : known.join(" · ");
};

/**
 * What a crewmate asks, in its own words and without the act its press says: whose plan or work,
 * on which piece, its question where its crew's feed carries it ("Pax asks: …"), or that it asks
 * or needs help.
 */
export function crewAskWords(
  name: string,
  need: WaitingCrewNeed,
  title: string | undefined,
  question?: string | undefined,
): string {
  const on = (words: string, joiner: string) =>
    title === undefined ? words : `${words} ${joiner} “${title}”`;
  if (need.kind === "row" && need.row === "question" && question !== undefined)
    return `${name} asks: ${question}`;
  if (need.kind === "ready") return on(`${crewPossessive(name)} work`, "on");
  if (need.kind === "chat") return on(`${name} asks you`, "about");
  switch (need.row) {
    case "plan":
      return on(`${crewPossessive(name)} plan`, "for");
    case "ready-to-land":
      return on(`${crewPossessive(name)} work`, "on");
    case "question":
      return on(`${name} asks you`, "about");
    case "show-on-dev":
      return crewShowOnDevAsk(name);
    case "nothing-planned":
      return on(`${name} planned nothing`, "for");
    case "stands-still":
      return on(`Nobody works for ${name}`, "on");
    case "finish-left":
      return on(`${name} couldn't finish`, "on");
    // The digest names no agent or time: the Crew tab's row says them, with its switch.
    case "usage-limit":
      return on(`${name} can't go on: its agent's plan is used up`, "on");
    default:
      return on(`${name} needs help`, "with");
  }
}

/**
 * A Needs-you item as its row says it (`NeedsYouRow`), with what its row reads while drawn: `broke`,
 * a held task's needs that broke in a few words (`brokenWords`), said before its project; `question`,
 * a crewmate's question in its own words.
 */
export function needsYouRow(
  item: WaitingItem,
  read: { readonly broke?: string | undefined; readonly question?: string | undefined } = {},
): NeedsYouRow & { readonly word: string } {
  const { broke, question } = read;
  const mark = markOf(item.stand, changeOf(item)?.number);
  switch (item.kind) {
    case "release": {
      return {
        title: `Release ${item.release.tag} failed`,
        place: item.release.name,
        mark: null,
        word: NEED_WORDS.seeWhy,
        opens: "release",
      };
    }
    case "release-asked":
      return {
        title: releaseAskWords(item.asked),
        place: item.asked.name,
        mark: null,
        word: workNeedWord("release"),
        opens: "release",
      };
    case "work":
      // A person who asks by name says so: "Kim asks you to merge: …", their picture leading it.
      return {
        title:
          item.change.askedBy === undefined
            ? item.change.title
            : askedWords(item.change.askedBy, item.change),
        place: item.change.appName,
        mark,
        word: changeNeedWord(item.change),
        opens: "change",
      };
    case "task":
      return {
        title: item.task.title,
        place: item.task.name,
        mark,
        word: NEED_WORDS.answer,
        opens: "conversation",
      };
    case "asked":
      return {
        title: item.board.title,
        place: item.board.appName,
        mark,
        word: NEED_WORDS.answer,
        opens: "board",
      };
    case "held":
      return {
        title: item.board.title,
        place: placeOf(broke, item.board.appName),
        mark,
        word: workNeedWord(item.need),
        opens: "board",
      };
    case "crew":
      // Whose ask it is and on which piece, the crewmate's face leading it; the Mate under it.
      return {
        title: crewAskWords(item.crew.crewmate.name, item.crew.need, item.crew.title, question),
        place: item.crew.mateName,
        mark,
        word: crewNeedAct(item.crew.crewmate.name, item.crew.need).word,
        opens: "crew",
      };
    case "change": {
      const { change } = item.mate;
      return {
        title:
          change?.askedBy === undefined
            ? (change?.title ?? item.mate.text ?? item.mate.name)
            : askedWords(change.askedBy, change),
        place: placeOf(change?.appName ?? item.mate.appName, item.mate.name),
        mark,
        word: changeNeedWord(change),
        opens: "conversation",
      };
    }
    case "plan":
      // What the plan is for: its words are the Mate's, read where the row opens.
      return {
        title: item.mate.subject ?? `${crewPossessive(item.mate.name)} plan`,
        place: placeOf(item.mate.appName, item.mate.name),
        mark,
        word: NEED_WORDS.accept,
        opens: "conversation",
      };
    case "question":
      // What it asks about; the question itself is read where the row opens.
      return {
        title: item.mate.subject ?? item.mate.text ?? `${item.mate.name} asks you`,
        place: placeOf(item.mate.appName, item.mate.name),
        mark,
        word: NEED_WORDS.answer,
        opens: "conversation",
      };
    case "replied":
      // Whose reply it is and to which task: the Mate's face leads it, its conversation opens at it.
      return {
        title: placeOf(`${item.mate.name} replied`, item.mate.text) ?? `${item.mate.name} replied`,
        place: item.mate.appName,
        mark,
        word: NEED_WORDS.readReply,
        opens: "conversation",
      };
    case "given":
      // Who gave the Mate what, the Mate's face leading it; Take takes it into the Mate in place.
      return {
        title: givenWords(item.mate.name, item.mate.given),
        place: placeOf(
          item.mate.appName,
          item.mate.given?.stopped === true ? `${item.mate.name} is stopped` : undefined,
        ),
        mark: null,
        word: item.mate.given?.signIn === true ? NEED_WORDS.signIn : workNeedWord("take"),
        opens: item.mate.given?.signIn === true ? "conversation" : "board",
      };
    case "failed":
      // Its title names who stopped; its press says what it does: ask that Mate to fix it.
      return {
        title: item.mate.text ?? `${item.mate.name} stopped`,
        place: item.mate.appName,
        mark: mark === null ? null : { ...mark, tone: "failed" },
        word: stoppedByKey(item.mate) ? NEED_WORDS.seeWhy : WORK_PRESS_WORDS.fix(item.mate.name),
        opens: "conversation",
      };
    case "sign-in":
      // "<Mate> needs a sign-in" names the Mate: under it, its project alone.
      return {
        title: item.mate.text ?? needsSignIn(item.mate.name),
        place: item.mate.appName,
        mark: null,
        word: NEED_WORDS.signIn,
        opens: "conversation",
      };
  }
}

/**
 * ⌥↓, anywhere but a field being typed in: the walk to the next Mate that waits. With Shift it is
 * a project's move (`projectKeyMove`), never this walk.
 */
export function waitingNextKey(event: {
  readonly key: string;
  readonly altKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly shiftKey: boolean;
}): boolean {
  return (
    event.altKey && !event.shiftKey && !event.metaKey && !event.ctrlKey && event.key === "ArrowDown"
  );
}

/**
 * What a Needs you row's press does and what the row opens to in place:
 * - `change`: the change's own press through HQ (`useChangeAskPress`), the act its ask names
 *   (`workAskPress`); the row opens to what the Mate said of it, its site and the way to ask for
 *   another version.
 * - `open`: the press opens the row, where the person decides: a Mate's plan or question answered
 *   in place, a reply read before Mark done.
 * - `take`: the press takes a task given to the viewer's Mate into it, in place (`useTakeGiven`).
 * - `go`: the press goes where the ask is met (its sheet, its conversation, the Board, the GitHub
 *   connection); a hold opens to the changes it holds.
 */
export type NeedsYouAct =
  | {
      readonly press: "change";
      readonly appId: string;
      readonly number: number;
      readonly act: NonNullable<ReturnType<typeof workAskPress>>["press"];
      readonly body: "change";
    }
  | { readonly press: "open"; readonly body: "answer" | "reply" }
  | {
      readonly press: "take";
      readonly appId: string;
      readonly taskId: string;
      readonly projectId: string;
      readonly body: "none";
    }
  | { readonly press: "go"; readonly body: "held" | "none" };

export function needsYouAct(entry: NeedsYouEntry): NeedsYouAct {
  if (entry.kind === "hold") return { press: "go", body: "held" };
  const { item } = entry;
  const change = changeOf(item);
  if (change !== undefined && change.signIn !== true) {
    const act = change.need === undefined ? undefined : workAskPress(change.need);
    if (act !== undefined)
      return {
        press: "change",
        appId: change.groupId,
        number: change.number,
        act: act.press,
        body: "change",
      };
    return { press: "go", body: "none" };
  }
  switch (item.kind) {
    case "plan":
    case "question":
      // Answered in place only where its conversation is known; else it opens there.
      return item.mate.environmentId === undefined || item.mate.threadId === undefined
        ? { press: "go", body: "none" }
        : { press: "open", body: "answer" };
    case "replied":
      return { press: "open", body: "reply" };
    case "given":
      // Taken into its Mate in place; a Mate that needs a sign-in first opens to it.
      return item.mate.given === undefined || item.mate.given.signIn === true
        ? { press: "go", body: "none" }
        : {
            press: "take",
            appId: item.mate.given.appId,
            taskId: item.mate.given.taskId,
            projectId: item.mate.projectId,
            body: "none",
          };
    case "change":
    case "failed":
    case "sign-in":
    case "work":
    case "task":
    case "crew":
    case "asked":
    case "held":
    case "release":
    case "release-asked":
      return { press: "go", body: "none" };
  }
}

/** What a row says once its press here settled it, as it leaves: the press's word, done. */
const SETTLED_WORDS: Readonly<Record<string, string>> = {
  [NEED_WORDS.accept]: "Accepted",
  [NEED_WORDS.merge]: "Merged",
  [NEED_WORDS.answer]: "Answered",
  [NEED_WORDS.signIn]: "Signed in",
  [NEED_WORDS.add]: "Added",
  [workNeedWord("mark-done")]: "Done",
  [workNeedWord("take")]: "Taken",
};

export function needsYouSettledWord(word: string): string {
  return SETTLED_WORDS[word] ?? "Done";
}

/**
 * What a failed Mate is asked, to fix what stopped it; none where the organization's API key was
 * refused, which would refuse the request too: its conversation says who replaces the key.
 */
export const fixRequest = (mate: WaitingMate) =>
  stoppedByKey(mate)
    ? undefined
    : {
        what: `${mate.name} failed`,
        error: mate.error,
        ask: "Find out why, fix it, and carry on.",
      };

/** Where an ask is, by name: its project, else the Mate it is with. */
function waitingPlaceName(item: WaitingItem): string {
  switch (item.kind) {
    case "release":
      return item.release.name;
    case "release-asked":
      return item.asked.name;
    case "work":
      return item.change.appName;
    case "asked":
    case "held":
      return item.board.appName;
    case "crew":
      return item.crew.mateName;
    case "task":
      return item.task.name;
    default:
      return item.mate.change?.appName ?? item.mate.appName ?? item.mate.name;
  }
}

/**
 * A row's press named for a screen reader: its own change or task and where it is, so two asks of
 * one Mate, or of two projects, never stand under one name.
 */
export function projectWaitLabel(entry: NeedsYouEntry): string {
  if (entry.kind === "hold") return entry.phrase;
  const { item } = entry;
  const row = needsYouRow(item);
  const where = waitingPlaceName(item);
  if (!isMateWait(item)) return `${row.word} in ${where}: ${row.title}`;
  const { name, given } = item.mate;
  switch (item.kind) {
    // Two changes of one Mate wait side by side: each press names its own.
    case "change": {
      const { change } = item.mate;
      const work = mateWorkWords(item.mate);
      const said = `${changeNeedPhrase(item, work.whose)} in ${where}`;
      return work.single && change !== undefined ? `${said}: ${change.title}` : said;
    }
    case "question":
      return `Answer ${name} in ${where}`;
    case "plan":
      return `See ${name}'s plan in ${where}`;
    case "failed":
      return stoppedByKey(item.mate)
        ? `See why ${name} stopped in ${where}`
        : `Ask ${name} to fix it in ${where}`;
    case "sign-in":
      return `Sign ${name} in, in ${where}`;
    case "replied":
      return `Open ${name}'s reply in ${where}`;
    case "given":
      return given?.signIn === true
        ? `Sign ${name} in, in ${where}`
        : `Take ${given?.title ?? "the task"} into ${name}, in ${where}`;
  }
}
