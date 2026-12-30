import {
  ConversationId,
  WORK_ALIVE,
  type Principal,
  type RunState,
  type RunTrigger,
  type ItemBody,
} from "@t3tools/contracts";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";

import type { TurnsAsked } from "../../engine/ports.ts";

const Turn = Schema.Struct({
  run: Schema.NonEmptyString,
  from: Schema.Finite,
  to: Schema.NullOr(Schema.Finite),
  for: Schema.NullOr(Schema.NonEmptyString),
  why: Schema.Literals([
    "person",
    "unknown",
    "task",
    "mate",
    "notice",
    "schedule",
    "merged",
    "self",
    "crew",
    "other",
  ]),
});
type Turn = typeof Turn.Type;
type Turns = readonly Turn[];
const jsonTurns = Schema.fromJsonString(
  Schema.Array(Turn).check(
    Schema.makeFilter((turns) => turns.every((t) => t.to === null || t.from <= t.to)),
  ),
);
const decode = Schema.decodeUnknownOption(jsonTurns);
const encode = Schema.encodeEffect(jsonTurns);
export const decodeTurns = (json: string): Turns => Option.getOrElse(decode(json), () => []);

const helperFor = (turns: Turns, blocking: Turn) => {
  const newest = turns.findLast((turn) => turn.to === null);
  return blocking.to === null && newest !== blocking ? (newest?.for ?? null) : null;
};

/** The one person every open turn is for: who a program running now can speak for. */
const openFor = (turns: Turns) => {
  const open = turns.filter((turn) => turn.to === null);
  const person = open[0]?.for ?? null;
  return open.every((turn) => turn.for === person) ? person : null;
};

export const otherOpen = (turns: Turns, asker: string | null) => {
  const blocking = turns.find(
    (turn) => turn.to === null && (turn.for === null || turn.for !== asker),
  );
  if (blocking) return { why: blocking.why, helperFor: helperFor(turns, blocking) };
};

export const covers = (turn: Turn, start: number) =>
  turn.from <= start && (turn.to === null || start < turn.to);
const atStart = (turns: Turns, start: number) => {
  const exact = turns.filter((turn) => covers(turn, start));
  if (exact.length) return exact;
  return turns.filter(
    (turn) => start < turn.from && turn.from <= start + 300 && turn.to !== turn.from,
  );
};

export function askedNow(
  turns: Turns | "unreadable",
  chain: readonly number[],
  person: string | null | undefined,
  now: number,
): { theirs: true } | { theirs: false; why: Turn["why"] | "helper" } {
  if (turns === "unreadable") return { theirs: false, why: "other" };
  const blocking = turns.find((turn) => turn.for !== person && covers(turn, now));
  if (blocking && person && helperFor(turns, blocking) === person)
    return { theirs: false, why: "helper" };
  const refused = (turn?: Turn) =>
    ({
      theirs: false,
      why: turn?.why === "person" && !turn.for ? "unknown" : (turn?.why ?? "other"),
    }) as const;
  if (
    person == null ||
    person.trim() === "" ||
    blocking ||
    chain.length === 0 ||
    !Number.isFinite(now)
  )
    return refused(blocking);
  for (const [index, start] of chain.entries()) {
    const root = index === chain.length - 1;
    const matches = atStart(turns, start);
    const mismatch = matches.find((turn) => turn.for !== person);
    if (!Number.isFinite(start) || start > now || (root && matches.length === 0) || mismatch)
      return refused(mismatch);
  }
  return { theirs: true };
}

interface Run {
  readonly id: string;
  readonly joins: string | null;
  readonly askedBy: string | null;
  readonly trigger: RunTrigger;
  readonly principal: Principal;
  readonly personBody: Extract<ItemBody, { kind: "person" }> | null;
  readonly state: RunState;
  readonly startedAt: number | null;
  readonly endedAt: number | null;
}
type Runs = Readonly<Record<string, Run>>;
interface Opening {
  run: string;
  from: number;
  filed?: boolean;
  restricted?: boolean;
}
export const reason = ({
  trigger,
  askedBy,
  principal,
  personBody,
}: Pick<Run, "trigger" | "askedBy" | "principal" | "personBody">): Turn["why"] => {
  if (trigger.kind === "wake") {
    switch (trigger.cause) {
      case "agent-schedule":
        return "schedule";
      case "draft-merged":
        return "merged";
      case "self":
        return "self";
      default:
        return "other";
    }
  }
  if (trigger.kind !== "person") return "other";
  switch (principal.kind) {
    case "mate":
      return personBody?.from.kind === "mate" && personBody.from.message.kind === "notice"
        ? "notice"
        : "mate";
    case "task":
    case "crew":
      return principal.kind;
    case "person":
      return askedBy ? "person" : "unknown";
    default:
      return "other";
  }
};

const MONTH = 30 * 24 * 60 * 60 * 1000;
interface Helper {
  run: string;
  at: number;
  woken?: boolean;
}
/**
 * Who gave work, as it was given: a helper gives for its own asker, the Mate for its turn's.
 * `to` started or woke; without it, words reached whoever of `beside` they were for.
 */
interface Given {
  readonly to?: Helper;
  readonly by?: Helper | null;
  readonly active: string | null;
  readonly restricted?: boolean;
  /** The other helpers at work then. */
  readonly beside: readonly Helper[];
}

type Changed = Parameters<TurnsAsked["Service"]["changed"]>;
type ConversationState = Changed[1];
type Commit = Changed[3];

const liveHelpers = (state: ConversationState, tracked: ReadonlyMap<string, Helper>) => {
  const live = new Map<string, Helper>();
  if (!state.session) return live;
  for (const [key, helper] of tracked) {
    if (helper.woken) live.set(key, helper);
  }
  for (const { body, runId, at } of Object.values(state.items)) {
    if (body.kind === "work" && body.workKind === "helper" && WORK_ALIVE.has(body.status))
      live.set(body.work, tracked.get(body.work) ?? { run: runId ?? body.work, at });
  }
  return live;
};

interface Changes {
  readonly helpers?: readonly Helper[];
  readonly given?: readonly Given[];
  readonly active?: string | null;
  readonly helperEnds?: readonly string[];
  readonly openings?: readonly Opening[];
  readonly filedEnds?: readonly string[];
  readonly boot?: boolean;
}

export function mergeTurns(
  turns: Turns,
  runs: Runs,
  now: number,
  {
    openings = [],
    filedEnds = [],
    helpers = [],
    given = [],
    active: activeId,
    helperEnds = [],
    boot = false,
  }: Changes = {},
): Turns {
  const entries = [...turns];
  const add = (run: Run, from: number, filed = false, restricted = false) => {
    const why = filed ? "self" : reason(run);
    if (
      !filed &&
      entries.some((t) => t.run === run.id && t.to === null && (t.why !== "self" || why === "self"))
    )
      return;
    // A result of work that somebody else's words reached is nobody's, as that work was.
    const mixed = why === "self" && entries.some((t) => t.run === run.joins && t.for === null);
    entries.push({
      run: run.id,
      from,
      to: null,
      for: restricted || mixed ? null : run.askedBy || null,
      why,
    });
  };
  for (const opening of openings) {
    const run = runs[opening.run];
    if (run) add(run, opening.from, opening.filed, opening.restricted);
  }
  for (const run of Object.values(runs)) {
    if ((run.state === "running" || run.state === "waiting") && run.startedAt !== null)
      add(run, run.startedAt);
  }

  const represented = (run: string) => turns.some((t) => t.run === run && t.to === null);
  /** The turns a helper works for: one of them for nobody makes its work nobody's. */
  const turnOf = (helper: Helper | null) => {
    const own = entries.filter((t) => t.run === helper?.run && t.to === null);
    return own.find((t) => t.for === null) ?? own[0];
  };
  for (const { to, by, active: activeRun, restricted, beside } of given) {
    const active = activeRun ? runs[activeRun] : undefined;
    const giver = by === undefined ? undefined : turnOf(by);
    const givenFor = by === undefined ? (restricted ? null : active?.askedBy) : giver?.for;
    const why = giver?.why ?? (active ? reason(active) : "unknown");
    const give = (run: string, asker: string | null, reasoned = why) =>
      entries.push({ run, from: now, to: null, for: asker, why: reasoned });
    if (to === undefined) {
      // Which of them reads the words is not known here: each that worked for somebody else is mixed.
      for (const run of new Set(beside.map((helper) => helper.run))) {
        const own = turnOf({ run, at: now });
        if (own && own.for !== null && own.for !== givenFor) give(run, null);
      }
      continue;
    }
    const { run } = to;
    if (by !== undefined && !to.woken) {
      if (giver?.run !== run) give(run, giver?.for ?? null);
      continue;
    }
    const source = runs[run];
    // What woke it is not told: beside a helper of other work it may be that one.
    const mixed =
      to.woken && beside.some((helper) => turnOf(helper)?.for !== (source?.askedBy || null));
    if (!mixed && represented(run) && source && active === source) continue;
    const same = !mixed && source?.askedBy && (!active || active.askedBy === source.askedBy);
    if (same) give(run, source.askedBy, reason(source));
    else give(run, null);
  }
  for (const helper of helpers) {
    if (!represented(helper.run) && !given.some((work) => work.to === helper))
      entries.push({ run: helper.run, from: now, to: null, for: null, why: "unknown" });
  }
  const kept = entries.map((turn) => {
    const run = runs[turn.run];
    const known =
      run && run.askedBy !== turn.for && turn.for !== null ? { ...turn, for: null } : turn;
    if (turn.to !== null) return known;
    const helperEnded = helperEnds.includes(turn.run);
    const end = helperEnded ? now : (run?.endedAt ?? now);
    if (boot) return { ...known, to: end < turn.from ? Math.max(turn.from, now) : end };
    // A turn filed beside a send can belong to a run that ended before it opened.
    const filed =
      turn.why === "self" &&
      run &&
      (reason(run) !== "self" || (run.endedAt !== null && run.endedAt < turn.from));
    if (helpers.some((helper) => helper.run === turn.run && (!filed || turn.from <= helper.at)))
      return known;
    if (filed) {
      if (
        helperEnded ||
        filedEnds.includes(turn.run) ||
        openings.some((o) => !o.filed) ||
        run.state === "queued"
      )
        return { ...known, to: Math.max(turn.from, now) };
      return known;
    }
    if (run?.state === "running" || run?.state === "waiting" || run?.state === "sending")
      return known;
    if (end < turn.from) return known;
    return { ...known, to: end };
  });
  const sorted = kept
    .filter((t) => t.to === null || t.to >= now - MONTH)
    // A helper can wake later than the turn that put it to work. Keep that turn last.
    .sort(
      (a, b) =>
        Number(a.to === null && a.run === activeId) - Number(b.to === null && b.run === activeId) ||
        a.from - b.from,
    );
  let excess = sorted.length - 2000;
  const result = sorted.filter((t) => t.to === null || excess-- <= 0);
  return result.length === turns.length && result.every((turn, i) => turn === turns[i])
    ? turns
    : result;
}

const directory = (stateDir: string) => `${stateDir}/turns-asked`;
export const turnsPath = (stateDir: string, id: string) =>
  `${directory(stateDir)}/${encodeURIComponent(id)}.json`;
const read = (fs: FileSystem.FileSystem, path: string) =>
  fs.readFileString(path).pipe(
    Effect.flatMap(Schema.decodeEffect(jsonTurns)),
    Effect.catchIf(
      (error) => error._tag === "PlatformError" && error.reason._tag === "NotFound",
      () => Effect.succeed<Turns>([]),
    ),
  );
export const readTurnsAsked = (stateDir: string, id: string) =>
  Effect.flatMap(FileSystem.FileSystem, (fs) => read(fs, turnsPath(stateDir, id))).pipe(
    Effect.match({ onSuccess: (turns) => turns, onFailure: () => "unreadable" as const }),
  );

export const makeTurnsAsked = (stateDir: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const lock = yield* Semaphore.make(1);
    const dir = directory(stateDir);
    // The first report after a rest starts new work. A completed item stays closed even if its key wakes.
    const tracked = new Map<string, Map<string, Helper>>();
    const observe = (
      id: string,
      state: ConversationState,
      now: number,
      { helpers, sessionClosed }: Commit,
    ) => {
      const current = new Map(tracked.get(id));
      const given: Given[] = [];
      const helperEnds: string[] = [];
      for (const signal of helpers) {
        const by =
          signal.by === null || signal.by === undefined
            ? {}
            : { by: current.get(signal.by) ?? null };
        const giver = { ...by, active: signal.active, beside: [...current.values()] };
        if (!("work" in signal)) {
          given.push({ ...giver, restricted: signal.restricted });
          continue;
        }
        const last = current.get(signal.work);
        if (!signal.alive) {
          if (last) helperEnds.push(last.run);
          current.delete(signal.work);
        } else if (!last) {
          const run = signal.run ?? `helper:${signal.work}`;
          const helper = { run, at: now, woken: signal.woken };
          given.push({ ...giver, to: helper });
          current.set(signal.work, helper);
        }
      }
      if (sessionClosed) {
        for (const helper of current.values()) helperEnds.push(helper.run);
        current.clear();
      }
      const live = liveHelpers(state, current);
      if (live.size) tracked.set(id, live);
      else tracked.delete(id);
      return { given, helperEnds, helpers: [...live.values()] };
    };
    const remove = (path: string) =>
      fs.remove(path, { force: true }).pipe(Effect.ignore({ log: true }));
    const write = Effect.fnUntraced(function* (path: string, turns: Turns) {
      if (!turns.length) return yield* fs.remove(path, { force: true });
      yield* fs.makeDirectory(dir, { recursive: true, mode: 0o700 });
      yield* fs.chmod(dir, 0o700);
      const staged = path + ".new";
      yield* fs.remove(staged, { force: true });
      yield* fs.writeFileString(staged, yield* encode(turns), { flag: "wx", mode: 0o600 });
      yield* fs.rename(staged, path);
    });
    const update = <E>(
      id: string,
      change: (turns: Turns) => Effect.Effect<Turns | undefined, E>,
      {
        sending = false,
        retain,
      }: { sending?: boolean; retain?: (turns: Turns | undefined) => Effect.Effect<void> } = {},
    ) => {
      const path = turnsPath(stateDir, id);
      return lock.withPermit(
        Effect.gen(function* () {
          const turns = yield* read(fs, path);
          const next = yield* change(turns);
          if (next === undefined) return false;
          if (retain) yield* retain(next);
          if (sending || next !== turns) yield* write(path, next);
          return true;
        }).pipe(
          Effect.catch(() =>
            Effect.gen(function* () {
              if (retain) yield* retain(undefined);
              yield* Effect.logWarning("computer.turns-asked.write-failed", { id });
              yield* remove(path + ".new");
              if (!sending) yield* remove(path);
              return false;
            }),
          ),
          Effect.uninterruptible,
        ),
      );
    };
    return {
      openFor: (id: string) =>
        read(fs, turnsPath(stateDir, id)).pipe(
          Effect.match({ onSuccess: openFor, onFailure: () => null }),
        ),
      hasWokenHelper: (id: string) => [...(tracked.get(id)?.values() ?? [])].some((h) => h.woken),
      send: <E>(
        id: string,
        run: string,
        load: Effect.Effect<ConversationState, E>,
        tell: (askedBy: string | null) => Effect.Effect<boolean>,
      ) =>
        update(
          id,
          (turns) =>
            Effect.gen(function* () {
              const state = yield* load;
              const current = state.runs[run];
              if (current?.state !== "sending") return;
              const from = yield* Clock.currentTimeMillis;
              const next = mergeTurns(turns, state.runs, from, {
                openings: [{ run, from }],
                active: run,
                helpers: [...liveHelpers(state, tracked.get(id) ?? new Map()).values()],
              });
              if (!(yield* tell(otherOpen(next, current.askedBy) ? null : current.askedBy))) return;
              return next;
            }),
          { sending: true },
        ),
      changed: (
        id: string,
        state: ConversationState,
        now: number,
        changes: Commit,
        retain: (askedBy: string | null) => Effect.Effect<void>,
      ) =>
        Effect.suspend(() => {
          const observed = observe(id, state, now, changes);
          return Effect.asVoid(
            update(
              id,
              (turns) =>
                Effect.sync(() =>
                  mergeTurns(turns, state.runs, now, {
                    ...changes,
                    ...observed,
                    active: state.activeRunId,
                  }),
                ),
              { retain: (next) => retain(next ? openFor(next) : null) },
            ),
          );
        }),
      boot: <E>(now: number, load: (id: ConversationId) => Effect.Effect<{ runs: Runs }, E>) =>
        Effect.gen(function* () {
          const files = yield* fs.readDirectory(dir).pipe(
            Effect.catchIf(
              (error) => error.reason._tag === "NotFound",
              () => Effect.succeed([]),
            ),
            Effect.catch(() =>
              Effect.as(Effect.logWarning("computer.turns-asked.read-failed"), []),
            ),
          );
          for (const file of files) {
            if (!file.endsWith(".json")) continue;
            const id = yield* Effect.try(() =>
              ConversationId.make(decodeURIComponent(file.slice(0, -5))),
            ).pipe(Effect.option);
            if (Option.isNone(id)) continue;
            yield* update(id.value, (turns) =>
              Effect.gen(function* () {
                const runs = turns.some((t) => t.to === null) ? (yield* load(id.value)).runs : {};
                return mergeTurns(turns, runs, now, { boot: true });
              }),
            );
          }
        }),
    };
  });
