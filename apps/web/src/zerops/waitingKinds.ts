/**
 * Every kind of thing that waits on the viewer (`WaitingItem`), as the web says it and presses it:
 * one table (`KINDS`), which the list, its rows, the menu's line and the count read.
 */
import { countWords, listWords, oneOrMany } from "@t3tools/shared/listWords";
import { scheduleDays } from "@t3tools/shared/scheduleWords";
import { mateStartQuestion } from "@t3tools/client-runtime/zerops";
import {
  crewNeedAct,
  crewPossessive,
  crewShowOnDevAsk,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import { waitingWords, type NeedsYouPerson } from "@t3tools/client-runtime/data";
import { NEED_WORDS, WORK_PRESS_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { releaseMissedWords } from "@t3tools/client-runtime/zerops";
import { githubFreeMove } from "@t3tools/client-runtime/zerops/standingTable";
import { environmentTitle } from "@t3tools/client-runtime/zerops/work/placeLine";
import { workNeedPhrase, workNeedWord } from "@t3tools/client-runtime/zerops/work/workStep";
import { mateTurnRefused } from "@t3tools/client-runtime/data/mateStatus";
import { picturesAskWords, picturesKeyWords } from "~/zerops/made/madeStanding";
import { voiceAskWords, voiceKeyWords } from "~/zerops/voice/voiceStanding";
import { mateKeyRefusedLine } from "@t3tools/client-runtime/zerops/candidates";
import { needsSignIn } from "@t3tools/client-runtime/zerops/signInWords";
import { askedMateNames } from "@t3tools/client-runtime/zerops/model";

import type {
  WaitingChange,
  WaitingCrewNeed,
  WaitingGiven,
  WaitingItem,
  WaitingKind,
  WaitingMate,
  WaitingMateItem,
  WaitingOperation,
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

/** A question its own person may not answer: "Orla waits for an Owner or Admin to bring in acme/shop". */
const heldWords = (name: string, held: NonNullable<WaitingMate["held"]>): string =>
  `${name} waits for an Owner or Admin to ${held.on === "origin" ? `bring in ${held.name}` : `connect ${held.name} to GitHub`}`;

/** Who asks: a question's words follow it, on its row after a colon, in a notice under it. */
const asksWords = (name: string): string => `${name} asks`;

/** What a Mate asks an Owner or Admin about a repository's GitHub. */
function repoAskWords({ name, repo }: WaitingMate): string {
  if (repo === undefined) return `${name} asks you`;
  return repo.on === "origin"
    ? `${name} asks where to keep ${repo.name}`
    : `${name} asks to connect ${repo.name} to GitHub`;
}

/** What a Mate proposes to run, and when: "Wren proposes a schedule: Check the orders, every Monday 09:00". */
function scheduleAskWords({ name, schedule }: WaitingMate): string {
  if (schedule === undefined) return `${name} proposes a schedule`;
  const { rule } = schedule;
  const when =
    rule === undefined
      ? ""
      : `, ${scheduleDays(rule)} ${[rule.at, rule.timeZone].filter(Boolean).join(", ")}`;
  return `${name} proposes a schedule: ${schedule.name}${when}`;
}

/** Who gave a Mate a task, and what: "Karlos gave Nova a task: Fix the docs header". */
function givenWords(name: string, given: WaitingGiven | undefined): string {
  const who = given?.by?.called ?? "Somebody";
  return given === undefined
    ? `${name} was given a task`
    : `${who} gave ${name} a task: ${given.title}`;
}

/** Who asks the reader for a release, and of what: "Kim asks you to release: Gift cards at
 * checkout"; it goes only to whom they picked, so it is said as theirs. */
function releaseAskWords({ by, count, title }: WaitingReleaseAsk): string {
  const who = by.length === 0 ? "Somebody" : listWords(by.map(({ called }) => called));
  const asks = `${who} ${oneOrMany(Math.max(by.length, 1), "asks", "ask")} you to release`;
  if (title !== undefined) return `${asks}: ${title}`;
  return count === 0 ? asks : `${asks} ${countWords(count, "change")}`;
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

function connectionPhrase({ need, connection, account }: ItemOf<"connection">) {
  const repos = countWords(connection.count, "repository", "repositories");
  const target = account === undefined ? repos : `${repos} on ${account}`;
  if (need === "github-settings") return `Open GitHub settings for ${target}`;
  if (need === "unarchive") return `Unarchive ${connection.repo} on GitHub`;
  return workNeedPhrase(need, target);
}

/** The suspended installation a row's press resumes in place; none where its repair is elsewhere. */
export function resumableInstallation({
  need,
  sourceKey,
}: Pick<ItemOf<"connection">, "need" | "sourceKey">): string | undefined {
  return need === "resume-installation"
    ? /^installation\/\d+\/(\d+)$/u.exec(sourceKey)?.[1]
    : undefined;
}

/** Who asked the viewer for it by name; none where a Mate asks, or nobody by name. */
export function waitAskers(item: WaitingItem): ReadonlyArray<NeedsYouPerson> {
  if (item.kind === "release-asked") return item.asked.by;
  if (item.kind === "read-access") return item.person === undefined ? [] : [item.person];
  if (item.kind === "voice-ask" || item.kind === "pictures-ask") return item.people;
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

/** Why a task on the Board waits on the viewer, by what HQ asks of them. */
const HELD_WORDS: Partial<Record<Extract<WaitingItem, { kind: "held" }>["need"], string>> = {
  "broken-need": "Your task waits on one that failed",
  retry: "A task failed",
  approve: "A task from outside",
  "mark-done": "Your task has a reply",
};

/**
 * One row of Needs you after its lead (who asks, `CardWaitFace`): what waits, in a sentence that
 * starts with who wants it and never says its press's word, and the one act it needs
 * (`NEED_WORDS`) as its press.
 */
export interface NeedsYouRow {
  readonly title: string;
  /** None where the row that holds it says it for all it holds. */
  readonly word: string | null;
}

/**
 * What a crewmate asks, without the act its press says: whose plan or work, on which piece, or that
 * it asks or needs help.
 */
export function crewAskWords(
  name: string,
  need: WaitingCrewNeed,
  title: string | undefined,
): string {
  const on = (words: string, joiner: string) =>
    title === undefined ? words : `${words} ${joiner} “${title}”`;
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
 * What a Needs you row's press does:
 * - `open`: it opens the row, where the person decides: a Mate's plan or question answered in
 *   place, a reply read before Mark done, a question to another Mate with its Send.
 * - `go`: it goes where the ask is met: a change's or a release's sheet, a conversation, the Board,
 *   the GitHub connection; a task given to the viewer's Mate is taken into it.
 */
export type NeedsYouAct =
  | { readonly press: "open"; readonly body: "answer" | "reply" | "send" }
  | { readonly press: "go" };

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
  /** A release that the viewer needs to check. */
  release: 0,
  /** Whoever cannot go on without them, GitHub's lost connection among them: it holds a project. */
  stuck: 1,
  /** What somebody asks of them by name. */
  asked: 2,
  /** A key somebody refuses: a chore, before work to check. */
  keys: 3,
  /** Finished work to check. */
  finished: 4,
} as const;

/** All one kind of wait is on the web: whose, where, how soon, its words, its press and its target. */
interface WaitKind<Item> {
  /** The Mate it is about; none for a release, a Board's task or what waits in the organization. */
  projectId?(item: Item): string;
  /** The project it is in, where it names one: a release, a change, a Board's task. */
  groupId?(item: Item): string | undefined;
  /** Where it is, by name: its project, else the Mate it is with, else the organization. */
  place(item: Item): string;
  soon(item: Item): number;
  /** It in the leading words of a line: the act, on what. */
  phrase(item: Item): string;
  row(item: Item): NeedsYouRow & { readonly word: string };
  /** Its press in place; none where the press goes to where the ask is met. */
  act?(item: Item): NeedsYouAct;
  /** Its press for a screen reader, where its word, place and title do not say it. */
  label?(item: Item, where: string): string | undefined;
}

const GO: NeedsYouAct = { press: "go" };

const ofMate = {
  projectId: ({ mate }: WaitingMateItem) => mate.projectId,
  place: ({ mate }: WaitingMateItem) => mate.change?.appName ?? mate.appName ?? mate.name,
};

function changeSoon(item: WaitingItem): number {
  const need = waitingChangeOf(item)?.need;
  if (githubFreeMove(need) !== undefined) return SOON.stuck;
  return waitAskers(item).length > 0 ? SOON.asked : SOON.finished;
}

/** A Mate's question where to start its work, which its own title says whole. */
const startQuestionOf = ({ name, startQuestion }: WaitingMate) =>
  mateStartQuestion(startQuestion === true ? "start" : undefined, false, name);

/** A Mate's plan or question is answered in place only where its conversation is known. */
const answerAct = ({ mate }: WaitingMateItem): NeedsYouAct =>
  mate.environmentId === undefined || mate.threadId === undefined
    ? GO
    : { press: "open", body: "answer" };

/** What a stopped operation does and on which project; two removals differ only by the second. */
const operationWords = ({ what, place }: WaitingOperation): string | undefined =>
  what === undefined || place === undefined ? what : `${what} (${place})`;

/** Where a read ask is answered: its row on its application's Access tab. */
export function readAccessLocation({ place, sourceKey }: ItemOf<"read-access">) {
  if (place === undefined) return undefined;
  return {
    to: "/group/$groupId/settings",
    params: { groupId: place.appId },
    search: { tab: "access" },
    hash: `read-ask-${sourceKey}`,
  } as const;
}

const readAskWords = ({ person, place }: ItemOf<"read-access">) =>
  `${person?.called ?? "Somebody"} asks to read ${place === undefined ? "a place" : environmentTitle(place.kind, place.name)}`;

/** The one table of what waits: a new kind is one entry here. */
const KINDS: { readonly [K in Kind]: WaitKind<ItemOf<K>> } = {
  release: {
    groupId: ({ release }) => release.groupId,
    place: ({ release }) => release.name,
    soon: () => SOON.release,
    label: (item) => (item.release.outcome === "release-unknown" ? waitingPhrase(item) : undefined),
    phrase: ({ release }) =>
      release.outcome === "release-unknown"
        ? `Check ${release.name}'s release`
        : `Release ${release.name} again`,
    row: ({ release }) => ({
      title:
        release.missed !== undefined
          ? releaseMissedWords(release.tag, release.missed)
          : release.outcome === "release-unknown"
            ? `Deploy status unknown for ${release.tag}`
            : `Release ${release.tag} failed`,
      word: NEED_WORDS.seeWhy,
    }),
  },
  "read-access": {
    groupId: ({ place }) => place?.appId,
    place: ({ appName }) => appName ?? "your organization",
    soon: () => SOON.asked,
    phrase: readAskWords,
    row: (item) => ({ title: readAskWords(item), word: NEED_WORDS.review }),
  },
  "release-asked": {
    groupId: ({ asked }) => asked.groupId,
    place: ({ asked }) => asked.name,
    soon: () => SOON.asked,
    phrase: ({ asked }) => `Review ${asked.name}'s release`,
    row: ({ asked }) => ({
      title: releaseAskWords(asked),
      word: NEED_WORDS.review,
    }),
  },
  "old-key": {
    groupId: ({ oldKey }) => oldKey.groupId,
    place: ({ oldKey }) => oldKey.appName,
    soon: () => SOON.finished,
    phrase: ({ oldKey }) => `Delete ${crewPossessive(oldKey.name)} old key`,
    row: ({ oldKey }) => ({
      title: `${oldKey.name} no longer uses its old key, but it still works in Zerops`,
      word: NEED_WORDS.deleteKey,
    }),
  },
  work: {
    groupId: ({ change }) => change.groupId,
    place: ({ change }) => change.appName,
    soon: changeSoon,
    phrase: (item) => changeNeedPhrase(item, item.change.title),
    // A person who asks by name says so: "Kim asks you to merge: …", their picture leading it.
    row: ({ change }) => ({
      title:
        change.askedBy === undefined
          ? `Change #${String(change.number)}: ${change.title}`
          : askedWords(change.askedBy, change),
      word: changeNeedWord(change),
    }),
  },
  task: {
    projectId: ({ task }) => task.projectId,
    place: ({ task }) => task.name,
    soon: () => SOON.stuck,
    phrase: ({ task }) => `Answer ${task.name}`,
    row: ({ task }) => ({
      title: `${task.name} asks about your task: ${task.title}`,
      word: NEED_WORDS.answer,
    }),
  },
  asked: {
    groupId: ({ board }) => board.appId,
    place: ({ board }) => board.appName,
    soon: () => SOON.stuck,
    phrase: ({ board }) => `Answer ${crewPossessive(board.appName)} task`,
    row: ({ board }) => ({
      title: `Your task has a question: ${board.title}`,
      word: NEED_WORDS.answer,
    }),
  },
  held: {
    groupId: ({ board }) => board.appId,
    place: ({ board }) => board.appName,
    soon: ({ need }) => (need === "approve" ? SOON.asked : SOON.stuck),
    phrase: ({ board, need }) => workNeedPhrase(need, `${crewPossessive(board.appName)} task`),
    row: ({ board, need }) => ({
      title: `${HELD_WORDS[need] ?? "Your task waits for you"}: ${board.title}`,
      word: workNeedWord(need),
    }),
  },
  crew: {
    projectId: ({ crew }) => crew.projectId,
    place: ({ crew }) => crew.mateName,
    soon: ({ crew }) => (crew.need.kind === "ready" ? SOON.finished : SOON.stuck),
    phrase: ({ crew }) => crewNeedAct(crew.crewmate.name, crew.need).phrase,
    // Whose crew, who in it asks and on which piece, the crewmate's face leading it.
    row: ({ crew }) => ({
      title: `${crewPossessive(crew.mateName)} crew: ${crewAskWords(crew.crewmate.name, crew.need, crew.title)}`,
      word: crewNeedAct(crew.crewmate.name, crew.need).word,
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
    row: ({ mate }) => {
      const { change } = mate;
      const { single, whose } = mateWorkWords(mate);
      return {
        title:
          change === undefined || !single
            ? `${whose} ready`
            : change.askedBy === undefined
              ? `${whose}: ${change.title}`
              : askedWords(change.askedBy, change),
        word: changeNeedWord(change),
      };
    },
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
    // Its words are read where the row opens, before Accept.
    row: ({ mate }) => ({
      title: `${mate.name} has a plan for you to accept`,
      word: NEED_WORDS.seePlan,
    }),
    act: answerAct,
    label: ({ mate }, where) => `See ${mate.name}'s plan in ${where}`,
  },
  question: {
    ...ofMate,
    soon: () => SOON.stuck,
    phrase: ({ mate }) =>
      mate.held === undefined
        ? (startQuestionOf(mate)?.title ?? `Answer ${mate.name}`)
        : heldWords(mate.name, mate.held),
    row: ({ mate }) =>
      mate.held === undefined
        ? {
            title:
              startQuestionOf(mate)?.title ??
              (mate.text === undefined
                ? `${asksWords(mate.name)} you`
                : `${asksWords(mate.name)}: ${mate.text}`),
            word: NEED_WORDS.answer,
          }
        : { title: heldWords(mate.name, mate.held), word: NEED_WORDS.open },
    act: (item) => (item.mate.held === undefined ? answerAct(item) : GO),
    label: ({ mate }, where) =>
      mate.held === undefined ? `Answer ${mate.name} in ${where}` : `Open ${mate.name} in ${where}`,
  },
  // A question about a repository's GitHub its own person may not answer: its card, where it stands.
  repo: {
    ...ofMate,
    soon: () => SOON.stuck,
    phrase: ({ mate }) => `${mate.repo?.stopped === true ? "Start" : "Answer"} ${mate.name}`,
    row: ({ mate }) =>
      mate.repo?.stopped === true
        ? { title: `${repoAskWords(mate)} · ${mate.name} is stopped`, word: NEED_WORDS.open }
        : { title: repoAskWords(mate), word: NEED_WORDS.answer },
    act: () => GO,
    label: ({ mate }, where) =>
      `${mate.repo?.stopped === true ? "Open" : "Answer"} ${mate.name} in ${where}`,
  },
  // A Mate's question to another Mate: its card, whole, with its own Send.
  send: {
    ...ofMate,
    soon: () => SOON.asked,
    phrase: ({ mate }) => `Send ${crewPossessive(mate.name)} question`,
    row: ({ mate }) => ({
      title: `${mate.name} wants to ask ${mate.send?.to ?? "another Mate"}`,
      word: NEED_WORDS.send,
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
    row: ({ mate }) => ({
      title:
        mate.text === undefined ? `${mate.name} replied` : `${mate.name} replied · ${mate.text}`,
      word: NEED_WORDS.readReply,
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
    // Who gave the Mate what; Take takes it into the Mate. A stopped Mate takes nothing: the press
    // opens it, where Start is.
    row: ({ mate: { given, name } }) => ({
      title: `${givenWords(name, given)}${given?.stopped === true ? ` · ${name} is stopped` : ""}`,
      word:
        given?.stopped === true
          ? NEED_WORDS.open
          : given?.signIn === true
            ? NEED_WORDS.signIn
            : workNeedWord("take"),
    }),
    label: ({ mate: { given, name } }, where) =>
      given?.stopped === true
        ? `Open ${name}, in ${where}`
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
    row: ({ mate }) => ({
      title: mate.text ?? `${mate.name} stopped`,
      word: stoppedByRefusal(mate) ? NEED_WORDS.seeWhy : WORK_PRESS_WORDS.fix(mate.name),
    }),
    label: ({ mate }, where) =>
      stoppedByRefusal(mate)
        ? `See why ${mate.name} stopped in ${where}`
        : `Ask ${mate.name} to fix it in ${where}`,
  },
  // A schedule it proposes: the card in its conversation, which starts it.
  schedule: {
    ...ofMate,
    soon: () => SOON.asked,
    phrase: ({ mate }) => `Review ${crewPossessive(mate.name)} schedule`,
    row: ({ mate }) => ({ title: scheduleAskWords(mate), word: NEED_WORDS.review }),
  },
  // A change it proposes: the card in its conversation, which decides it.
  proposal: {
    ...ofMate,
    soon: () => SOON.asked,
    phrase: ({ mate }) => `Review what ${mate.name} proposes`,
    row: ({ mate }) => ({
      title: mate.proposal?.title ?? `${mate.name} proposes a change`,
      word: NEED_WORDS.review,
    }),
  },
  services: {
    ...ofMate,
    soon: () => SOON.stuck,
    phrase: ({ services }) => services.phrase,
    row: ({ services }) => ({ title: services.title, word: services.label }),
  },
  "mate-key": {
    ...ofMate,
    soon: () => SOON.keys,
    phrase: ({ mate }) => `Hand over ${mate.name}`,
    row: ({ mate }) => ({
      title: mate.keyWithoutProject
        ? `${mateKeyRefusedLine(mate.name, true)} If the key is gone, hand it over`
        : `Zerops refused ${crewPossessive(mate.name)} key. Hand it over to connect it again`,
      word: NEED_WORDS.handOver,
    }),
    label: ({ mate }, where) => `Hand over ${mate.name}, in ${where}`,
  },
  connection: {
    place: () => "your organization",
    soon: () => SOON.stuck,
    phrase: connectionPhrase,
    row: (item) => ({
      title: `Merging waits. ${connectionPhrase(item)}.`,
      word: resumableInstallation(item) === undefined ? NEED_WORDS.open : NEED_WORDS.resume,
    }),
  },
  installation: {
    place: () => "your organization",
    soon: () => SOON.asked,
    phrase: ({ account }) => `Accept ${account ?? "a GitHub account"}`,
    row: ({ account, unclear, connection }) => ({
      title:
        connection !== undefined
          ? `Accept the GitHub installation${account ? ` on ${account}` : ""} for ${countWords(connection.count, "repository", "repositories")}.`
          : account === undefined
            ? "A GitHub account added Mate and waits for your OK"
            : `${account} added Mate on GitHub and waits for your OK`,
      word: unclear ? NEED_WORDS.open : NEED_WORDS.accept,
    }),
  },
  "model-key": {
    place: () => "your organization",
    soon: () => SOON.keys,
    phrase: ({ provider }) => `Replace the ${provider} key`,
    row: ({ provider }) => ({
      title: `${provider} refused the organization's API key`,
      word: NEED_WORDS.replaceKey,
    }),
  },
  "voice-ask": {
    place: () => "your organization",
    soon: () => SOON.asked,
    phrase: () => "Turn on voice",
    row: ({ people }) => ({
      title: voiceAskWords(people.map(({ called }) => called)),
      word: "Turn on voice",
    }),
  },
  "voice-key": {
    place: () => "your organization",
    soon: () => SOON.keys,
    phrase: ({ need }) =>
      need === "replace" ? "Replace the voice key" : "Check the voice key’s limit",
    row: ({ need }) => ({
      title:
        need === "replace"
          ? voiceKeyWords("the organization", { reason: "key-refused" })
          : voiceKeyWords("the organization", { reason: "no-credit" }),
      word: need === "replace" ? "Replace it" : "Check it",
    }),
  },
  "pictures-ask": {
    place: () => "your organization",
    soon: () => SOON.asked,
    phrase: () => "Turn on pictures",
    row: ({ people }) => ({
      title: picturesAskWords(people.map(({ called }) => called)),
      word: "Turn on pictures",
    }),
  },
  "pictures-key": {
    place: () => "your organization",
    soon: () => SOON.keys,
    phrase: ({ need }) =>
      need === "replace" ? "Replace the OpenRouter key" : "Add credit at OpenRouter",
    row: ({ need }) => ({
      title: picturesKeyWords(
        "the organization’s key",
        need === "replace" ? "key-refused" : "no-credit",
      ),
      word: need === "replace" ? "Replace it" : "Add credit",
    }),
  },
  operation: {
    place: ({ operation }) => operation.place ?? "your organization",
    soon: () => SOON.stuck,
    phrase: ({ operation }) => {
      const { press } = waitingWords(operation.code);
      const does = operationWords(operation);
      return does === undefined ? press : `${press}: ${does}`;
    },
    row: ({ operation }) => ({
      title: `${operationWords(operation) ?? "Something you started"} waits for you`,
      word: waitingWords(operation.code).press,
    }),
    label: ({ operation }, where) =>
      `${waitingWords(operation.code).press} in ${where}: ${operation.what ?? "Something you started"} waits for you`,
  },
  "sign-in": {
    ...ofMate,
    soon: () => SOON.stuck,
    phrase: ({ mate }) => `Sign ${mate.name} in`,
    row: ({ mate }) => ({
      title: mate.text ?? needsSignIn(mate.name),
      word: NEED_WORDS.signIn,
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

/** What its press does (`NeedsYouAct`). */
export const waitingAct = (item: WaitingItem): NeedsYouAct => kindOf(item).act?.(item) ?? GO;

/** A Needs-you item as its row says it (`NeedsYouRow`). */
export const needsYouRow = (item: WaitingItem): NeedsYouRow & { readonly word: string } =>
  kindOf(item).row(item);

/** What a Mate's chat asks, told away from its list: who leads, what they ask stands under it. */
export interface WaitNotice {
  readonly title: string;
  readonly body?: string | undefined;
  /** Its press. */
  readonly word: string;
  /** Whether it holds what is asked; a question's words may come after the ask itself. */
  readonly said: boolean;
}

/**
 * A Mate's wait as a notice says it: its row's words in parts, the Mate by its own name alone.
 * A wait that is not the viewer's to end (`yours` false, a colleague's Mate) only opens.
 */
export function waitingNotice(item: WaitingMateItem, yours: boolean): WaitNotice {
  const names = askedMateNames({ mateName: item.mate.name });
  const mate = { ...item.mate, name: names.mate || item.mate.name };
  const { title, word } = needsYouRow({ ...item, mate });
  const press = yours ? word : NEED_WORDS.open;
  if (item.kind === "plan")
    return { title: yours ? title : `${mate.name} has a plan`, word: press, said: true };
  if (item.kind !== "question" || mate.held !== undefined || mate.startQuestion === true)
    return { title, word: press, said: true };
  if (mate.text === undefined)
    return { title: yours ? title : asksWords(mate.name), word: press, said: false };
  return { title: asksWords(mate.name), body: mate.text, word: press, said: true };
}

/** Its press named for a screen reader. */
export function waitingLabel(item: WaitingItem): string {
  const kind = kindOf(item);
  const where = kind.place(item);
  const label = kind.label?.(item, where);
  if (label !== undefined) return label;
  const { title, word } = needsYouRow(item);
  return `${word} in ${where}: ${title}`;
}
