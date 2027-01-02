/** Words and action targets for the web's Needs you rows. */
import type { NeedsYouItem, NeedsYouPerson } from "@t3tools/client-runtime/data";
import type { GitMiss } from "@t3tools/client-runtime/zerops";
import type { MateMarkState, MateShapeId, MateTintId } from "@t3tools/shared/brand";
import type { HqWaitRule } from "@t3tools/shared/hqStream";
import type { ThreadStatusKind } from "@t3tools/shared/threadStatus";
import { NEEDS_YOU_WORD } from "@t3tools/client-runtime/zerops/phaseWords";
import {
  sameHold,
  sharedHold,
  workNeedPhrase,
  workNeedWord,
  type SharedHold,
} from "@t3tools/client-runtime/zerops/work/workStep";
import type { HqWorkAsk } from "@t3tools/shared/hqWork";
import {
  SOON,
  waitingChangeOf,
  waitingGroupId,
  waitingProjectId,
  isSignInAgain,
  needsYouRow,
  waitingAct,
  waitingLabel,
  waitingPhrase,
  waitingSoon,
  type NeedsYouAct,
  type NeedsYouRow,
} from "./waitingKinds";

/**
 * A Mate's question on a Board task the viewer answers: the task, and which question (`at`, HQ's
 * `askedAt`; `basis`, the task's mark their answer says back).
 */
export interface TaskAnswer {
  readonly appId: string;
  readonly taskId: string;
  readonly at: string;
  readonly basis?: string | undefined;
}

/** A Board task that waits on the viewer, with its application's name. */
export interface BoardWait extends TaskAnswer {
  readonly appName: string;
  readonly title: string;
}

/**
 * What waits in a Mate's own conversation: its plan, its question, its stop, its change, its sign-in,
 * its reply to a task the viewer took, which HQ asks them to mark done (`mark-done`), its question to
 * another Mate that goes once a person sends it, its question about a repository's GitHub that only
 * an Owner or Admin may answer (`repo`), a task
 * somebody put for it on the Board, which HQ asks its owner to take (`take`), a schedule or a
 * change it proposes on a card, or its key Zerops refuses, which a hand-over makes anew (`mate-key`).
 */
export type WaitingKind =
  | "plan"
  | "question"
  | "failed"
  | "change"
  | "sign-in"
  | "replied"
  | "given"
  | "send"
  | "repo"
  | "schedule"
  | "proposal"
  | "mate-key";

/**
 * A task somebody put on the Board for the viewer's own Mate: who put it, and the task the one
 * press takes into that Mate.
 */
export interface WaitingGiven {
  readonly appId: string;
  readonly taskId: string;
  readonly title: string;
  /** The mark of the words shown, which its Take names. */
  readonly wordsMark?: string | undefined;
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
  /** The repository whose one press frees every change held alike, as HQ's row says (`HqWait.repo`). */
  readonly repository?: string | undefined;
  readonly number: number;
  readonly title: string;
  /** What HQ's Work ask needs of the person on it (`workNeedWord`). */
  readonly need?: HqWorkAsk["kind"] | undefined;
  /** Who asked the person for it by name, as the author of a change asks one merger. */
  readonly askedBy?: NeedsYouPerson | undefined;
  readonly decline?: HqWorkAsk["decline"];
  readonly askedAt?: string | undefined;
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
  /** The person's own Chief, whose face is the mark. */
  readonly chief?: true | undefined;
  readonly face: MateMarkState;
  readonly kind: WaitingKind | "services";
  /** Its words for it: the question, the plan, its stopped line, the change's title, the sign-in. */
  readonly text?: string | undefined;
  /** The raw error its run broke off on, for the fix request it sends; never shown as its line. */
  readonly error?: string | undefined;
  readonly startQuestion?: true;
  /** What its sign-in needs: its first, while it is set up, or again, its agent's sign-in gone. */
  readonly signInNeed?: Extract<NeedsYouItem, { readonly kind: "sign-in" }>["need"] | undefined;
  /** The key Zerops refused has no access to its project, or is gone. */
  readonly keyWithoutProject?: true | undefined;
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
  /** Its last words (`ZeropsAgentActivity.snippet`): the reply a `replied` wait opens to. */
  readonly reply?: string | undefined;
  /** The question to another Mate a `send` wait is about: its card's proposal, and who it asks. */
  readonly send?: { readonly proposalId: string; readonly to: string } | undefined;
  /** The question about a repository's GitHub a `repo` wait is about: its origin, or to connect it. */
  readonly repo?:
    | { readonly on: "origin" | "mirror"; readonly name: string; readonly stopped?: true }
    | undefined;
  /** What its question asks of a repository, where the viewer may not answer it: an Owner or Admin does. */
  readonly held?: WaitingMate["repo"];
  /** The schedule a `schedule` wait proposes: its name, and when it would run where that is read. */
  readonly schedule?: { readonly name: string; readonly rule?: HqWaitRule | undefined } | undefined;
  /** The change a `proposal` wait asks about: its card's proposal, and what it would do in HQ's words. */
  readonly proposal?: { readonly id: string; readonly title: string } | undefined;
  /** The Board's task a `replied` wait is about, which its Mark done marks. */
  readonly boardTask?:
    | {
        readonly appId: string;
        readonly taskId: string;
        /** The take its ask was listed for; absent from an older HQ. */
        readonly basis?: string;
      }
    | undefined;
}

/** A release that the viewer needs to check. */
export interface WaitingRelease {
  readonly groupId: string;
  readonly name: string;
  readonly outcome: Extract<NeedsYouItem, { tag: string }>["kind"];
  readonly tag: string;
  /** To a Git production: how much of it was not pushed. */
  readonly missed?: GitMiss;
}

/** Merged work people asked the viewer to put live: one release carries it all. */
export interface WaitingReleaseAsk {
  readonly groupId: string;
  /** Its project's name. */
  readonly name: string;
  readonly by: ReadonlyArray<NeedsYouPerson>;
  /** What one Not now answers: each request, by when it asked the viewer. */
  readonly requests: ReadonlyArray<{ readonly by: string; readonly at: string }>;
  /** How many merged changes they want live. */
  readonly count: number;
  /** The change's title, where they ask for one alone. */
  readonly title?: string | undefined;
}

/** The key a handed-over Mate had, still valid in Zerops: the viewer, an Owner, deletes it. */
export interface WaitingOldKey extends Pick<
  WaitingMate,
  "projectId" | "name" | "tint" | "shape" | "chief"
> {
  readonly groupId: string;
  /** Its project's name. */
  readonly appName: string;
  /** The deletion that waits for them (`mate_key_deletion`). */
  readonly operationId: string;
}

/** An operation the viewer started that stopped until they continue it. */
export interface WaitingOperation {
  readonly id: string;
  /** What it does, as HQ names it ("Removing Production"). */
  readonly what?: string | undefined;
  /** The project it acts on, by name: two of one kind are told apart by it. */
  readonly place?: string | undefined;
  /** When it stopped: one that waits again after a Continue is another wait. */
  readonly since?: string | undefined;
  /** Why it waits, HQ's failure code (`waitingWords`). */
  readonly code: string;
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
export type WaitingCrewNeed = {
  /** The crew that waits, where the Mate names it. */
  readonly crewId?: string | undefined;
} & (
  | {
      readonly kind: "row";
      readonly rowId: string;
      readonly row: string;
      /** The dev service the row is about, where the Mate names it. */
      readonly host?: string | undefined;
    }
  | { readonly kind: "chat"; readonly turnId?: string }
  | { readonly kind: "ready"; readonly taskId: string }
);

/** A crew's Needs-you item (`needsYou`'s), as far as what it needs reads it. */
type CrewNeedsYouItem = {
  readonly sourceKey: string;
  readonly crewId?: string | undefined;
} & (
  | {
      readonly need: "attention";
      readonly code: string;
      readonly host?: string | undefined;
    }
  | { readonly need: "chat"; readonly turnId: string | undefined }
  | { readonly need: "ready" }
);

/** What a crew's Needs-you item needs of the viewer, as its row and its notice read it. */
export function crewWaitingNeed(item: CrewNeedsYouItem): WaitingCrewNeed {
  const crew = item.crewId === undefined ? {} : { crewId: item.crewId };
  switch (item.need) {
    case "attention":
      return {
        ...crew,
        kind: "row",
        rowId: item.sourceKey,
        row: item.code,
        ...(item.host === undefined ? {} : { host: item.host }),
      };
    case "ready":
      return { ...crew, kind: "ready", taskId: item.sourceKey };
    case "chat":
      return {
        ...crew,
        kind: "chat",
        ...(item.turnId === undefined ? {} : { turnId: item.turnId }),
      };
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
  /** The application whose Board it is on, where its sheet opens and it is answered. */
  readonly appId: string;
}

/** `since`: when it began asking, where that is known (HQ's ask, a Mate's question). */
export type WaitingItem = {
  readonly since?: string | undefined;
} & (
  | {
      readonly kind: "services";
      readonly key: string;
      readonly mate: WaitingMate;
      readonly services: Extract<NeedsYouItem, { kind: "services" }>["services"];
    }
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
  | (Extract<NeedsYouItem, { kind: "read-access" }> & {
      readonly key: string;
      readonly appName: string | undefined;
    })
  | { readonly kind: "release-asked"; readonly key: string; readonly asked: WaitingReleaseAsk }
  | { readonly kind: "old-key"; readonly key: string; readonly oldKey: WaitingOldKey }
  | (Extract<NeedsYouItem, { kind: "connection" }> & { readonly key: string })
  /** A GitHub account Mate was added on, for an Owner or Admin to accept: its installation's id. */
  | {
      readonly kind: "installation";
      readonly key: string;
      readonly installationId: string;
      readonly connection?: Extract<NeedsYouItem, { kind: "installation" }>["connection"];
      readonly account?: string | undefined;
      /** Its row cannot tell it from another: it is accepted in Settings, which names its app. */
      readonly unclear: boolean;
    }
  /** The organization's key a model provider refuses, by the provider's name. */
  | { readonly kind: "model-key"; readonly key: string; readonly provider: string }
  /** Who asks for voice on the organization's key, one press for all of them. */
  | {
      readonly kind: "voice-ask";
      readonly key: string;
      readonly people: ReadonlyArray<NeedsYouPerson>;
    }
  | {
      readonly kind: "voice-key";
      readonly key: string;
      readonly need: "replace" | "raise-limit";
    }
  /** Who asks for pictures on the organization's key, one press for all of them. */
  | {
      readonly kind: "pictures-ask";
      readonly key: string;
      readonly people: ReadonlyArray<NeedsYouPerson>;
    }
  | {
      readonly kind: "pictures-key";
      readonly key: string;
      readonly need: "replace" | "raise-limit";
    }
  | { readonly kind: "operation"; readonly key: string; readonly operation: WaitingOperation }
);

/** What waits in a Mate's own conversation: its plan, question, error, changes or sign-in. */
export type WaitingMateItem = Extract<WaitingItem, { readonly mate: WaitingMate }>;

export function isMateWait(item: WaitingItem): item is WaitingMateItem {
  return "mate" in item;
}

/** Whether it waits in the organization itself, on a card of the organization's name. */
export const isOrgWait = (entry: NeedsYouEntry): boolean =>
  entry.kind === "one" &&
  (ORG_WAITS.has(entry.item.kind) ||
    (entry.item.kind === "read-access" && entry.item.place === undefined));

const ORG_WAITS: ReadonlySet<WaitingItem["kind"]> = new Set([
  "connection",
  "installation",
  "model-key",
  "voice-ask",
  "voice-key",
  "pictures-ask",
  "pictures-key",
  "operation",
]);

/** The Needs you row drawn for an owner's conversation question. */
export function waitingKindOf(kind: ThreadStatusKind | undefined): "failed" | "plan" | "question" {
  if (kind === "failed") return "failed";
  return kind === "planReady" ? "plan" : "question";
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
      /** The project whose changes it holds. */
      readonly groupId: string;
      /** The hold's cause and what it holds, counted. */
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

export function needsYouFigure(count: number): string {
  return count > 99 ? "99+" : String(count);
}

/** A hold's press beside its cause, which already says GitHub: the act alone. */
const HOLD_PRESSES: Partial<Record<HqWorkAsk["kind"], string>> = {
  reconnect: "Reconnect",
  disconnect: "Disconnect",
};

/** When an entry began asking, newest the greatest; one that asks now (no time told) newest of all. */
function askedAt(entry: NeedsYouEntry): number {
  const since =
    entry.kind === "hold"
      ? entry.items.map(({ item }) => item.since).find((at) => at !== undefined)
      : entry.item.since;
  const at = since === undefined ? Number.NaN : Date.parse(since);
  return Number.isNaN(at) ? Number.POSITIVE_INFINITY : at;
}

/** Everybody who asks for one use in one item, in the place of the first: one key answers them all. */
function asksAsOne(
  items: ReadonlyArray<WaitingItem>,
  kind: "voice-ask" | "pictures-ask",
): ReadonlyArray<WaitingItem> {
  const people = items.flatMap((item) => (item.kind === kind ? item.people : []));
  const first = items.find((item) => item.kind === kind);
  return items.flatMap((item): ReadonlyArray<WaitingItem> => {
    if (item.kind !== kind) return [item];
    return item === first ? [{ ...item, people }] : [];
  });
}

/** `NeedsYouList`, from what waits in its order. */
export function needsYouList(waits: ReadonlyArray<WaitingItem>): NeedsYouList {
  const items = asksAsOne(asksAsOne(waits, "voice-ask"), "pictures-ask");
  // The changes of one project held alike (`sameHold`): one press frees them all, whatever stop
  // each stands at, so the project's one hold is one row however much of its Work is read.
  const groups: Array<{
    readonly change: WaitingChange;
    readonly hold: SharedHold;
    readonly items: Array<WaitingItem>;
  }> = [];
  const groupOf = new Map<WaitingItem, (typeof groups)[number]>();
  for (const item of items) {
    const change = waitingChangeOf(item);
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
      title: `${hold.cause} · ${counted} wait`,
      word: HOLD_PRESSES[hold.need] ?? workNeedWord(hold.need),
      phrase: workNeedPhrase(hold.need, `${counted} of ${change.appName}`),
      items: group.items.map((held) => ({ item: held, row: { ...needsYouRow(held), word: null } })),
    });
  }
  // The most urgent first (`SOON`), newest first inside each, the list's order kept on a tie.
  const ordered = work
    .map((entry, at) => ({
      entry,
      at,
      rank: entry.kind === "hold" ? SOON.stuck : waitingSoon(entry.item),
      since: askedAt(entry),
    }))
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

/** Every entry of Needs you, in the list's order; sign-ins again come last, as the list says them. */
export const needsYouEntries = (list: NeedsYouList): ReadonlyArray<NeedsYouEntry> => [
  ...list.work,
  ...[...list.signIns.shown, ...list.signIns.folded].map((row): NeedsYouEntry => ({
    kind: "one",
    key: row.item.key,
    ...row,
  })),
];

/**
 * Needs you's entries in one project (`needsYouEntries`): what its card on the overview asks. An
 * item is the project's where it names the project, or its Mate is one of the project's (`mates`);
 * a hold, where it holds the project's changes.
 */
export const needsYouIn = (
  entries: ReadonlyArray<NeedsYouEntry>,
  groupId: string,
  mates: ReadonlySet<string>,
): ReadonlyArray<NeedsYouEntry> =>
  entries.filter((entry) =>
    entry.kind === "hold"
      ? entry.groupId === groupId
      : waitingGroupId(entry.item) === groupId || mates.has(waitingProjectId(entry.item) ?? ""),
  );

/**
 * Whether a Mate's sign-in stands among what waits on the viewer, so its project's card asks it in
 * Needs you with its press (`needsYouIn`): its own, or a change of its whose press is its Sign in.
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

/** What an entry's press does: a hold's goes to the connection that frees its changes. */
export const needsYouAct = (entry: NeedsYouEntry): NeedsYouAct =>
  entry.kind === "hold" ? { press: "go" } : waitingAct(entry.item);

/**
 * A row's press named for a screen reader: its own change or task and where it is, so two asks of
 * one Mate, or of two projects, never stand under one name.
 */
export const projectWaitLabel = (entry: NeedsYouEntry): string =>
  entry.kind === "hold" ? entry.phrase : waitingLabel(entry.item);

/**
 * A row's sentence. An answered question has none any more, so until its row goes it keeps
 * `said`, the one it last showed: an answer never changes the words it was given to. One that now
 * waits for an Owner or Admin says so.
 */
export const needsYouWords = (entry: NeedsYouEntry, said: string | undefined): string => {
  if (entry.kind === "hold") return entry.title;
  const { item, row } = entry;
  const unasked =
    item.kind === "question" && item.mate.text === undefined && item.mate.held === undefined;
  return (unasked ? said : undefined) ?? row.title;
};

/** The change somebody asks the viewer by name to merge, where the row is that ask. */
export function mergeAskedOf(item: WaitingItem): WaitingChange | undefined {
  const change =
    item.kind === "work" ? item.change : item.kind === "change" ? item.mate.change : undefined;
  return change?.need === "merge" && change.askedAt !== undefined ? change : undefined;
}
