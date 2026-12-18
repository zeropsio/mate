/** Words and action targets for the web's Needs you rows. */
import { oneOrMany, listWords } from "@t3tools/shared/listWords";
import { mateStartQuestion } from "@t3tools/client-runtime/zerops";
import {
  crewNeedAct,
  crewPossessive,
  crewShowOnDevAsk,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type { BoardWait, NeedsYouItem, NeedsYouStand } from "@t3tools/client-runtime/data";
import type { MateMarkState, MateShapeId, MateTintId } from "@t3tools/shared/brand";
import type { ThreadStatusKind } from "@t3tools/shared/threadStatus";
import {
  NEED_WORDS,
  NEEDS_YOU_WORD,
  showsWorkNumber,
  WORK_PHASE,
  type WorkStop,
} from "@t3tools/client-runtime/zerops/phaseWords";
import {
  sameHold,
  sharedHold,
  workNeedPhrase,
  workNeedWord,
  type SharedHold,
} from "@t3tools/client-runtime/zerops/work/workStep";
import type { HqChangePress } from "@t3tools/shared/hqChanges";
import type { HqWorkAsk } from "@t3tools/shared/hqWork";
import { SIGN_IN_WORDS } from "@t3tools/client-runtime/zerops/signInWords";

/**
 * What waits in a Mate's own conversation: its plan, its question, its stop, its change, its sign-in,
 * or its reply to a task the viewer took, which HQ asks them to mark done (`mark-done`).
 */
export type WaitingKind = "plan" | "question" | "failed" | "change" | "sign-in" | "replied";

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
}

/** A release the viewer pressed that did not reach production: it asks them to release again. */
export interface WaitingRelease {
  readonly groupId: string;
  readonly name: string;
  /** The version that failed. */
  readonly tag: string;
}

/** A developer's ask that the viewer, who may roll back, roll production back to an earlier release. */
export interface WaitingRollback {
  readonly groupId: string;
  readonly name: string;
  /** The release production would go back to. */
  readonly tag: string;
  /** Who asked, as the member list calls them. */
  readonly by: string;
}

/** Who on a Mate's crew needs the viewer, as its face shows it. */
export interface WaitingCrewmate {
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

/** Where the waiting work stands, as Needs you carries it (`NeedsYouStand`); none for a chat. */
export type WaitingItem = { readonly stand?: NeedsYouStand | undefined } & (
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
  | { readonly kind: "rollback"; readonly key: string; readonly rollback: WaitingRollback }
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
    case "rollback":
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

/** The project an item names itself, with no Mate between: a release's, a Board task's. */
export function waitingGroupId(item: WaitingItem): string | undefined {
  switch (item.kind) {
    case "release":
      return item.release.groupId;
    case "rollback":
      return item.rollback.groupId;
    case "asked":
    case "held":
      return item.board.appId;
    case "work":
      return item.change.groupId;
    default:
      return undefined;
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
  if (item.kind === "rollback") return `Roll ${item.rollback.name} back to ${item.rollback.tag}`;
  if (item.kind === "task") return `Answer ${item.task.name}`;
  if (item.kind === "asked") return `Answer ${crewPossessive(item.board.appName)} task`;
  if (item.kind === "held")
    return workNeedPhrase(item.need, `${crewPossessive(item.board.appName)} task`);
  if (item.kind === "work") return changeNeedPhrase(item, item.change.title);
  if (item.kind === "crew") return crewNeedAct(item.crew.crewmate.name, item.crew.need).phrase;
  const { name, reviewCounts } = item.mate;
  switch (item.kind) {
    case "plan":
      return `Accept ${name}'s plan`;
    case "change": {
      const work = reviewWork(reviewCounts);
      // Several Drafts and changes each need their own act: the line counts them, each row says it.
      return work.single
        ? changeNeedPhrase(item, `${name}'s ${work.words}`)
        : `${work.words} from ${name}`;
    }
    case "failed":
      return `Help ${name}`;
    case "question":
      return (
        mateStartQuestion(item.mate.startQuestion === true ? "start" : undefined, false, name)
          ?.title ?? `Answer ${name}`
      );
    case "sign-in":
      return `Sign ${name} in`;
    case "replied":
      return `${name} replied`;
  }
}

/** The press a Mate's wait offers on the overview's card, by its kind: it opens where it is met. */
export const WAIT_LABELS = {
  plan: "See plan",
  question: "Answer",
  failed: "Ask to fix it",
  "sign-in": "Sign in",
  replied: workNeedWord("mark-done"),
} as const satisfies Record<Exclude<WaitingMateItem["kind"], "change">, string>;

/**
 * A Mate's wait's press for the person looking: its kind's (`WAIT_LABELS`); for a change, the act
 * it waits for, the word every list of it ends in (`needsYouRow`).
 */
export function waitLabel(item: WaitingMateItem): string {
  return item.kind === "change" ? needsYouRow(item).word : WAIT_LABELS[item.kind];
}

/** The change an item waits on: a change without a Mate, or a Mate's. */
const changeOf = (item: WaitingItem): WaitingChange | undefined =>
  item.kind === "work" ? item.change : isMateWait(item) ? item.mate.change : undefined;

/** The press a change waits for: Sign in where its Mate needs one first, else its ask's. */
const changeNeedWord = (change: WaitingChange | undefined): string =>
  change?.signIn === true ? NEED_WORDS.signIn : workNeedWord(change?.need ?? "accept");

/**
 * The HQ press a change's Needs you row makes at once, by the act its word names
 * (`WORK_ASK_PRESSES`): Accept (HQ's next move a plain Accept, or Accept beside Try again on a
 * stopped rule), Accept and merge, Merge, Update Preview. Every other ask is answered where
 * its row opens.
 */
const ROW_PRESSES: Partial<Record<HqWorkAsk["kind"], HqChangePress>> = {
  accept: "accept",
  "try-again": "accept",
  "accept-merge": "accept-merge",
  merge: "merge",
  rebuild: "rebuild",
};

/**
 * The press a Needs you row makes at once on its change, through the change's one press: its
 * change and HQ's press for the act its word names; none where its Mate needs a sign-in first or
 * its ask is answered where the row opens.
 */
export function needsYouPress(item: WaitingItem):
  | {
      readonly change: { readonly groupId: string; readonly number: number };
      readonly press: HqChangePress;
    }
  | undefined {
  const change = changeOf(item);
  if (change === undefined || change.signIn === true) return undefined;
  const press = ROW_PRESSES[change.need ?? "accept"];
  return press === undefined ? undefined : { change, press };
}

/**
 * A row's press that opens where its ask is answered says so: its act's word and an ellipsis, as
 * a press that asks for more before it acts; a word that is a look already (See why) stays.
 */
export function needsYouOpensWord(word: string): string {
  return word === NEED_WORDS.seeWhy || word.endsWith("…") ? word : `${word}…`;
}

/** The act a change waits for, said on the work it waits for (`workNeedPhrase`). */
export function changeNeedPhrase(item: WaitingItem, what: string): string {
  return workNeedPhrase(changeOf(item)?.need ?? "accept", what);
}

/** How many Mates to sign in again stand open under their line; more all fold behind it. */
export const SIGN_INS_SHOWN = 3;

/** The line over the Mates whose coding agent needs them to sign in again: their need, once. */
export const SIGN_IN_AGAIN_LINE = SIGN_IN_WORDS.needs;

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
      /** Nothing it held waits any more (`heldOpenList`). */
      readonly resolved?: true;
    };

/** A thing that waits, and its row as the list draws it where it stands. */
export interface NeedsYouListRow {
  readonly item: WaitingItem;
  readonly row: NeedsYouRow;
  /** It no longer waits, and stands where it stood until the open list closes (`heldOpenList`). */
  readonly resolved?: true;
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
      const row = { ...needsYouRow(item), title: item.mate.name, place: item.mate.appName };
      signIns.push({ item, row });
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
      word: workNeedWord(hold.need),
      phrase: workNeedPhrase(hold.need, `${counted} of ${change.appName}`),
      items: group.items.map((held) => ({ item: held, row: { ...needsYouRow(held), word: null } })),
    });
  }
  return {
    work,
    signIns:
      signIns.length > SIGN_INS_SHOWN
        ? { shown: [], folded: signIns }
        : { shown: signIns, folded: [] },
    count: work.length + signIns.length,
  };
}

/** Rows by key: the earlier ones where they stood, a gone one resolved, new ones after them. */
function heldListRows(
  before: ReadonlyArray<NeedsYouListRow>,
  now: ReadonlyArray<NeedsYouListRow>,
): ReadonlyArray<NeedsYouListRow> {
  const nowByKey = new Map(now.map((row) => [row.item.key, row]));
  const kept = new Set(before.map(({ item }) => item.key));
  return [
    ...before.map((was) => nowByKey.get(was.item.key) ?? { ...was, resolved: true as const }),
    ...now.filter(({ item }) => !kept.has(item.key)),
  ];
}

/**
 * Needs you while its list stands open: what it showed stays where it stood, so a press never
 * lands on a row that moved under the pointer. A thing that no longer waits stays in its place,
 * resolved, until the list closes; what starts to wait comes after what stood; a row whose thing
 * still waits reads as it does now, a change of a held row in it even where it now waits alone.
 * The count is the live one.
 */
export function heldOpenList(before: NeedsYouList, now: NeedsYouList): NeedsYouList {
  const nowByKey = new Map(now.work.map((entry) => [entry.key, entry]));
  const alone = new Map(
    now.work.flatMap((entry) => (entry.kind === "one" ? [[entry.item.key, entry] as const] : [])),
  );
  const placed = new Set<string>();
  const work = before.work.map((was): NeedsYouEntry => {
    placed.add(was.key);
    const is = nowByKey.get(was.key);
    if (was.kind === "one") return is ?? { ...was, resolved: true };
    if (is?.kind === "hold") {
      for (const { item } of is.items) placed.add(item.key);
      return { ...is, items: heldListRows(was.items, is.items) };
    }
    // Its changes that still wait, now each alone, stay in it.
    const still = was.items.flatMap(({ item }) => {
      const one = alone.get(item.key);
      if (one === undefined) return [];
      placed.add(one.key);
      return [{ item: one.item, row: { ...one.row, word: null } }];
    });
    const items = heldListRows(was.items, still);
    return still.length === 0 ? { ...was, resolved: true, items } : { ...was, items };
  });
  return {
    work: [...work, ...now.work.filter((entry) => !placed.has(entry.key))],
    signIns: {
      shown: heldListRows(before.signIns.shown, now.signIns.shown),
      folded: heldListRows(before.signIns.folded, now.signIns.folded),
    },
    count: now.count,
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
export type NeedsYouOpens = "conversation" | "board" | "crew" | "change" | "release" | "rollback";

/** What a Needs-you row's press does, in one sentence (its tooltip). */
export const NEEDS_YOU_OPENS_WORDS = {
  conversation: "Show it in the conversation",
  board: "Show it on the Board",
  crew: "Show it in the crew",
  change: "Open the change",
  release: "Open the release",
  rollback: "Open the roll back",
} as const satisfies Record<NeedsYouOpens, string>;

/**
 * A Needs-you row's change, as its lead: its number in its phase's own ink or the failure ink; the
 * row's word says what it needs of the reader.
 */
export interface NeedsYouMark {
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

/**
 * A builder's ask to show its work on the shared dev site, answered on its own row (Let it, Not
 * now) where its Mate names the crew and the dev service; `null` for every other item, which its
 * row opens where it is answered.
 */
export function crewDevAskOf(
  item: WaitingItem,
): { readonly environmentId: string; readonly crewId: string; readonly host: string } | null {
  if (item.kind !== "crew") return null;
  const { need, environmentId } = item.crew;
  if (need.kind !== "row" || need.row !== "show-on-dev") return null;
  return environmentId === undefined || need.crewId === undefined || need.host === undefined
    ? null
    : { environmentId, crewId: need.crewId, host: need.host };
}

/**
 * The crew row whose own words a Needs you row reads from its crew's feed: a crewmate's question,
 * where its Mate names the environment; `null` for every other item.
 */
export function crewQuestionRowOf(
  item: WaitingItem,
): { readonly environmentId: string; readonly crewId: string; readonly rowId: string } | null {
  if (item.kind !== "crew") return null;
  const { need, environmentId } = item.crew;
  if (need.kind !== "row" || need.row !== "question" || environmentId === undefined) return null;
  return { environmentId, crewId: need.crewId ?? "", rowId: need.rowId };
}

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
    case "rollback":
      return {
        title: `Roll back to ${item.rollback.tag}`,
        place: placeOf(item.rollback.name, `${item.rollback.by} asked`),
        mark: null,
        word: NEED_WORDS.rollBackAsked,
        opens: "rollback",
      };
    case "work":
      return {
        title: item.change.title,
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
    case "change":
      return {
        title: item.mate.change?.title ?? item.mate.text ?? item.mate.name,
        place: placeOf(item.mate.change?.appName ?? item.mate.appName, item.mate.name),
        mark,
        word: changeNeedWord(item.mate.change),
        opens: "conversation",
      };
    case "plan":
      return {
        title: item.mate.text ?? `${crewPossessive(item.mate.name)} plan`,
        place: placeOf(item.mate.appName, item.mate.name),
        mark,
        word: NEED_WORDS.accept,
        opens: "conversation",
      };
    case "question":
      return {
        title: item.mate.text ?? `${item.mate.name} asks you`,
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
        word: workNeedWord("mark-done"),
        opens: "conversation",
      };
    case "failed":
      return {
        title: item.mate.text ?? `${item.mate.name} stopped`,
        place: placeOf(item.mate.appName, item.mate.name),
        mark: mark === null ? null : { ...mark, tone: "failed" },
        word: NEED_WORDS.fix,
        opens: "conversation",
      };
    case "sign-in":
      return {
        title: item.mate.text ?? item.mate.name,
        place: placeOf(item.mate.appName, item.mate.name),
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
