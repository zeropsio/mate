/** The activity of the Mates shown in one organization. */
import { heldAskOf } from "./heldAsk.ts";
import type { HqWait } from "@t3tools/shared/hqStream";
import type { MateConversationInput } from "./mateStands.ts";
import type {
  EnvironmentId,
  MateAttention,
  MateInterruption,
  ScopedThreadRef,
  ThreadId,
} from "@t3tools/contracts";
import {
  mainRowOf,
  mainThreadOf,
  type MateLiveView,
  type NavigationConversationRow,
} from "@t3tools/shared/hqMates";
import { rowKind, rowStands, standsKind } from "@t3tools/shared/conversationKind";
import {
  asksPerson,
  mateMarkStateForThread,
  toneIdForKind,
  type ThreadStatusKind,
} from "@t3tools/shared/threadStatus";
import * as Clock from "effect/Clock";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { Atom } from "effect/reactivity";

import { scopedThreadKey, scopeThreadRef } from "../../../environment/scoped.ts";
import { mateLimitAtom } from "../../mateLimitReads.ts";
import {
  accountReadsAtom,
  hqMateOverviewAtom,
  mateAttentionAtom,
  shownAttentionProjectsAtom,
  shownHqMatesAtom,
} from "../../reads.ts";
import {
  isoOf,
  restingActivity,
  rowAgentActivity,
  threadAgentActivity,
  threadStatusPill,
  type AgentActivityReading,
  type AgentActivityThread,
  type ZeropsAgentActivity,
} from "./agentActivity.ts";
import { sameValue } from "../equal.ts";
import type { MateAttentionRead } from "../mateAttention.ts";

const SEEN_ON_SCREEN = "9999-12-31T23:59:59.999Z";
const EMPTY_ACTIVITY: ReadonlyMap<string, ZeropsAgentActivity> = new Map();
const UNDER_WAY: ReadonlySet<ThreadStatusKind> = new Set(["connecting", "working", "monitoring"]);

export const underWay = (kind: ThreadStatusKind): boolean => UNDER_WAY.has(kind);

/** Where Stop, unread and the mute indicator act when the viewer has no socket to the Mate. */
export const shownMateActionTargetsAtom = Atom.make((get) =>
  Object.fromEntries(
    Object.entries(get(shownHqMatesAtom).mates).map(([id, mate]) => {
      const endedAt = mainRowOf(mate)?.latestRun?.endedAt;
      return [
        id,
        {
          environmentId: mate.identity?.environmentId,
          threadId: mainThreadOf(mate),
          completedAt: endedAt == null ? undefined : isoOf(endedAt),
        },
      ];
    }),
  ),
).pipe(Atom.withEquality(sameValue));

/** Tab observations used when reading the account's activity. */
export interface MateActivityView {
  readonly threadShell: (ref: ScopedThreadRef) => Atom.Atom<AgentActivityThread | null>;
  readonly followsShell: (environmentId: EnvironmentId) => Atom.Atom<boolean>;
  readonly visitedAt: (key: string) => Atom.Atom<string | undefined>;
  readonly onScreen: Atom.Atom<string | null>;
  readonly liveStepWords: AgentActivityReading["liveStepWords"];
}

/** Rows and organization lists share the same keyed activity readers. */
export function createMateActivityReaders(view: MateActivityView) {
  const row = Atom.family((scope: string) => {
    const [orgId, projectId] = JSON.parse(scope) as [string, string];
    return Atom.make((get): ZeropsAgentActivity | undefined => {
      if (get(accountReadsAtom)?.orgId !== orgId) return undefined;
      const attention = get(mateAttentionAtom(projectId));
      if (attention.attention === null) return undefined;
      const threadId = activityThreadId(attention.attention);
      if (threadId === null) return undefined;
      const ref = scopeThreadRef(attention.attention.source.environmentId, threadId);
      const threadKey = scopedThreadKey(ref);
      const shell = get(view.threadShell(ref));
      return projectMateActivity({
        attention,
        overview: get(hqMateOverviewAtom(projectId)),
        shell,
        followed: shell !== null && get(view.followsShell(ref.environmentId)),
        visitedAt:
          get(view.onScreen) === threadKey ? SEEN_ON_SCREEN : get(view.visitedAt(threadKey)),
        limit: get(mateLimitAtom(threadKey)),
        nowMs: Effect.runSync(Clock.currentTimeMillis),
        liveStepWords: view.liveStepWords,
        previous: Option.getOrUndefined(get.self<ZeropsAgentActivity | undefined>()),
      });
    }).pipe(Atom.withEquality(sameValue));
  });
  const mateActivityOfProject = (orgId: string, projectId: string) =>
    row(JSON.stringify([orgId, projectId]));
  const mateActivity = Atom.family((orgId: string) =>
    Atom.make((get): ReadonlyMap<string, ZeropsAgentActivity> => {
      if (get(accountReadsAtom)?.orgId !== orgId) return EMPTY_ACTIVITY;
      const activity = new Map<string, ZeropsAgentActivity>();
      for (const projectId of get(shownAttentionProjectsAtom)) {
        const value = get(mateActivityOfProject(orgId, projectId));
        if (value !== undefined) activity.set(projectId, value);
      }
      return activity;
    }).pipe(
      Atom.withEquality<ReadonlyMap<string, ZeropsAgentActivity>>(
        (a, b) => a.size === b.size && [...a].every(([id, value]) => b.get(id) === value),
      ),
    ),
  );
  return { mateActivity, mateActivityOfProject };
}

type MaybeInterrupted = { readonly interruption?: MateInterruption | null | undefined };

/** The restart that cut a run, as its record says it. */
const interruptionOf = <T extends MaybeInterrupted>(run: T | null | undefined) =>
  run?.interruption as T["interruption"] | undefined;

/** Whether a restart left the Mate waiting for its person's Continue. */
export const waitsForContinue = (activity: MaybeInterrupted): boolean =>
  interruptionOf(activity)?.continuation === "manual";

function restartQuestionOf(attention: MateAttention) {
  const first = attention.questions[0];
  return interruptionOf(first) === undefined ? undefined : first;
}

function activityThreadId(attention: MateAttention): ThreadId | null {
  return restartQuestionOf(attention)?.threadId ?? attention.mainThreadId ?? attention.lastThreadId;
}

export interface MateActivityInput extends AgentActivityReading {
  readonly attention: MateAttentionRead;
  readonly overview: MateLiveView | null;
  /** The shell of the conversation named by attention, when the client holds it. */
  readonly shell: AgentActivityThread | null;
  readonly followed: boolean;
  readonly visitedAt: string | undefined;
  readonly previous?: ZeropsAgentActivity | undefined;
}

/**
 * What the Mate is doing where its conversation's record carries the engine's own answer: that
 * record says it of this conversation, and attention, which HQ may hold a beat behind, adds only
 * its other conversations: what they ask, and that they work.
 */
function toldKind(
  own: ThreadStatusKind,
  threadId: ThreadId,
  attention: MateAttention,
  rows: MateLiveView["conversations"],
  unread: boolean,
): ThreadStatusKind {
  if (asksPerson(own)) return own;
  const others = attention.questions.filter((item) => item.threadId !== threadId);
  const asked = others.find((item) => asksPerson(item.kind)) ?? others[0];
  if (asked !== undefined && (own !== "failed" || asksPerson(asked.kind))) return asked.kind;
  if (own === "failed" || underWay(own)) return own;
  return othersWork(threadId, attention, rows) ? "working" : unread ? "done" : "idle";
}

/** Whether a conversation of the Mate other than the told one works, by its own record. */
const othersWork = (
  threadId: ThreadId,
  attention: MateAttention,
  rows: MateLiveView["conversations"],
): boolean =>
  attention.working > 0 &&
  rows?.some(
    (row) =>
      String(row.conversationId) !== threadId &&
      (standsKind(rowStands(row)) ?? rowKind(row.state)) === "working",
  ) === true;

/** The engine's own answer for the conversation read; null where its record carries none. */
function toldOf(
  { shell, row }: Pick<ReturnType<typeof activitySource>, "shell" | "row">,
  followed: boolean,
): ReturnType<typeof standsKind> {
  // A shell this page no longer follows says where it stood then: attention decides over it.
  return standsKind(
    shell !== null
      ? followed
        ? shell.stands
        : undefined
      : row === undefined
        ? undefined
        : rowStands(row),
  );
}

function activitySource(input: MateActivityInput, attention: MateAttention, threadId: ThreadId) {
  const environmentId = attention.source.environmentId;
  const engineRow = input.overview?.conversations?.find(
    (row) => String(row.conversationId) === threadId,
  );
  const shell = input.followed || engineRow === undefined ? input.shell : null;
  const row = shell === null ? engineRow : undefined;
  const heard = mainRowOf(input.overview)?.at;
  const anchor =
    heard === undefined ? interruptionOf(restartQuestionOf(attention))?.restart.at : isoOf(heard);
  const thread =
    shell ??
    (anchor == null ? undefined : wordlessChat(threadId, environmentId, anchor, attention));
  const read =
    row !== undefined
      ? rowAgentActivity(row, environmentId, input.visitedAt, input)
      : thread === undefined
        ? undefined
        : threadAgentActivity(thread, input.visitedAt, input);
  return {
    read,
    row,
    thread,
    shell,
    known: row ? row.state.kind !== "unknown" : shell !== null,
  };
}

export function mateConversation(
  input: MateActivityInput,
  signIn: MateConversationInput["signIn"],
  waits: readonly HqWait[],
  upcoming: (iso: string) => string,
): MateConversationInput {
  const { attention, live } = input.attention;
  if (!live || !attention)
    return { known: false, signIn, asks: [], asksComplete: false, working: null, main: null };
  const { mainThreadId: threadId, source } = attention;
  const overview = input.overview;
  const matches =
    overview?.presence.overview === "live" &&
    (overview.identity?.environmentId === undefined ||
      overview.identity.environmentId === source.environmentId);
  const shell =
    input.followed &&
    input.shell?.id === threadId &&
    input.shell.environmentId === source.environmentId
      ? input.shell
      : null;
  const main =
    threadId === null || (!matches && !shell)
      ? undefined
      : activitySource(
          { ...input, overview: matches ? overview : null, shell },
          attention,
          threadId,
        );
  const mainRead = main?.known ? main.read : undefined;
  const told = main === undefined ? null : toldOf(main, input.followed);
  // HQ may hold attention a beat behind: the conversation's own record settles what it asks.
  const questions: MateAttention["questions"] =
    threadId === null || told === null
      ? attention.questions
      : attention.questions.filter((q) => q.threadId !== threadId || q.kind === told);
  const unheard: MateAttention["questions"] =
    threadId !== null &&
    told !== null &&
    asksPerson(told) &&
    !questions.some((q) => q.threadId === threadId)
      ? [{ threadId, kind: told, turnId: null }]
      : [];
  const asks = [...unheard, ...questions].flatMap<MateConversationInput["asks"][number]>((q) => {
    if (q.kind === "failed") return [];
    const row = matches
      ? overview.conversations?.find((item) => String(item.conversationId) === q.threadId)
      : undefined;
    const line =
      row?.state.kind === "waiting" &&
      rowKind(row.state) === q.kind &&
      (q.turnId === null || String(row.activeRunId) === q.turnId)
        ? row.state.words
        : undefined;
    const held =
      matches && q.id !== undefined && heldAskOf(overview.asks ?? {}, q.id) !== undefined;
    const asked = waits.some((w) => w.kind === "mate" && w.key === q.threadId && w.need === q.kind);
    return [
      {
        threadId: q.threadId,
        requestId: q.id ?? null,
        kind: q.kind,
        forViewer: held ? false : asked || null,
        who: held ? "an Owner or Admin" : null,
        line:
          mainRead?.threadId === q.threadId
            ? mainRead.kind === q.kind && (q.turnId === null || mainRead.turnId === q.turnId)
              ? (mainRead.question ?? null)
              : null
            : (line ?? null),
      },
    ];
  });
  const failure = questions.find(
    (question) => question.threadId === threadId && question.kind === "failed",
  );
  const limit = mainRead?.limit;
  const until = limit?.kind === "limited" && limit.resetsAt ? upcoming(limit.resetsAt) : null;
  const pause =
    limit?.kind === "limited"
      ? {
          until,
          line: until
            ? `${limit.provider} is at its limit. It goes on at ${until}.`
            : `${limit.provider} is at its limit and gave no time.`,
        }
      : null;
  const failedRun =
    limit?.kind !== "expired" && (failure || mainRead?.kind === "failed")
      ? {
          errorLine: mainRead?.errorLine,
          interruption: interruptionOf(failure) ?? interruptionOf(mainRead),
        }
      : null;
  const known = threadId === null ? matches : mainRead !== undefined;
  // Attention counts what works in any of its conversations; the told one's own record outranks it.
  const works =
    threadId !== null && told !== null
      ? underWay(told) || othersWork(threadId, attention, overview?.conversations)
      : attention.working > 0;
  return {
    known,
    signIn,
    asks,
    asksComplete: !attention.truncated && attention.waiting === attention.questions.length,
    working:
      known && works
        ? {
            line:
              mainRead !== undefined && underWay(mainRead.kind)
                ? (mainRead.liveStep?.words ?? mainRead.subject ?? null)
                : null,
          }
        : null,
    main:
      threadId === null
        ? null
        : {
            threadId,
            pause,
            failedRun,
          },
  };
}

/**
 * Attention decides what the Mate is doing, except where its conversation's own record does
 * (`toldKind`). Words for its conversation come from the followed shell, the engine row, the
 * matching overview, or the held shell in that order.
 */
export function projectMateActivity(input: MateActivityInput): ZeropsAgentActivity | undefined {
  const { attention, live, unseen } = input.attention;
  if (attention === null) return undefined;
  const threadId = activityThreadId(attention);
  if (threadId === null) return undefined;
  const { read, row, thread, shell } = activitySource(input, attention, threadId);
  if (read === undefined) return undefined;

  const told = toldOf({ shell, row }, input.followed);
  const question = attention.questions.find(
    (item) =>
      !(told !== null && item.threadId === read.threadId) &&
      !(
        item.kind === "failed" &&
        item.threadId === read.threadId &&
        read.limit?.kind === "expired"
      ),
  );
  const unreadNow = mateUnread({
    endedAt:
      row !== undefined
        ? (told ?? rowKind(row.state)) === "working"
          ? null
          : (row.latestRun?.endedAt ?? null)
        : thread?.latestTurn?.state === "running"
          ? null
          : (thread?.latestTurn?.completedAt ?? null),
    visitedAt: input.visitedAt,
    unseen,
  });
  // The sources carrying words have their own ordering. A live link alone does not establish that
  // its report came at or after this attention revision. The working verdict comes from attention.
  const activityKind = underWay(read.kind) ? read.kind : "working";
  const kind: ThreadStatusKind =
    (read.limit?.kind === "limited" || read.limit?.kind === "expired") && !underWay(read.kind)
      ? read.kind
      : told !== null
        ? toldKind(told, read.threadId, attention, input.overview?.conversations, unreadNow)
        : (question?.kind ?? (attention.working > 0 ? activityKind : unreadNow ? "done" : "idle"));
  const working = underWay(kind);
  const {
    liveStep,
    waitsOnHelpers,
    backgroundWork,
    question: asked,
    errorLine,
    stopping,
    stoppable,
    ...rest
  } = read;
  // Its own failure keeps its own restart, never another conversation's.
  const restart = told === "failed" ? undefined : interruptionOf(question);
  const activity: ZeropsAgentActivity = {
    ...rest,
    subject: !working && underWay(read.kind) ? read.task : read.subject,
    // The restart attention names; else, while it stands stopped, the one its words' source names.
    ...(restart === undefined && kind === "failed" ? {} : { interruption: restart }),
    kind,
    status:
      kind === read.kind ? read.status : threadStatusPill({ kind, toneId: toneIdForKind(kind) }),
    face: mateMarkStateForThread(
      kind,
      read.usageLimited === true || read.pausedUntil !== undefined,
    ),
    unread: unreadNow && !working,
    ...(working && liveStep !== undefined ? { liveStep } : {}),
    ...(working && waitsOnHelpers === true
      ? { waitsOnHelpers, ...(backgroundWork === undefined ? {} : { backgroundWork }) }
      : {}),
    ...(working && stopping === true ? { stopping } : {}),
    ...((told !== null || working || asksPerson(kind)) && stoppable === true ? { stoppable } : {}),
    ...(asksPerson(kind) && asked !== undefined ? { question: asked } : {}),
    ...((kind === "failed" || read.usageLimited === true) && errorLine !== undefined
      ? { errorLine }
      : {}),
  };
  if (!live) return restingActivity(activity);
  // A held shell supplies conversation words but no current run clock.
  const from = shell === null || input.followed ? thread : undefined;
  return { ...activity, ...runClockOf(activity, input.previous, row, from) };
}

/** The kinds a run is on in: at work, or waiting on its person within it. */
const ON_A_RUN: ReadonlySet<ThreadStatusKind> = new Set([
  "connecting",
  "working",
  "monitoring",
  "approval",
  "input",
  "planReady",
]);

/**
 * Where the row's clock starts for the run it shows. The run on counts how long it worked, as its
 * card does: from the engine's `workedFrom`, which a wait on the person moves on, so it reads now
 * (a row read 2m 09s where the card said 0:51 after an answer, 2026-12-19); the conversation on
 * screen carries it too (`workedFrom`). Any other start is the first reported, held across readings of that run, including its waits: attention may say a
 * Mate is working before the conversation reports a start, or while another conversation is
 * working. Its turn over and its helpers or jobs working on, the clock is that work's, from when
 * the engine says it went on alone (R10: a Mate whose helper worked twelve minutes showed no
 * clock where every working Mate shows one).
 */
function runClockOf(
  activity: ZeropsAgentActivity,
  previous: ZeropsAgentActivity | undefined,
  row: NavigationConversationRow | undefined,
  from: Pick<AgentActivityThread, "latestTurn" | "workedFrom"> | undefined,
): Pick<ZeropsAgentActivity, "runSince" | "clockRunId"> {
  if (!ON_A_RUN.has(activity.kind)) return {};
  const turn = from?.latestTurn;
  const runningTurn = turn?.state === "running" ? turn : undefined;
  // The followed conversation's shell says the same as the row: its turn ended, its work went on
  // alone when that turn completed.
  const onItsOwn =
    activity.waitsOnHelpers === true && (row !== undefined || turn?.state !== "running");
  const runId =
    row === undefined
      ? onItsOwn
        ? turn == null
          ? undefined
          : `${turn.turnId}#on`
        : runningTurn?.turnId
      : onItsOwn
        ? `${row.latestRun?.id ?? row.conversationId}#on`
        : row.activeRunId;
  if (runId == null) return {};
  const rowWorked =
    row?.state.kind === "working" && !onItsOwn
      ? (row.state.workedFrom ?? row.state.since)
      : undefined;
  if (rowWorked !== undefined)
    return { runSince: DateTime.formatIso(DateTime.makeUnsafe(rowWorked)), clockRunId: runId };
  if (runningTurn !== undefined && row === undefined && from?.workedFrom != null)
    return { runSince: from.workedFrom, clockRunId: runId };
  if (
    previous?.runSince !== undefined &&
    previous.clockRunId === runId &&
    previous.threadKey === activity.threadKey
  ) {
    return { runSince: previous.runSince, clockRunId: runId };
  }
  const startedAt =
    row === undefined
      ? onItsOwn
        ? turn?.completedAt
        : runningTurn?.startedAt
      : row.state.kind === "working"
        ? DateTime.formatIso(DateTime.makeUnsafe(row.state.since))
        : undefined;
  return startedAt == null ? {} : { runSince: startedAt, clockRunId: runId };
}

/**
 * A chat the attention names before HQ's overview does (a new one, the overview a beat behind): no
 * words of it yet — the attention alone says what it does — dated by its own last result where
 * the attention lists one, else at HQ's last word of the Mate.
 */
function wordlessChat(
  id: ThreadId,
  environmentId: EnvironmentId,
  updatedAt: string,
  attention: MateAttention,
): AgentActivityThread {
  const result = attention.results.find((each) => each.threadId === id);
  return {
    id,
    environmentId,
    title: "",
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    hasActionableProposedPlan: false,
    interactionMode: "default",
    backgroundLiveness: null,
    latestUserMessageAt: null,
    updatedAt,
    session: null,
    latestTurn:
      result === undefined
        ? null
        : {
            turnId: result.turnId,
            state: "completed",
            requestedAt: result.completedAt,
            startedAt: result.completedAt,
            completedAt: result.completedAt,
          },
  };
}

/**
 * Whether a Mate is unread: its main chat's latest result — a run finished, failed or cut — is
 * newer than what this person has seen. The one rule of every surface that draws it (its menu
 * row's dot and name, the rail, the overview's cards, its folded group's line):
 *
 * | this device's visit                       | HQ's count  | unread           |
 * | ----------------------------------------- | ----------- | ---------------- |
 * | its conversation is on screen             | any         | no               |
 * | marked unread here (`markThreadUnread`)   | any         | yes              |
 * | since the result ended                    | any         | no — ahead of HQ |
 * | before it, or never                       | said        | HQ's count > 0   |
 * | before it                                 | not said    | yes              |
 * | never                                     | not said    | no               |
 *
 * HQ counts results seen on any device, including failures that still need attention.
 * Until HQ answers, a new browser leaves chats it has never opened unmarked.
 */
function mateUnread(input: {
  /** When its latest result ended; null while a run is on, or where none is known. */
  readonly endedAt: string | number | null;
  readonly visitedAt: string | undefined;
  /** HQ's count of the Mate's results the person has not seen; null while HQ has not said. */
  readonly unseen: number | null;
}): boolean {
  if (input.visitedAt === SEEN_ON_SCREEN) return false;
  const local = localSeen(input.endedAt, input.visitedAt);
  if (local === "marked") return true;
  if (local === "seen") return false;
  if (input.unseen !== null) return input.unseen > 0;
  return local === "unseen";
}

/** This device's word of one result: seen since it ended, marked unread, seen before it, or none. */
function localSeen(
  endedAt: string | number | null,
  visitedAt: string | undefined,
): "seen" | "marked" | "unseen" | "unknown" {
  if (endedAt === null || visitedAt === undefined) return "unknown";
  const ended = typeof endedAt === "number" ? endedAt : Date.parse(endedAt);
  const visited = Date.parse(visitedAt);
  if (Number.isNaN(ended) || Number.isNaN(visited)) return "unknown";
  if (visited >= ended) return "seen";
  // `markThreadUnread` sets the visit a millisecond before the result it marks.
  return visited === ended - 1 ? "marked" : "unseen";
}

/**
 * The results of a Mate the person has seen: each whose chat they visited since its turn ended —
 * what HQ is told, so it counts the person's unseen from what they saw on any device.
 */
export function seenResultsOf(
  attention: MateAttention,
  lastVisitedAtById: Readonly<Record<string, string>>,
): ReadonlyArray<string> {
  const environmentId = attention.source.environmentId;
  return attention.results.flatMap((result) => {
    const visitedAt =
      lastVisitedAtById[scopedThreadKey(scopeThreadRef(environmentId, result.threadId))];
    return localSeen(result.completedAt, visitedAt) === "seen" ? [result.turnId] : [];
  });
}
