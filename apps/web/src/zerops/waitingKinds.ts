/**
 * Every kind of thing that waits on the viewer (`WaitingItem`), as the web says it and presses it:
 * one table (`KINDS`), which the list, its rows, the menu's line and the count read.
 */
import { countWords, listWords, oneOrMany } from "@t3tools/shared/listWords";
import { mateStartQuestion } from "@t3tools/client-runtime/zerops";
import {
  crewNeedAct,
  crewPossessive,
  crewShowOnDevAsk,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type { NeedsYouPerson, NeedsYouStand } from "@t3tools/client-runtime/data";
import {
  NEED_WORDS,
  WORK_PRESS_WORDS,
  showsWorkNumber,
  WORK_PHASE,
  type WorkStop,
} from "@t3tools/client-runtime/zerops/phaseWords";
import {
  workAskPress,
  workNeedPhrase,
  workNeedWord,
} from "@t3tools/client-runtime/zerops/work/workStep";
import { mateTurnRefused } from "@t3tools/client-runtime/data/mateStatus";
import { needsSignIn } from "@t3tools/client-runtime/zerops/signInWords";

import type {
  WaitingChange,
  WaitingCrewNeed,
  WaitingGiven,
  WaitingItem,
  WaitingKind,
  WaitingMate,
  WaitingMateItem,
  WaitingReleaseAsk,
} from "./waiting.logic";

/**
 * A Mate stopped because its agent takes no turn (`mateTurnRefused`): asking it to fix that would
 * only be refused again. Its press opens its conversation, which says what to do about it.
 */
export const stoppedByRefusal = ({ kind, error }: Pick<WaitingMate, "kind" | "error">): boolean =>
  kind === "failed" && mateTurnRefused(error);

/** A Mate's changes in words, whose they are: "Raya's draft", "2 drafts from Raya". */
function mateWorkWords({ name, reviewCounts }: WaitingMate): {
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
function givenWords(name: string, given: WaitingGiven | undefined): string {
  const who = given?.by?.called ?? "Somebody";
  return given === undefined
    ? `${name} was given a task`
    : `${who} gave ${name} a task: ${given.title}`;
}

/** Who asks for a release, and of what: "Kim asks you to release: Gift cards at checkout". */
function releaseAskWords({ by, titles }: WaitingReleaseAsk): string {
  const who = by.length === 0 ? "Somebody" : listWords(by.map(({ called }) => called));
  const asks = `${who} ${oneOrMany(Math.max(by.length, 1), "asks", "ask")} you to release`;
  const [only, ...others] = titles;
  return only !== undefined && others.length === 0
    ? `${asks}: ${only}`
    : `${asks} ${countWords(titles.length, "change")}`;
}

/** The change an item waits on: a change without a Mate, or a Mate's. */
export const waitingChangeOf = (item: WaitingItem): WaitingChange | undefined =>
  item.kind === "work" ? item.change : "mate" in item ? item.mate.change : undefined;

/** The press a change waits for: Sign in where its Mate needs one first, else its ask's. */
const changeNeedWord = (change: WaitingChange | undefined): string =>
  change?.signIn === true ? NEED_WORDS.signIn : workNeedWord(change?.need ?? "accept");

/** The act a change waits for, said on the work it waits for (`workNeedPhrase`). */
function changeNeedPhrase(item: WaitingItem, what: string): string {
  return workNeedPhrase(waitingChangeOf(item)?.need ?? "accept", what);
}

/** The words for Drafts and accepted changes in an existing review wait. */
export function reviewWork(counts: WaitingMate["reviewCounts"]): {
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

/** The asks a lost connection makes: one press frees what it holds. */
const CONNECTION_ASKS: ReadonlySet<NonNullable<WaitingChange["need"]>> = new Set([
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
      : "mate" in item
        ? (item.mate.given?.by ?? item.mate.change?.askedBy)
        : undefined;
  return by === undefined ? [] : [by];
}

/** A change somebody asked the viewer for by name: "Kim asks you to merge: Gift cards". */
const askedWords = (by: NeedsYouPerson, change: WaitingChange): string =>
  `${by.called} asks you to ${workNeedWord(change.need ?? "merge").toLowerCase()}: ${change.title}`;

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
  const phase = stand.stop ?? WORK_PHASE[stand.state];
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
    // The digest names no agent, figure or time: the Crew tab's row says them, with its presses.
    case "usage-limit":
      return on(`${name} waits on its agent's plan`, "on");
    default:
      return on(`${name} needs help`, "with");
  }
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
  | { readonly press: "open"; readonly body: "answer" | "reply" | "send" }
  | {
      readonly press: "take";
      readonly appId: string;
      readonly taskId: string;
      readonly projectId: string;
      readonly body: "none";
    }
  | { readonly press: "go"; readonly body: "held" | "none" };

/**
 * What a failed Mate is asked, to fix what stopped it; none where its agent takes no turn, which
 * would refuse the request too: its conversation says what to do about it.
 */
export const fixRequest = (mate: WaitingMate) =>
  stoppedByRefusal(mate)
    ? undefined
    : {
        what: `${mate.name} failed`,
        error: mate.error,
        ask: "Find out why, fix it, and carry on.",
      };

type Kind = WaitingItem["kind"];
type ItemOf<K extends Kind> = K extends WaitingKind
  ? WaitingMateItem
  : Extract<WaitingItem, { readonly kind: K }>;

/** A Mate whose coding agent needs the viewer to sign it in again: a chore, never work in hand. */
export const isSignInAgain = (item: WaitingItem): item is WaitingMateItem =>
  item.kind === "sign-in" && item.mate.signInNeed === "sign-in-again";

/** How soon a wait needs the viewer, the soonest the least. */
export const SOON = {
  /** A release of theirs that failed. */
  failed: 0,
  /** Whoever cannot go on without them, GitHub's lost connection among them: it holds a project. */
  stuck: 1,
  /** What somebody asks of them by name. */
  asked: 2,
  /** Finished work to check. */
  finished: 3,
} as const;

/** What a row reads while drawn, beside its item. */
interface RowRead {
  readonly mark: NeedsYouMark | null;
  readonly broke?: string | undefined;
  readonly question?: string | undefined;
}

/** All one kind of wait is on the web: whose, where, how soon, its words, its press and its target. */
interface WaitKind<Item> {
  /** The Mate it is about; none for a release or a Board's task. */
  projectId?(item: Item): string;
  /** The project it is in, where it names one: a release, a change, a Board's task. */
  groupId?(item: Item): string;
  /** Where it is, by name: its project, else the Mate it is with. */
  place(item: Item): string;
  soon(item: Item): number;
  /** It in the leading words of a line: the act, on what. */
  phrase(item: Item): string;
  row(item: Item, read: RowRead): NeedsYouRow & { readonly word: string };
  /** Its press in place; none where the press goes to where the ask is met. */
  act?(item: Item): NeedsYouAct;
  /** Its press for a screen reader, where its word, place and title do not say it. */
  label?(item: Item, where: string): string;
}

const GO: NeedsYouAct = { press: "go", body: "none" };

const ofMate = {
  projectId: ({ mate }: WaitingMateItem) => mate.projectId,
  place: ({ mate }: WaitingMateItem) => mate.change?.appName ?? mate.appName ?? mate.name,
};

/** A change's own press through HQ, where its ask has one here and no sign-in comes first. */
function changeAct(change: WaitingChange | undefined): NeedsYouAct {
  const act =
    change?.need === undefined || change.signIn === true ? undefined : workAskPress(change.need);
  return change === undefined || act === undefined
    ? GO
    : {
        press: "change",
        appId: change.groupId,
        number: change.number,
        act: act.press,
        body: "change",
      };
}

function changeSoon(item: WaitingItem): number {
  const need = waitingChangeOf(item)?.need;
  if (need !== undefined && CONNECTION_ASKS.has(need)) return SOON.stuck;
  return waitAskers(item).length > 0 ? SOON.asked : SOON.finished;
}

/** A Mate's plan or question is answered in place only where its conversation is known. */
const answerAct = ({ mate }: WaitingMateItem): NeedsYouAct =>
  mate.environmentId === undefined || mate.threadId === undefined
    ? GO
    : { press: "open", body: "answer" };

/** The one table of what waits: a new kind is one entry here. */
const KINDS: { readonly [K in Kind]: WaitKind<ItemOf<K>> } = {
  release: {
    groupId: ({ release }) => release.groupId,
    place: ({ release }) => release.name,
    soon: () => SOON.failed,
    phrase: ({ release }) => `Release ${release.name} again`,
    row: ({ release }) => ({
      title: `Release ${release.tag} failed`,
      place: release.name,
      mark: null,
      word: NEED_WORDS.seeWhy,
      opens: "release",
    }),
  },
  "release-asked": {
    groupId: ({ asked }) => asked.groupId,
    place: ({ asked }) => asked.name,
    soon: () => SOON.asked,
    phrase: ({ asked }) => workNeedPhrase("release", asked.name),
    row: ({ asked }) => ({
      title: releaseAskWords(asked),
      place: asked.name,
      mark: null,
      word: workNeedWord("release"),
      opens: "release",
    }),
  },
  work: {
    groupId: ({ change }) => change.groupId,
    place: ({ change }) => change.appName,
    soon: changeSoon,
    phrase: (item) => changeNeedPhrase(item, item.change.title),
    // A person who asks by name says so: "Kim asks you to merge: …", their picture leading it.
    row: ({ change }, { mark }) => ({
      title: change.askedBy === undefined ? change.title : askedWords(change.askedBy, change),
      place: change.appName,
      mark,
      word: changeNeedWord(change),
      opens: "change",
    }),
    act: ({ change }) => changeAct(change),
  },
  task: {
    projectId: ({ task }) => task.projectId,
    place: ({ task }) => task.name,
    soon: () => SOON.stuck,
    phrase: ({ task }) => `Answer ${task.name}`,
    row: ({ task }, { mark }) => ({
      title: task.title,
      place: task.name,
      mark,
      word: NEED_WORDS.answer,
      opens: "conversation",
    }),
  },
  asked: {
    groupId: ({ board }) => board.appId,
    place: ({ board }) => board.appName,
    soon: () => SOON.stuck,
    phrase: ({ board }) => `Answer ${crewPossessive(board.appName)} task`,
    row: ({ board }, { mark }) => ({
      title: board.title,
      place: board.appName,
      mark,
      word: NEED_WORDS.answer,
      opens: "board",
    }),
  },
  held: {
    groupId: ({ board }) => board.appId,
    place: ({ board }) => board.appName,
    soon: ({ need }) => (need === "approve" ? SOON.asked : SOON.stuck),
    phrase: ({ board, need }) => workNeedPhrase(need, `${crewPossessive(board.appName)} task`),
    row: ({ board, need }, { mark, broke }) => ({
      title: board.title,
      place: placeOf(broke, board.appName),
      mark,
      word: workNeedWord(need),
      opens: "board",
    }),
  },
  crew: {
    projectId: ({ crew }) => crew.projectId,
    place: ({ crew }) => crew.mateName,
    soon: ({ crew }) => (crew.need.kind === "ready" ? SOON.finished : SOON.stuck),
    phrase: ({ crew }) => crewNeedAct(crew.crewmate.name, crew.need).phrase,
    // Whose ask it is and on which piece, the crewmate's face leading it; the Mate under it.
    row: ({ crew }, { mark, question }) => ({
      title: crewAskWords(crew.crewmate.name, crew.need, crew.title, question),
      place: crew.mateName,
      mark,
      word: crewNeedAct(crew.crewmate.name, crew.need).word,
      opens: "crew",
    }),
  },
  change: {
    ...ofMate,
    soon: changeSoon,
    phrase: (item) => {
      const work = mateWorkWords(item.mate);
      // Several Drafts and changes each need their own act: the line counts them, each row says it.
      return work.single ? changeNeedPhrase(item, work.whose) : work.whose;
    },
    row: ({ mate }, { mark }) => {
      const { change } = mate;
      return {
        title:
          change?.askedBy === undefined
            ? (change?.title ?? mate.text ?? mate.name)
            : askedWords(change.askedBy, change),
        place: placeOf(change?.appName ?? mate.appName, mate.name),
        mark,
        word: changeNeedWord(change),
        opens: "conversation",
      };
    },
    act: ({ mate }) => changeAct(mate.change),
    // Two changes of one Mate wait side by side: each press names its own.
    label: (item, where) => {
      const { change } = item.mate;
      const work = mateWorkWords(item.mate);
      const said = `${changeNeedPhrase(item, work.whose)} in ${where}`;
      return work.single && change !== undefined ? `${said}: ${change.title}` : said;
    },
  },
  plan: {
    ...ofMate,
    soon: () => SOON.stuck,
    phrase: ({ mate }) => `Accept ${mate.name}'s plan`,
    // What the plan is for: its words are the Mate's, read where the row opens.
    row: ({ mate }, { mark }) => ({
      title: mate.subject ?? `${crewPossessive(mate.name)} plan`,
      place: placeOf(mate.appName, mate.name),
      mark,
      word: NEED_WORDS.accept,
      opens: "conversation",
    }),
    act: answerAct,
    label: ({ mate }, where) => `See ${mate.name}'s plan in ${where}`,
  },
  question: {
    ...ofMate,
    soon: () => SOON.stuck,
    phrase: ({ mate }) =>
      mateStartQuestion(mate.startQuestion === true ? "start" : undefined, false, mate.name)
        ?.title ?? `Answer ${mate.name}`,
    // What it asks about; the question itself is read where the row opens.
    row: ({ mate }, { mark }) => ({
      title: mate.subject ?? mate.text ?? `${mate.name} asks you`,
      place: placeOf(mate.appName, mate.name),
      mark,
      word: NEED_WORDS.answer,
      opens: "conversation",
    }),
    act: answerAct,
    label: ({ mate }, where) => `Answer ${mate.name} in ${where}`,
  },
  // A Mate's question to another Mate: its card, whole, with its own Send.
  send: {
    ...ofMate,
    soon: () => SOON.asked,
    phrase: ({ mate }) => `Send ${crewPossessive(mate.name)} question`,
    row: ({ mate }, { mark }) => ({
      title: `${mate.name} wants to ask ${mate.send?.to ?? "another Mate"}`,
      place: mate.appName,
      mark,
      word: NEED_WORDS.send,
      opens: "conversation",
    }),
    act: ({ mate }) =>
      mate.environmentId === undefined || mate.threadId === undefined
        ? GO
        : { press: "open", body: "send" },
    label: ({ mate }, where) =>
      `See ${crewPossessive(mate.name)} question to ${mate.send?.to ?? "another Mate"} in ${where}`,
  },
  replied: {
    ...ofMate,
    soon: () => SOON.finished,
    phrase: ({ mate }) => `${mate.name} replied`,
    // Whose reply it is and to which task: the Mate's face leads it, its conversation opens at it.
    row: ({ mate }, { mark }) => ({
      title: placeOf(`${mate.name} replied`, mate.text) ?? `${mate.name} replied`,
      place: mate.appName,
      mark,
      word: NEED_WORDS.readReply,
      opens: "conversation",
    }),
    act: () => ({ press: "open", body: "reply" }),
    label: ({ mate }, where) => `Open ${mate.name}'s reply in ${where}`,
  },
  given: {
    ...ofMate,
    soon: () => SOON.asked,
    phrase: ({ mate }) =>
      mate.given?.stopped === true
        ? `Start ${mate.name}`
        : mate.given?.signIn === true
          ? `Sign ${mate.name} in`
          : `Take ${mate.name}'s task`,
    // Who gave the Mate what, the Mate's face leading it; Take takes it into the Mate in place. A
    // stopped Mate takes nothing: its page, which offers Start, is where the row leads.
    row: ({ mate }) => ({
      title: givenWords(mate.name, mate.given),
      place: placeOf(
        mate.appName,
        mate.given?.stopped === true ? `${mate.name} is stopped` : undefined,
      ),
      mark: null,
      word:
        mate.given?.stopped === true
          ? NEED_WORDS.start
          : mate.given?.signIn === true
            ? NEED_WORDS.signIn
            : workNeedWord("take"),
      opens: mate.given?.stopped === true || mate.given?.signIn === true ? "conversation" : "board",
    }),
    // Taken into its Mate in place; a Mate that starts or needs a sign-in first opens to it.
    act: ({ mate: { given, projectId } }) =>
      given === undefined || given.stopped === true || given.signIn === true
        ? GO
        : { press: "take", appId: given.appId, taskId: given.taskId, projectId, body: "none" },
    label: ({ mate: { given, name } }, where) =>
      given?.stopped === true
        ? `Start ${name}, in ${where}`
        : given?.signIn === true
          ? `Sign ${name} in, in ${where}`
          : `Take ${given?.title ?? "the task"} into ${name}, in ${where}`,
  },
  failed: {
    ...ofMate,
    soon: () => SOON.stuck,
    phrase: ({ mate }) =>
      stoppedByRefusal(mate) ? `See why ${mate.name} stopped` : `Help ${mate.name}`,
    // Its title names who stopped; its press says what it does: ask that Mate to fix it.
    row: ({ mate }, { mark }) => ({
      title: mate.text ?? `${mate.name} stopped`,
      place: mate.appName,
      mark: mark === null ? null : { ...mark, tone: "failed" },
      word: stoppedByRefusal(mate) ? NEED_WORDS.seeWhy : WORK_PRESS_WORDS.fix(mate.name),
      opens: "conversation",
    }),
    label: ({ mate }, where) =>
      stoppedByRefusal(mate)
        ? `See why ${mate.name} stopped in ${where}`
        : `Ask ${mate.name} to fix it in ${where}`,
  },
  "sign-in": {
    ...ofMate,
    soon: () => SOON.stuck,
    phrase: ({ mate }) => `Sign ${mate.name} in`,
    // "<Mate> needs a sign-in" names the Mate: under it, its project alone.
    row: ({ mate }) => ({
      title: mate.text ?? needsSignIn(mate.name),
      place: mate.appName,
      mark: null,
      word: NEED_WORDS.signIn,
      opens: "conversation",
    }),
    label: ({ mate }, where) => `Sign ${mate.name} in, in ${where}`,
  },
};

const kindOf = ({ kind }: WaitingItem): WaitKind<WaitingItem> => KINDS[kind];

/** The Mate an item is about; none for a release or a Board's task. */
export const waitingProjectId = (item: WaitingItem): string | undefined =>
  kindOf(item).projectId?.(item);

/** The project an item names; none for what a Mate asks, which is in its Mate's project. */
export const waitingGroupId = (item: WaitingItem): string | undefined =>
  kindOf(item).groupId?.(item);

/** What waits, in its leading words: the menu's line, a card's and a page's say these first. */
export const waitingPhrase = (item: WaitingItem): string => kindOf(item).phrase(item);

/** How soon an item needs the viewer, the soonest the least (`SOON`). */
export const waitingSoon = (item: WaitingItem): number => kindOf(item).soon(item);

/** What its press does and what its row opens to in place. */
export const waitingAct = (item: WaitingItem): NeedsYouAct => kindOf(item).act?.(item) ?? GO;

/**
 * A Needs-you item as its row says it (`NeedsYouRow`), with what its row reads while drawn: `broke`,
 * a held task's needs that broke in a few words (`brokenWords`), said before its project; `question`,
 * a crewmate's question in its own words.
 */
export const needsYouRow = (
  item: WaitingItem,
  read: Omit<RowRead, "mark"> = {},
): NeedsYouRow & { readonly word: string } =>
  kindOf(item).row(item, { ...read, mark: markOf(item.stand, waitingChangeOf(item)?.number) });

/** Its press named for a screen reader. */
export function waitingLabel(item: WaitingItem): string {
  const kind = kindOf(item);
  const where = kind.place(item);
  if (kind.label !== undefined) return kind.label(item, where);
  const { title, word } = needsYouRow(item);
  return `${word} in ${where}: ${title}`;
}
