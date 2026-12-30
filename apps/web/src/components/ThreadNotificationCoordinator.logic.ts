/**
 * What rings, over the Mates the person may observe: a pure fold the coordinator runs on every
 * change of what is known of them. A Mate rings off its attention — what it waits on its person
 * for, the turns it finished — while that word is of now, and off what its crews wait on the
 * person for while HQ's word of them is of now. A crewmate's chat is never in its Mate's attention
 * (the Mate's server leaves it out): what it asks rings once, as its crew's.
 *
 * @module ThreadNotificationCoordinator.logic
 */
import type { EnvironmentId, MateAttention, ThreadId } from "@t3tools/contracts";
import type { MateLiveView } from "@t3tools/shared/hqMates";
import type { MateThreadKind } from "@t3tools/shared/mateLink";

import { outcomeOf } from "../appShell/appShell.logic";
import { browserRing, type Ring } from "../appShell/bell.logic";
import type { WaitNotice } from "../zerops/waitingKinds";
import type { askNotice } from "../zerops/waitingNotice";
import type { openCrewWait } from "../zerops/waitingOpens";

/** How long a question whose words are not here yet holds its ring for them. */
export const WORDS_WAIT_MS = 2_000;

/** One chat of a Mate as the watch reads it. */
interface WatchedThread {
  readonly id: ThreadId;
  readonly title: string;
  readonly status: MateThreadKind;
  /** What it waits on its person for, once per turn and kind (`turnId:kind`); none otherwise. */
  readonly attention: string | null;
  /** That wait in Needs you's words; none for a stop on an error, or while nothing waits. */
  readonly asks?: WaitNotice | undefined;
  /** When its last turn completed, where it rests on it; `null` says nothing of it. */
  readonly completedAt: number | null;
}

/**
 * Something a Mate's crew waits on its person for, as Needs you lists it (`needsOfViewer`'s crew
 * rows): keyed by what it asks, so the same ask is one ring however often it is read.
 */
export interface WatchedCrewAsk {
  readonly key: string;
  /** What it asks, in the words Needs you says it in (`needsYouRow`). */
  readonly title: string;
  /** Its press, as its row in Needs you names it. */
  readonly word: string;
  /** Who asks and where, as its press opens it. */
  readonly wait: CrewWait;
  /**
   * It waits silent in Needs you for now: a finished piece to accept while its crew still works. It
   * rings once its crew has nothing else to do, unless it was rung for before.
   */
  readonly silent: boolean;
}

/** The crewmate that waits and what it waits for (`openCrewWait`). */
type CrewWait = Parameters<typeof openCrewWait>[1];

/** A Mate as the watch reads it: its name, its environment, its chats and its crews' asks. */
export interface WatchedMate {
  readonly name: string;
  readonly environmentId: EnvironmentId;
  /** Its person's main chat, where its crews' asks are answered; `null` before the first. */
  readonly mainThreadId: WatchedThread["id"] | null;
  readonly threads: ReadonlyArray<WatchedThread>;
  /** What its crews wait on its person for; `null` while HQ's word of its crews is not of now. */
  readonly crew: ReadonlyArray<WatchedCrewAsk> | null;
}

/** One thread as the last look left it. */
interface ThreadMark {
  readonly attention: string | null;
  /** The wait that holds its ring for its words, and since when. */
  readonly unsaid?: { readonly attention: string; readonly since: number };
  readonly completion: number | null;
}

/** What the watch keeps between looks, by the Mate's project. */
export type MatesBaseline = ReadonlyMap<
  string,
  {
    readonly since: number;
    readonly threads: ReadonlyMap<ThreadId, ThreadMark>;
    /** Its crews' asks already rung for, or there at the look they became known in. */
    readonly crew: ReadonlySet<string> | null;
  }
>;

/** A thread that rings: something it waits on the person for, or a turn it completed. */
interface ThreadRing {
  readonly projectId: string;
  readonly name: string;
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly title: string;
  readonly kind: "input" | "completion";
  readonly status: MateThreadKind;
  readonly asks?: WaitNotice | undefined;
}

/** A crew's ask that rings, opening its Mate's main chat, where its crews' asks stand. */
interface CrewRing extends Pick<WatchedMate, "name" | "environmentId" | "mainThreadId"> {
  readonly projectId: string;
  readonly kind: "crew";
  readonly key: string;
  readonly title: string;
  readonly word: string;
  readonly wait: CrewWait;
}

/** What the person is waited on for, once per turn: the kinds HQ rings a closed Mate's devices for. */
const ATTENTION: ReadonlySet<MateThreadKind> = new Set([
  "input",
  "approval",
  "planReady",
  "failed",
]);

/**
 * A Mate off its attention: each chat waiting on its person, in the words `asksOf` gives, and each
 * finished turn of a resting chat; titled as `titleOf` names the chat.
 */
export function attentionWatch(
  attention: MateAttention,
  titleOf: (threadId: ThreadId) => string,
  asksOf: (question: Parameters<typeof askNotice>[0]) => WaitNotice | undefined,
): Omit<WatchedMate, "crew" | "name"> {
  const threads = new Map<ThreadId, WatchedThread>();
  const thread = (id: ThreadId): WatchedThread =>
    threads.get(id) ?? {
      id,
      title: titleOf(id),
      status: "idle",
      attention: null,
      completedAt: null,
    };
  for (const result of attention.results) {
    const held = thread(result.threadId);
    const completedAt = Date.parse(result.completedAt);
    if (!Number.isFinite(completedAt)) continue;
    threads.set(result.threadId, {
      ...held,
      completedAt: Math.max(held.completedAt ?? completedAt, completedAt),
    });
  }
  for (const question of attention.questions) {
    if (!ATTENTION.has(question.kind)) continue;
    threads.set(question.threadId, {
      ...thread(question.threadId),
      status: question.kind,
      attention: `${question.turnId ?? ""}:${question.kind}`,
      ...(question.kind === "failed" ? {} : { asks: asksOf(question) }),
    });
  }
  return {
    environmentId: attention.source.environmentId,
    mainThreadId: attention.mainThreadId,
    threads: [...threads.values()],
  };
}

/** What rings: a chat of a Mate, or one of its crews' asks. */
export type MateRing = ThreadRing | CrewRing;

/**
 * The look after `previous` at `mates`, and what rings for it. Nothing is known while `mates` is
 * none. A Mate's first look is its baseline: nothing in it rings, as nothing in a snapshot does; a
 * Mate left out of a look (its word no longer of now) starts from a baseline again. After it, a
 * thread rings when it comes to wait on the person — once per turn and kind — or when it settles
 * with a turn completed after the last one it rang for. A chat first seen after the baseline
 * counts from nothing. Its crews' asks keep their own baseline, taken when HQ's word of them comes
 * to be of now: after it, an ask rings once when it comes, or, held silent, once it no longer is.
 *
 * A question whose words are not here yet rings when they come, and after `WORDS_WAIT_MS` without
 * them: `lookAgainMs` is how long until the soonest of those, none while no ring is held.
 */
export function watchMates(
  previous: MatesBaseline | null,
  mates: ReadonlyMap<string, WatchedMate> | null,
  nowMs: number,
): {
  readonly next: MatesBaseline | null;
  readonly rings: ReadonlyArray<MateRing>;
  readonly lookAgainMs: number | null;
} {
  if (mates === null) return { next: null, rings: [], lookAgainMs: null };
  const next = new Map<
    string,
    { since: number; threads: Map<ThreadId, ThreadMark>; crew: Set<string> | null }
  >();
  const rings: Array<MateRing> = [];
  let lookAgainMs: number | null = null;
  for (const [projectId, view] of mates) {
    const held = previous?.get(projectId);
    const threads = new Map<ThreadId, ThreadMark>();
    const since = held?.since ?? nowMs;
    for (const watched of view.threads) {
      // A chat first seen after the Mate's baseline counts from nothing: from no attention, and
      // from no completion after the baseline — a resting chat back in the list brings one from
      // before it.
      const prior = held?.threads.get(watched.id) ?? {
        attention: null,
        completion: held === undefined ? null : since,
      };
      const completion = watched.completedAt ?? prior.completion;
      const { attention } = watched;
      if (
        held !== undefined &&
        attention !== null &&
        attention !== prior.attention &&
        watched.asks?.said === false
      ) {
        const unsaid =
          prior.unsaid?.attention === attention ? prior.unsaid : { attention, since: nowMs };
        const leftMs = unsaid.since + WORDS_WAIT_MS - nowMs;
        if (leftMs > 0) {
          threads.set(watched.id, { attention: prior.attention, completion, unsaid });
          lookAgainMs = Math.min(lookAgainMs ?? leftMs, leftMs);
          continue;
        }
      }
      threads.set(watched.id, { attention, completion });
      if (held === undefined) continue;
      const kind =
        attention !== null && attention !== prior.attention
          ? "input"
          : completion !== null && (prior.completion === null || completion > prior.completion)
            ? "completion"
            : null;
      if (kind === null) continue;
      rings.push({
        projectId,
        name: view.name,
        environmentId: view.environmentId,
        threadId: watched.id,
        title: watched.title,
        kind,
        status: watched.status,
        asks: watched.asks,
      });
    }
    // An ask its look still holds stays rung; one silent at the crews' baseline rings once let go.
    const crewHeld = held?.crew ?? null;
    const crew =
      view.crew === null
        ? null
        : new Set(
            view.crew.flatMap((ask) => {
              if (crewHeld?.has(ask.key) === true) return [ask.key];
              if (ask.silent) return [];
              if (crewHeld !== null)
                rings.push({
                  projectId,
                  name: view.name,
                  environmentId: view.environmentId,
                  mainThreadId: view.mainThreadId,
                  kind: "crew",
                  key: ask.key,
                  title: ask.title,
                  word: ask.word,
                  wait: ask.wait,
                });
              return [ask.key];
            }),
          );
    next.set(projectId, { since, threads, crew });
  }
  return { next, rings, lookAgainMs };
}

/** The environments of the Mates watched, as far as each says which it is. */
export function observedEnvironments(
  mates: ReadonlyMap<string, MateLiveView> | null,
  attention: ReadonlyArray<MateAttention>,
): ReadonlySet<EnvironmentId> {
  const observed = new Set<EnvironmentId>(attention.map(({ source }) => source.environmentId));
  for (const view of mates?.values() ?? []) {
    if (view.identity?.environmentId !== undefined) observed.add(view.identity.environmentId);
  }
  return observed;
}

const frontLock = "mate:desktop-front";
export function holdFrontWindow() {
  const front = Promise.withResolvers<void>();
  const released = outcomeOf(
    navigator.locks.request(frontLock, { mode: "shared" }, () => front.promise),
  );
  return () => {
    front.resolve();
    return released;
  };
}

type BrowserQuestion = { id: string; code: string; name: string | undefined };
type BrowserAlerts = { desktop: boolean; alerts: boolean; push: boolean; foreground: boolean };

const RUNG = "mate:browser-questions-rung";

function readRung(memory: () => Pick<Storage, "getItem">): readonly string[] {
  try {
    return (memory().getItem(RUNG) ?? "").split(" ").filter(Boolean);
  } catch {
    return [];
  }
}

function keepRung(memory: () => Pick<Storage, "setItem">, seen: ReadonlySet<string>) {
  try {
    memory().setItem(RUNG, [...seen].slice(-50).join(" "));
  } catch {
    // Without storage a reload may ring once more.
  }
}

export function browserNotifications(
  show: (words: Ring, click: () => void) => { close: () => void },
  focus: () => void,
  /** The window's own memory: a reload while the question stands does not ring it again. */
  memory: () => Pick<Storage, "getItem" | "setItem">,
) {
  const seen = new Set(readRung(memory));
  const open = new Map<string, () => void>();
  return (
    questions: readonly BrowserQuestion[],
    { desktop, alerts, push, foreground }: BrowserAlerts,
  ) => {
    const enabled = desktop && alerts && !push;
    for (const [id, close] of open) {
      if (!enabled || !questions.some((q) => q.id === id)) {
        close();
        open.delete(id);
      }
    }
    for (const { id, name, code } of questions) {
      if (seen.has(id)) continue;
      seen.add(id);
      keepRung(memory, seen);
      if (!enabled) continue;
      const words = browserRing(id, name, code);
      const done = Promise.withResolvers<void>();
      let notice: { close: () => void } | undefined;
      const dismiss = () => {
        notice?.close();
        notice = undefined;
      };
      open.set(id, () => {
        dismiss();
        done.resolve();
      });
      // One window holds the question until withdrawal, even after a click.
      void navigator.locks
        .request(words.tag, { ifAvailable: true }, async (lock) => {
          if (!lock) return;
          const { held } = await navigator.locks.query();
          if (!open.has(id)) return;
          if (!foreground && !held?.some((entry) => entry.name === frontLock)) {
            notice = show(words, () => {
              dismiss();
              focus();
            });
          }
          await done.promise;
        })
        .catch(() => undefined);
    }
  };
}
