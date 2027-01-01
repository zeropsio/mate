/**
 * A setting HQ answers in one read — the organization's keys, its Slack app, an application's
 * webhooks — read while a screen demands it, supervised by the common retry and refusal policy, and
 * read again when asked (`again`, after a write of ours) — or given the value a write of ours answered
 * (`answered`). Each read started has its number, which
 * the committed value's revision carries: a write's answer names the last read started before it
 * (`started`), so whoever waits for the write to show knows the read that can show it.
 */
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Queue from "effect/Queue";
import * as Result from "effect/Result";
import { HqError, type HqApi } from "../../zerops/hq/client.ts";
import type { PlatformSignals } from "../../zerops/knowledge/signals.ts";
import type { Family, FamilyValues, LinkKey, ScopeKey } from "../model.ts";
import { sameValue } from "../projections/equal.ts";
import { streamOf } from "../reducer.ts";
import type { AccountStore } from "../store.ts";
import type { StreamEvent, StreamFault } from "../streamMachine.ts";
import type { PressPort } from "../operations/coordinator.ts";
import { superviseLink, type LinkSupervisor } from "../supervisor.ts";
import { credentialFailure } from "./hqGitCredentialReads.ts";

interface SettingsReadTarget {
  readonly orgId: string;
  readonly api: HqApi;
}

export interface SettingsReadScope<Hosts> {
  readonly target: SettingsReadTarget;
  readonly settingsReadHost: <Kind extends keyof Hosts>(
    api: HqApi,
    kind: Kind,
  ) => Hosts[Kind] | null;
}

interface SettingsReadPorts {
  readonly orgId: string;
  readonly signals: PlatformSignals;
  readonly store: AccountStore;
  readonly api: HqApi;
  readonly makeId: () => string;
  readonly presses?: PressPort;
}

/** The settings adapters live with the account's shown organization. */
export function makeSettingsReadHosts<Hosts extends Record<string, { readonly close: () => void }>>(
  store: AccountStore,
  makeId: () => string,
  signals: PlatformSignals,
  factories: { readonly [Kind in keyof Hosts]: (ports: SettingsReadPorts) => Hosts[Kind] },
  presses?: PressPort,
) {
  let shown: { readonly scope: SettingsReadScope<Hosts>; readonly close: () => void } | null = null;

  return {
    show: (target: SettingsReadTarget | null): SettingsReadScope<Hosts> | null => {
      const prior = shown?.scope.target;
      if (target?.orgId === prior?.orgId && target?.api === prior?.api) return shown?.scope ?? null;
      shown?.close();
      if (target === null) return null;

      let hosts: Partial<Hosts> = {};
      const scope: SettingsReadScope<Hosts> = {
        target,
        settingsReadHost: (api, kind) => {
          if (shown?.scope !== scope || api !== target.api) return null;
          return (hosts[kind] ??= factories[kind]({
            store,
            api,
            orgId: target.orgId,
            makeId,
            signals,
            ...(presses === undefined ? {} : { presses }),
          }));
        },
      };
      let stop = () => {};
      const close = () => {
        shown = null;
        stop();
        for (const host of Object.values(hosts)) host.close();
        hosts = {};
      };
      shown = { scope, close };
      stop = store.onClose(close);
      return shown?.scope ?? null;
    },
  };
}

export interface SettingRead<F extends Family> {
  readonly family: F;
  readonly id: string;
  readonly accessGroup?: string;
  readonly scope: ScopeKey;
  readonly link: LinkKey;
  /** HQ's answer. */
  readonly read: (signal: AbortSignal) => Promise<FamilyValues[F]>;
  /**
   * The version of the setting HQ announces elsewhere (an application's Board revision on its
   * navigation), `null` while it is not known: a demand reads the setting only when the value held
   * was not read at the version announced now.
   */
  readonly version?: () => string | number | null;
}

interface Reading {
  readonly spec: SettingRead<Family>;
  count: number;
  /** Read again at the next turn: set by `again` and by a read that may still pass, cleared as a read starts. */
  again: boolean;
  /** Reads started, the last one's number: the revision its value commits with. */
  started: number;
  wake?: () => void;
  supervisor?: LinkSupervisor;
  fiber?: Fiber.Fiber<never>;
}

/** A page takes a read over from its stand-in, answered or under way: one let go of ends only after this long. */
const TAKE_OVER_MS = 100;

export function makeSettingsReads(store: AccountStore, accessScope?: "mateEntries") {
  let closed = false;
  const signal = (key: LinkKey | ScopeKey, event: StreamEvent) =>
    Effect.map(Clock.currentTimeMillis, (at) =>
      store.dispatch({ kind: "stream", key, now: at, event }),
    );
  const readings = new Map<string, Reading>();
  /** The version each held value was read at, by setting: kept through a release, as its value is. */
  const readAt = new Map<string, string | number>();
  const afterWriteWaits = new Set<() => void>();
  const factOf = (spec: SettingRead<Family>) =>
    store.state().facts.get(`${spec.family}:${spec.id}`);
  const keyOf = (spec: SettingRead<Family>) => `${spec.family}:${spec.id}`;
  /** The value held was read at the version HQ announces now: a demand has nothing to read. */
  const current = (spec: SettingRead<Family>) => {
    const version = spec.version?.() ?? null;
    const held = factOf(spec);
    return (
      version !== null &&
      readAt.get(keyOf(spec)) === version &&
      held?.access === "allowed" &&
      held.content.kind === "value"
    );
  };
  /** The number of the last read committed, or started before this lifetime's first. */
  const committed = (spec: SettingRead<Family>): number => {
    const revision = factOf(spec)?.revision;
    return revision?.kind === "mate-link" ? revision.sequence : 0;
  };

  const failure = (family: Family, cause: unknown): StreamFault => {
    if (
      (accessScope === "mateEntries" ||
        family === "hqTaskLimits" ||
        family === "hqAppTasks" ||
        family === "hqAppNamedTasks") &&
      cause instanceof HqError &&
      cause.status === 403
    )
      return { outcome: "authoritative-denial", message: cause.message, code: cause.code };
    const fault = credentialFailure(cause, accessScope);
    if (family !== "hqRollbackPlan" || !(cause instanceof HqError)) return fault;
    return {
      ...fault,
      ...(cause.reason === undefined ? {} : { reason: cause.reason }),
      ...(cause.problems === undefined ? {} : { problems: cause.problems }),
    };
  };
  const deny = (spec: SettingRead<Family>) => {
    const { family, id, accessGroup } = spec;
    if (accessGroup === undefined)
      return store.dispatch({ kind: "access", family, id, access: "denied" });
    const publish = store.gather();
    for (const { spec: page } of readings.values())
      if (page.family === family && page.accessGroup === accessGroup)
        store.dispatch({
          kind: "access",
          family,
          id: page.id,
          scope: page.scope,
          access: "denied",
        });
    publish();
  };

  const demand = <F extends Family>(spec: SettingRead<F>): (() => void) => {
    if (closed) return () => {};
    const key = keyOf(spec);
    let entry = readings.get(key);
    const refused =
      accessScope === "mateEntries" && streamOf(store.state(), spec.link).phase === "refused";
    if (entry !== undefined) {
      entry.count++;
      if (refused || (spec.accessGroup !== undefined && factOf(spec)?.access === "denied"))
        again(spec);
    } else {
      const made: Reading = {
        spec: spec as SettingRead<Family>,
        count: 1,
        again: !current(spec as SettingRead<Family>),
        started: committed(spec),
      };
      made.fiber = Effect.runFork(
        Effect.scoped(
          Effect.gen(function* () {
            const changes = yield* Queue.unbounded<void>();
            const supervisor = yield* superviseLink({
              store,
              key: spec.link,
              scopes: [spec.scope],
              repairSession: Effect.fail({
                outcome: "definitive-refusal",
                message: "Sign in again.",
              } satisfies StreamFault),
              attempt: () =>
                Effect.gen(function* () {
                  yield* Queue.clear(changes);
                  yield* signal(spec.link, { kind: "handshake" });
                  while (true) {
                    yield* signal(spec.scope, { kind: "attempt" });
                    yield* signal(spec.scope, { kind: "handshake" });
                    const generation = streamOf(store.state(), spec.scope).generation;
                    if (factOf(spec)?.content.kind !== "value" || made.again) {
                      made.again = false;
                      const number = ++made.started;
                      const prior = factOf(spec);
                      const version = spec.version?.() ?? null;
                      const answer = yield* Effect.result(
                        Effect.tryPromise({
                          try: spec.read,
                          catch: (cause) => failure(spec.family, cause),
                        }),
                      ).pipe(
                        // A deadline that ends the attempt leaves the read unanswered.
                        Effect.onInterrupt(() =>
                          Effect.sync(() => {
                            made.again = true;
                          }),
                        ),
                      );
                      if (closed || readings.get(key) !== made) return yield* Effect.never;
                      const superseded =
                        streamOf(store.state(), spec.scope).generation !== generation;
                      if (
                        Result.isFailure(answer) &&
                        answer.failure.outcome === "authoritative-denial" &&
                        (!superseded || spec.accessGroup !== undefined)
                      )
                        deny(spec);
                      if (superseded) {
                        yield* Queue.take(changes);
                        continue;
                      }
                      if (Result.isFailure(answer)) {
                        // The retry must read: the value held is from before this read.
                        if (answer.failure.outcome === "transient") made.again = true;
                        return yield* Effect.fail(answer.failure);
                      }
                      if (spec.accessGroup !== undefined && factOf(spec) !== prior) continue;
                      store.dispatch({ kind: "baseline-begin", scope: spec.scope, generation });
                      store.dispatch({
                        kind: "baseline-commit",
                        scope: spec.scope,
                        generation,
                        via: "hq-stream",
                        members: [spec.id],
                        rows: [
                          {
                            family: spec.family,
                            id: spec.id,
                            value: answer.success,
                            revision: { kind: "mate-link", sequence: number },
                          } as never,
                        ],
                      });
                      if (version === null) readAt.delete(key);
                      else readAt.set(key, version);
                    }
                    yield* signal(spec.scope, { kind: "baseline-committed" });
                    yield* signal(spec.link, { kind: "baseline-committed" });
                    // Asked again while reading: read once more before resting.
                    if (!made.again) yield* Queue.take(changes);
                  }
                }),
            });
            made.supervisor = supervisor;
            made.wake = () => {
              const phase = streamOf(store.state(), spec.link).phase;
              if (["refused", "recovering", "paused"].includes(phase))
                Effect.runFork(supervisor.signal("manual-retry"));
              else {
                Effect.runSync(signal(spec.scope, { kind: "attempt" }));
                Queue.offerUnsafe(changes, undefined);
              }
            };
            if (refused) yield* supervisor.signal("manual-retry");
            return yield* supervisor.run;
          }),
        ),
      );
      entry = made;
      readings.set(key, made);
    }
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const held = readings.get(key);
      if (held === undefined || --held.count > 0) return;
      const end = () => {
        if (held.count > 0 || readings.get(key) !== held) return;
        readings.delete(key);
        if (held.supervisor) Effect.runSync(held.supervisor.release);
        if (held.fiber) Effect.runFork(Fiber.interrupt(held.fiber));
      };
      Effect.runFork(Effect.delay(Effect.sync(end), TAKE_OVER_MS));
    };
  };

  const again = <F extends Family>(spec: SettingRead<F>) => {
    const entry = readings.get(keyOf(spec));
    if (entry === undefined || closed) return;
    entry.again = true;
    entry.wake?.();
  };

  /**
   * A page opens on a setting that may stand read since before: it is read again, unless a read of it
   * is still to answer.
   */
  const opened = <F extends Family>(spec: SettingRead<F>) => {
    const held = readings.get(keyOf(spec));
    if (held === undefined || held.again) return;
    if (["live", "refused"].includes(streamOf(store.state(), spec.scope).phase)) again(spec);
  };

  return {
    demand,
    again,
    opened,
    /**
     * Reads again every setting of a family read now whose id `matches`; one kept through its
     * release is read on its next demand.
     */
    againEvery: (family: Family, matches: (id: string) => boolean) => {
      for (const key of readAt.keys())
        if (key.startsWith(`${family}:`) && matches(key.slice(family.length + 1)))
          readAt.delete(key);
      for (const entry of readings.values())
        if (entry.spec.family === family && matches(entry.spec.id)) again(entry.spec);
    },
    /**
     * The last read started of a setting: one that lands with a greater number started after
     * now. Taken before `readAfterWrite`, it names the reads a write's answer may predate.
     */
    started: <F extends Family>(spec: SettingRead<F>): number =>
      readings.get(keyOf(spec))?.started ?? committed(spec),
    /**
     * Our own write answered with the setting as it stands now: that answer is its value,
     * numbered after every read started, so none of them landing later replaces it. An answer
     * that repeats the value held, with no read left to land over it, says nothing new. One asked
     * for apart from the write names the last read `started` as it was (`since`), and stands
     * between that read and the next: whichever of them lands first, a later read says more.
     */
    answered: <F extends Family>(spec: SettingRead<F>, value: FamilyValues[F], since?: number) => {
      if (closed) return;
      const entry = readings.get(keyOf(spec));
      const held = factOf(spec);
      if (
        held?.access === "allowed" &&
        held.content.kind === "value" &&
        sameValue(held.content.value, value) &&
        (entry?.started ?? 0) <= committed(spec)
      )
        return;
      const number =
        since === undefined
          ? Math.max(entry?.started ?? 0, committed(spec)) + 1
          : (Math.max(since, committed(spec)) + Math.floor(since) + 1) / 2;
      if (entry !== undefined && since === undefined) entry.started = number;
      store.dispatch({
        kind: "rows",
        scope: spec.scope,
        generation: streamOf(store.state(), spec.scope).generation,
        method: "read",
        via: "hq-stream",
        rows: [
          {
            family: spec.family,
            id: spec.id,
            value,
            revision: { kind: "mate-link", sequence: number },
          } as never,
        ],
      });
    },
    /**
     * Our own write's effect is read from HQ: the setting is held and read again until it
     * answers, then let go unless a screen still demands it.
     */
    readAfterWrite: <F extends Family>(spec: SettingRead<F>, settled?: () => void) => {
      if (closed) return;
      const release = demand(spec);
      const entry = readings.get(keyOf(spec))!;
      const after = entry.started;
      again(spec);
      const finish = () => {
        if (!afterWriteWaits.delete(finish)) return;
        stop();
        if (!closed) release();
        settled?.();
      };
      const stop = store.subscribe(() => {
        const phase = streamOf(store.state(), spec.scope).phase;
        const failed =
          phase === "refused" ||
          phase === "recovering" ||
          (settled !== undefined && phase === "stale" && entry.started > after);
        if (failed || (phase === "live" && committed(spec) > after)) finish();
      });
      afterWriteWaits.add(finish);
    },
    close: () => {
      closed = true;
      for (const finish of afterWriteWaits) finish();
      for (const entry of readings.values()) {
        if (entry.supervisor) Effect.runSync(entry.supervisor.release);
        if (entry.fiber) Effect.runFork(Fiber.interrupt(entry.fiber));
      }
      readings.clear();
      readAt.clear();
    },
  };
}

/**
 * One value of a screen's own — a write's request, what HQ answered it — committed whole under its
 * own scope: no read can fail or be refused, so its absence is that nothing was written from here.
 */
export function commitOwn<F extends Family>(
  store: AccountStore,
  family: F,
  scope: ScopeKey,
  id: string,
  value: FamilyValues[F],
): void {
  const at = Effect.runSync(Clock.currentTimeMillis);
  for (const event of [
    { kind: "demand", demanded: true },
    { kind: "attempt" },
    { kind: "handshake" },
  ] as const)
    store.dispatch({ kind: "stream", key: scope, now: at, event });
  const generation = streamOf(store.state(), scope).generation;
  const prior = store.state().facts.get(`${family}:${id}`)?.revision;
  const sequence = prior?.kind === "mate-link" ? prior.sequence + 1 : 1;
  store.dispatch({ kind: "baseline-begin", scope, generation });
  store.dispatch({
    kind: "baseline-commit",
    scope,
    generation,
    via: "hq-stream",
    members: [id],
    rows: [{ family, id, value, revision: { kind: "mate-link", sequence } } as never],
  });
  store.dispatch({ kind: "stream", key: scope, now: at, event: { kind: "baseline-committed" } });
}

/**
 * A setting's write as its coordinator's executor runs it: HQ's answer is what the setting holds
 * (`answered`), a refusal is HQ's words, and a write HQ may have kept without an answer, or one
 * the account closed under, is uncertain.
 */
export function settingWrite<A>(options: {
  readonly requestId: string;
  readonly orgId: string;
  readonly write: () => Promise<A>;
  /** What to say when HQ may have kept it without an answer. */
  readonly unresolved: string;
  readonly closed: () => boolean;
  readonly answered: (answer: A) => void;
}) {
  const { requestId, orgId } = options;
  return Effect.gen(function* () {
    const answer = yield* Effect.tryPromise({
      try: options.write,
      catch: (cause) =>
        cause instanceof HqError && cause.kind === "refused"
          ? { outcome: "definitive-refusal" as const, message: cause.message }
          : { outcome: "uncertain-acceptance" as const, message: options.unresolved },
    });
    if (options.closed())
      return yield* Effect.fail({
        outcome: "uncertain-acceptance" as const,
        message: "The account changed before the answer came.",
      });
    options.answered(answer);
    return {
      requestId,
      operationId: requestId,
      executor: "hq" as const,
      handles: [orgId],
      affected: [],
      acceptance: { kind: "accepted" as const, result: answer },
      outcome: { kind: "succeeded" as const, evidence: "This change was answered." },
    };
  });
}
