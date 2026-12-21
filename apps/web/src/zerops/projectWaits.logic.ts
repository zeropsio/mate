/**
 * What waits on the viewer in one project, as its card's Needs you says it: whoever wants it, what
 * it is about, in which order, and its one press. Read off the one list (`waiting.logic`), so the
 * menu, the overview's count and the card agree.
 *
 * Pure: no React, no clock of its own.
 */
import { mateStartQuestion, type GroupFlow } from "@t3tools/client-runtime/zerops";
import type { NeedsYouPerson } from "@t3tools/client-runtime/data";
import { crewPossessive } from "@t3tools/client-runtime/zerops/crew/phrases";
import { needsSignIn } from "@t3tools/client-runtime/zerops/signInWords";
import { workNeedWord } from "@t3tools/client-runtime/zerops/work/workStep";

import {
  changeNeedPhrase,
  givenWords,
  isMateWait,
  mateWorkWords,
  needsYouList,
  needsYouRow,
  releaseAskWords,
  stoppedByKey,
  waitingGroupId,
  waitingProjectId,
  waitLabel,
  type WaitingChange,
  type WaitingItem,
  type WaitingMate,
} from "./waiting.logic";

/**
 * One thing in a project that waits on the viewer: whoever wants it of them (a person, a Mate, its
 * crew, the Board) and whatever it is (a question, a task, a merge, a release), or the changes one
 * press frees together (`SharedHold`), said once and counted.
 */
export type ProjectWait =
  | { readonly kind: "one"; readonly key: string; readonly item: WaitingItem }
  | {
      readonly kind: "hold";
      readonly key: string;
      /** Needs you's row of it: its hold, its press and the changes it holds. */
      readonly entry: Extract<
        ReturnType<typeof needsYouList>["work"][number],
        { readonly kind: "hold" }
      >;
    };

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

/**
 * How soon a wait needs the viewer: a release of theirs that failed; then whoever cannot go on
 * without them; then what somebody asks of them; then finished work to check.
 */
function waitRank(wait: ProjectWait): number {
  if (wait.kind === "hold") return 3;
  const { item } = wait;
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

/**
 * What waits on the viewer in one project, everything Needs you counts there (`needsYouList`), the
 * most urgent first (`waitRank`), else in its order; the changes one press frees together stand as
 * one wait.
 */
export function projectWaits(input: {
  readonly items: ReadonlyArray<WaitingItem>;
  /** The project's flow: its id and its Mates. */
  readonly flow: Pick<GroupFlow, "groupId"> & {
    readonly mates: ReadonlyArray<{ readonly projectId: string }>;
  };
}): ReadonlyArray<ProjectWait> {
  const { groupId } = input.flow;
  const mates = new Set(input.flow.mates.map((mate) => mate.projectId));
  const list = needsYouList(input.items);
  const one = (item: WaitingItem): ReadonlyArray<ProjectWait> =>
    waitingGroupId(item) === groupId || mates.has(waitingProjectId(item) ?? "")
      ? [{ kind: "one", key: item.key, item }]
      : [];
  return [
    ...list.work.flatMap((entry): ReadonlyArray<ProjectWait> =>
      entry.kind === "one"
        ? one(entry.item)
        : entry.groupId === groupId
          ? [{ kind: "hold", key: entry.key, entry }]
          : [],
    ),
    ...[...list.signIns.shown, ...list.signIns.folded].flatMap(({ item }) => one(item)),
  ].toSorted((left, right) => waitRank(left) - waitRank(right));
}

/**
 * Whether a Mate's sign-in stands among what waits on the viewer, so its project's card asks it in
 * Needs you with its press (`projectWaits`): its own, or a change of its whose press is its Sign in.
 * The Mate's own row then says nothing of it.
 */
export function signInAsked(items: ReadonlyArray<WaitingItem>, projectId: string): boolean {
  return items.some(
    (item) =>
      isMateWait(item) &&
      item.mate.projectId === projectId &&
      (item.kind === "sign-in" || item.mate.change?.signIn === true),
  );
}

/** What waits, in a sentence that starts with who wants it, and never says its press's word. */
function waitText(item: WaitingItem): string {
  switch (item.kind) {
    case "release":
      return needsYouRow(item).title;
    case "release-asked":
      return releaseAskWords(item.asked);
    case "work":
      return item.change.askedBy === undefined
        ? `Change #${String(item.change.number)}: ${item.change.title}`
        : askedWords(item.change.askedBy, item.change);
    case "task":
      return `${item.task.name} asks about your task: ${item.task.title}`;
    case "asked":
      return `Your task has a question: ${item.board.title}`;
    case "held":
      return `${HELD_WORDS[item.need] ?? "Your task waits for you"}: ${item.board.title}`;
    case "crew":
      return `${crewPossessive(item.crew.mateName)} crew: ${needsYouRow(item).title}`;
    case "change": {
      const { change } = item.mate;
      if (change?.askedBy !== undefined) return askedWords(change.askedBy, change);
      if (change?.line !== undefined) return `${item.mate.name}: ${change.line}`;
      const work = mateWorkWords(item.mate);
      return !work.single
        ? `${work.whose} ready`
        : change === undefined
          ? `A ${work.words} from ${item.mate.name} ready`
          : `${work.whose}: ${change.title}`;
    }
    case "question": {
      const { name, text } = item.mate;
      return (
        mateStartQuestion(item.mate.startQuestion === true ? "start" : undefined, true, name)
          ?.title ?? (text === undefined ? `${name} asks you` : `${name} asks: ${text}`)
      );
    }
    case "plan":
      return `${item.mate.name} has a plan for you to accept`;
    case "failed":
      return stoppedByKey(item.mate)
        ? `${item.mate.name}'s API key was refused`
        : `${item.mate.name} failed`;
    case "sign-in":
      return needsSignIn(item.mate.name);
    case "replied":
      return item.mate.text === undefined
        ? `${item.mate.name} replied`
        : `${item.mate.name} replied · ${item.mate.text}`;
    // A stopped Mate is said once, on its own row with its Start: the task still takes into it.
    case "given":
      return givenWords(item.mate.name, item.mate.given);
  }
}

/** A change somebody asked the viewer for by name: "Kim asks you to merge: Gift cards". */
const askedWords = (by: NeedsYouPerson, change: WaitingChange): string =>
  `${by.called} asks you to ${workNeedWord(change.need ?? "merge").toLowerCase()}: ${change.title}`;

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

/** Why a task on the Board waits on the viewer, by what HQ asks of them. */
const HELD_WORDS: Partial<Record<Extract<WaitingItem, { kind: "held" }>["need"], string>> = {
  "broken-need": "Your task waits on one that failed",
  retry: "Your task failed",
  approve: "A task from outside",
  "mark-done": "Your task has a reply",
};

/**
 * A wait in words, beside its verb: who wants what of the viewer — "Juno asks: …", "Kim asks you to
 * release: …" — in one sentence, and its one press.
 */
export function projectWaitWords(wait: ProjectWait): {
  readonly text: string;
  readonly verb: string;
} {
  // The card is the project: the hold says its cause and what it holds, its press frees them all.
  if (wait.kind === "hold")
    return {
      text: `${wait.entry.hold.cause} · ${String(wait.entry.items.length)} changes wait`,
      verb: wait.entry.word,
    };
  const { item } = wait;
  return {
    text: waitText(item),
    verb: isMateWait(item) ? waitLabel(item) : needsYouRow(item).word,
  };
}

/** A wait's verb named for a screen reader: whose, and in which project. */
export function projectWaitLabel(wait: ProjectWait, project: string): string {
  if (wait.kind === "hold") return wait.entry.phrase;
  const { item } = wait;
  if (!isMateWait(item)) return `${needsYouRow(item).word} in ${project}: ${waitText(item)}`;
  const { name, given } = item.mate;
  switch (item.kind) {
    // Two changes of one Mate wait side by side: each press names its own.
    case "change": {
      const { change } = item.mate;
      const work = mateWorkWords(item.mate);
      const said = `${changeNeedPhrase(item, work.whose)} in ${project}`;
      return work.single && change !== undefined ? `${said}: ${change.title}` : said;
    }
    case "question":
      return `Answer ${name} in ${project}`;
    case "plan":
      return `See ${name}'s plan in ${project}`;
    case "failed":
      return stoppedByKey(item.mate)
        ? `See why ${name} stopped in ${project}`
        : `Ask ${name} to fix it in ${project}`;
    case "sign-in":
      return `Sign ${name} in, in ${project}`;
    case "replied":
      return `Open ${name}'s reply in ${project}`;
    case "given":
      return given?.signIn === true
        ? `Sign ${name} in, in ${project}`
        : `Take ${given?.title ?? "the task"} into ${name}, in ${project}`;
  }
}
