/**
 * Git browser reads on demand, supervised by the common retry and refusal policy: one HTTP read
 * per key, shared by every holder and released at the last; a file's bytes are held as a `Blob`. An answer pinned to a commit is never
 * read again while held; a moving one (`home`, `refs`) is read again on a new visit or an explicit
 * Again, never on a timer. A write whose answer names a read's value as it stands (a repository's
 * `storage` after its cap is set) commits that answer here, its one writer.
 */
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Queue from "effect/Queue";
import * as Result from "effect/Result";
import {
  GIT_BROWSE_READS,
  type GitBrowseBytesRead,
  type GitBrowseParams,
  type GitBrowseRead,
  type GitBrowseValue,
} from "../../zerops/gitBrowse/reads.ts";
import { HqError, type HqApi } from "../../zerops/hq/client.ts";
import {
  gitBrowseId,
  gitBrowseLink,
  gitBrowseScope,
  type GitBrowseKey,
} from "../families/hqGitBrowse.ts";
import type { LinkKey, ScopeKey } from "../model.ts";
import { streamOf } from "../reducer.ts";
import type { AccountStore } from "../store.ts";
import type { StreamEvent, StreamFault } from "../streamMachine.ts";
import { superviseLink, type LinkSupervisor } from "../supervisor.ts";
import { accessEnded } from "../../zerops/hq/accessEnded.ts";
import { failureWords } from "@t3tools/shared/failureWords";

/** What a person is told when HQ already runs as many heavy reads as it takes, by the read. */
const GIT_BROWSE_BUSY: Partial<Record<GitBrowseRead, string>> = {
  grep: "Too many searches are running. Read again in a moment.",
  blame: "This blame can't be read right now. Read again in a moment.",
  archive: "This archive can't be made right now. Read again in a moment.",
};

/**
 * HQ's no as definitive, its sign-in or access no as a denial; anything else passes, HQ's busy
 * heavy reads said as busy in the read's own words.
 */
const gitBrowseFailure =
  (read: GitBrowseRead) =>
  (cause: unknown): StreamFault => {
    const message = failureWords(cause, "This repository couldn't be read.");
    if (cause instanceof HqError) {
      if (cause.code === "busy")
        return { outcome: "transient", message: GIT_BROWSE_BUSY[read] ?? message };
      if (accessEnded(cause) !== null || (read === "storage" && cause.status === 403))
        return { outcome: "authoritative-denial", message, code: cause.code };
      if (cause.kind === "refused")
        return { outcome: "definitive-refusal", message, code: cause.code };
    }
    return { outcome: "transient", message };
  };

/**
 * How many answers nobody holds stay for a return: each is bounded (a file at 256 KiB, a folder's
 * list cut by HQ), so together they are too.
 */
export const KEPT_READS = 24;

/** Whether a read's answer stays once let go: never bytes, a search, a blame or every path. */
const keptOnRelease = (read: GitBrowseRead) =>
  !("bytes" in GIT_BROWSE_READS[read]) && read !== "grep" && read !== "blame" && read !== "paths";

interface Held {
  readonly read: GitBrowseRead;
  count: number;
  again: boolean;
  /** The revision of the last answer committed. */
  sequence: number;
  wake?: () => void;
  supervisor?: LinkSupervisor;
  fiber?: Fiber.Fiber<never>;
}

/** One read's answer: a file's bytes as a `Blob`, anything else as HQ's JSON. */
const answerOf = (
  api: Pick<HqApi, "gitBrowse" | "gitBrowseBytes">,
  identity: GitBrowseKey,
  signal: AbortSignal,
): Promise<GitBrowseValue> =>
  "bytes" in GIT_BROWSE_READS[identity.read]
    ? api.gitBrowseBytes(
        identity.read as GitBrowseBytesRead,
        identity.appId,
        identity.repo,
        identity.params as GitBrowseParams<GitBrowseBytesRead>,
        signal,
      )
    : api.gitBrowse(identity.read, identity.appId, identity.repo, identity.params, signal);

export function makeGitBrowseReads(
  store: AccountStore,
  api: Pick<HqApi, "gitBrowse" | "gitBrowseBytes">,
) {
  let closed = false;
  let membership = 0;
  const active = new Map<string, Held>();
  /** The answers let go and kept for a return, oldest first, by id: their scopes. */
  const resting = new Map<string, ScopeKey>();
  const forget = (scope: ScopeKey) => store.dispatch({ kind: "forget", scopes: [scope] });
  const signal = (target: LinkKey | ScopeKey, event: StreamEvent) =>
    Effect.map(Clock.currentTimeMillis, (now) =>
      store.dispatch({ kind: "stream", key: target, now, event }),
    );
  const commit = (
    identity: GitBrowseKey,
    made: Held,
    generation: number,
    value: GitBrowseValue,
  ) => {
    const scope = gitBrowseScope(identity);
    const id = gitBrowseId(identity);
    store.dispatch({ kind: "baseline-begin", scope, generation });
    store.dispatch({
      kind: "baseline-commit",
      scope,
      generation,
      via: "hq-stream",
      partial: false,
      members: [id],
      rows: [
        {
          family: "hqGitBrowse",
          id,
          value,
          revision: { kind: "mate-link", sequence: ++made.sequence },
        },
      ],
    });
  };
  const demand = (identity: GitBrowseKey) => {
    if (closed) return () => {};
    const id = gitBrowseId(identity);
    resting.delete(id);
    const held = active.get(id);
    if (held !== undefined) held.count++;
    else {
      const scope = gitBrowseScope(identity);
      const key = gitBrowseLink(identity);
      const prior = store.state().facts.get(`hqGitBrowse:${id}`)?.revision;
      const made: Held = {
        read: identity.read,
        count: 1,
        sequence: prior?.kind === "mate-link" ? prior.sequence : 0,
        again:
          GIT_BROWSE_READS[identity.read].moving || streamOf(store.state(), scope).fault !== null,
      };
      made.fiber = Effect.runFork(
        Effect.scoped(
          Effect.gen(function* () {
            const changes = yield* Queue.unbounded<void>();
            const supervisor = yield* superviseLink({
              store,
              key,
              scopes: [scope],
              repairSession: Effect.fail({
                outcome: "definitive-refusal",
                message: "Sign in again.",
              } satisfies StreamFault),
              attempt: () =>
                Effect.gen(function* () {
                  yield* Queue.clear(changes);
                  yield* signal(key, { kind: "handshake" });
                  while (true) {
                    yield* signal(scope, { kind: "attempt" });
                    yield* signal(scope, { kind: "handshake" });
                    const generation = streamOf(store.state(), scope).generation;
                    const fact = store.state().facts.get(`hqGitBrowse:${id}`);
                    if (fact?.content.kind !== "value" || made.again) {
                      const answer = yield* Effect.result(
                        Effect.tryPromise({
                          try: (abort) => answerOf(api, identity, abort),
                          catch: gitBrowseFailure(identity.read),
                        }),
                      );
                      if (closed || active.get(id) !== made) return yield* Effect.never;
                      if (streamOf(store.state(), scope).generation !== generation) {
                        yield* Queue.take(changes);
                        continue;
                      }
                      if (Result.isFailure(answer)) {
                        if (answer.failure.outcome === "authoritative-denial")
                          store.dispatch({
                            kind: "access",
                            family: "hqGitBrowse",
                            id,
                            access: "denied",
                          });
                        return yield* Effect.fail(answer.failure);
                      }
                      made.again = false;
                      commit(identity, made, generation, answer.success);
                    }
                    yield* signal(scope, { kind: "baseline-committed" });
                    yield* signal(key, { kind: "baseline-committed" });
                    yield* Queue.take(changes);
                  }
                }),
            });
            made.supervisor = supervisor;
            made.wake = () => {
              const phase = streamOf(store.state(), key).phase;
              if (["refused", "recovering", "paused"].includes(phase))
                Effect.runFork(supervisor.signal("manual-retry"));
              else {
                Effect.runSync(signal(scope, { kind: "attempt" }));
                Queue.offerUnsafe(changes, undefined);
              }
            };
            // A cap refused before the person's access moved is asked again on their return.
            if (identity.read === "storage" && streamOf(store.state(), key).phase === "refused")
              yield* supervisor.signal("manual-retry");
            return yield* supervisor.run;
          }),
        ),
      );
      active.set(id, made);
    }
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const entry = active.get(id);
      if (entry === undefined || --entry.count > 0) return;
      active.delete(id);
      stop(entry);
      const scope = gitBrowseScope(identity);
      if (!keptOnRelease(identity.read)) return forget(scope);
      resting.set(id, scope);
      for (const [oldest, at] of resting) {
        if (resting.size <= KEPT_READS) break;
        resting.delete(oldest);
        forget(at);
      }
    };
  };
  const stop = (entry: Held) => {
    if (entry.supervisor) Effect.runSync(entry.supervisor.release);
    if (entry.fiber) Effect.runFork(Fiber.interrupt(entry.fiber));
  };
  return {
    demand,
    accessChanged: () => {
      membership++;
      for (const entry of active.values()) {
        if (entry.read !== "storage") continue;
        entry.again = true;
        entry.wake?.();
      }
    },
    /** Reads the key's answer again: a moving read's newest, or one that failed. */
    again: (identity: GitBrowseKey) => {
      const entry = active.get(gitBrowseId(identity));
      if (entry === undefined || closed) return;
      entry.again = true;
      entry.wake?.();
    },
    /**
     * A write's answer as the held read's value: a read begun before it is late (its generation
     * passed) and nothing is read again for it.
     */
    get answered() {
      const current = membership;
      return <R extends GitBrowseRead>(identity: GitBrowseKey<R>, value: GitBrowseValue<R>) => {
        if (current !== membership) return;
        const entry = active.get(gitBrowseId(identity));
        if (entry === undefined || closed) return;
        const scope = gitBrowseScope(identity);
        Effect.runSync(signal(scope, { kind: "attempt" }));
        Effect.runSync(signal(scope, { kind: "handshake" }));
        entry.again = false;
        commit(identity, entry, streamOf(store.state(), scope).generation, value);
        Effect.runSync(signal(scope, { kind: "baseline-committed" }));
      };
    },
    close: () => {
      closed = true;
      for (const entry of active.values()) stop(entry);
      active.clear();
      resting.clear();
    },
  };
}
