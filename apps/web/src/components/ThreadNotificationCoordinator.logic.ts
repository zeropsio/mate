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

/** One chat of a Mate as the watch reads it. */
interface WatchedThread {
  readonly id: ThreadId;
  readonly title: string;
  readonly status: MateThreadKind;
  /** What it waits on its person for, once per turn and kind (`turnId:kind`); none otherwise. */
  readonly attention: string | null;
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
  /** Where it is: its Mate. */
  readonly place: string;
  /**
   * It waits silent in Needs you for now: a finished piece to accept while its crew still works. It
   * rings once its crew has nothing else to do, unless it was rung for before.
   */
  readonly silent: boolean;
}

/** A Mate as the watch reads it: its environment, its chats and its crews' asks. */
export interface WatchedMate {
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
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly title: string;
  readonly kind: "input" | "completion";
  readonly status: MateThreadKind;
}

/** A crew's ask that rings, opening its Mate's main chat, where its crews' asks stand. */
interface CrewRing extends Pick<WatchedMate, "environmentId" | "mainThreadId"> {
  readonly projectId: string;
  readonly kind: "crew";
  readonly key: string;
  readonly title: string;
  readonly place: string;
}

/** What the person is waited on for, once per turn: the kinds HQ rings a closed Mate's devices for. */
const ATTENTION: ReadonlySet<MateThreadKind> = new Set([
  "input",
  "approval",
  "planReady",
  "failed",
]);

/**
 * A Mate off its attention: each chat waiting on its person, and each finished turn of a resting
 * chat; titled as `titleOf` names the chat.
 */
export function attentionWatch(
  attention: MateAttention,
  titleOf: (threadId: ThreadId) => string,
): Omit<WatchedMate, "crew"> {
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
    });
  }
  return {
    environmentId: attention.source.environmentId,
    mainThreadId: attention.mainThreadId,
    threads: [...threads.values()],
  };
}

/**
 * What a Mate's crews wait on its person for, as the watch reads it: `null` while HQ's word of the
 * Mate is not of now, none where it has no crew applied, else what Needs you lists of its crews.
 * A crew at rest asks too (a stopped run's piece, a builder's question outside a run), so its asks
 * ring whether or not any crew of it has a pulse.
 */
export function crewAsksWatched(
  mate: Pick<MateLiveView, "presence" | "crew"> | undefined,
  asks: ReadonlyArray<WatchedCrewAsk> | undefined,
): ReadonlyArray<WatchedCrewAsk> | null {
  if (mate?.presence.overview !== "live") return null;
  return mate.crew?.status === "applied" ? (asks ?? []) : [];
}

/**
 * The look after `previous` at `mates`, and what rings for it. Nothing is known while `mates` is
 * none. A Mate's first look is its baseline: nothing in it rings, as nothing in a snapshot does; a
 * Mate left out of a look (its word no longer of now) starts from a baseline again. After it, a
 * thread rings when it comes to wait on the person — once per turn and kind — or when it settles
 * with a turn completed after the last one it rang for. A chat first seen after the baseline
 * counts from nothing. Its crews' asks keep their own baseline, taken when HQ's word of them comes
 * to be of now: after it, an ask rings once when it comes, or, held silent, once it no longer is.
 */
/** What rings: a chat of a Mate, or one of its crews' asks. */
type MateRing = ThreadRing | CrewRing;

export function watchMates(
  previous: MatesBaseline | null,
  mates: ReadonlyMap<string, WatchedMate> | null,
  nowMs: number,
): {
  readonly next: MatesBaseline | null;
  readonly rings: ReadonlyArray<MateRing>;
} {
  if (mates === null) return { next: null, rings: [] };
  const next = new Map<
    string,
    { since: number; threads: Map<ThreadId, ThreadMark>; crew: Set<string> | null }
  >();
  const rings: Array<MateRing> = [];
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
        environmentId: view.environmentId,
        threadId: watched.id,
        title: watched.title,
        kind,
        status: watched.status,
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
                  environmentId: view.environmentId,
                  mainThreadId: view.mainThreadId,
                  kind: "crew",
                  key: ask.key,
                  title: ask.title,
                  place: ask.place,
                });
              return [ask.key];
            }),
          );
    next.set(projectId, { since, threads, crew });
  }
  return { next, rings };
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
