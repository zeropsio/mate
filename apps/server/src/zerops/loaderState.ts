// @effect-diagnostics nodeBuiltinImport:off
/**
 * The release loader's public projection, `state.json` (release-loader design section 21, C2): the
 * one file this server reads to learn what the loader committed and what it is doing, instead of
 * asking `zcp mate status` or `zcp status`. The loader writes it temp + rename; this reader
 * watches its directory (rename-safe) and reads it whole.
 *
 * Absent: the container has not crossed to the loader and the old updater owns it. Unreadable or
 * of another schema: an error to the reader, never "nothing committed".
 */
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import * as Context from "effect/Context";
import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

import { loaderAttempt } from "../update/UpdateCandidate.ts";
import { watchFiles, type WatchFiles } from "./fileWatch.ts";

export const LOADER_STATE_SCHEMA = 1;

interface LoaderComponent {
  readonly version: string;
  readonly sha256: string;
}

interface LoaderRequestOutcome {
  readonly state: "committed" | "failed" | "waiting" | "held";
  readonly why?: string;
  readonly version?: string;
}

interface LoaderRequest {
  readonly id: string;
  readonly kind: string;
  readonly targets: ReadonlyArray<string>;
  readonly at: string;
  readonly done: boolean;
  readonly outcome: Readonly<Record<string, LoaderRequestOutcome>>;
  /** Component to the version the loader chose for this request (rev 7). */
  readonly resolved: Readonly<Record<string, string>>;
  /** The request's real end (rev 7). */
  readonly result: LoaderRequestResult;
}

interface LoaderFailedMark {
  readonly version: string;
  readonly why: string;
  readonly class: string;
  readonly at?: string;
  readonly until?: string;
}

type LoaderRequestResult = "pending" | "committed" | "failed" | "partial" | "held" | "done";

export interface LoaderState {
  readonly phase: "idle" | "starting" | "exiting" | "go" | "committing" | "off";
  readonly committed: Readonly<Record<string, LoaderComponent>>;
  /** +1 on every zcp commit: open agent sessions still hold the old zcp (section 6 step 5). */
  readonly zcpGeneration: number;
  readonly available: Readonly<Record<string, string>>;
  /** Per component, what an attended update request would install now, decided by the loader
      (recovery to stable after a held dev pin ends included, even below the committed dev); a
      component with nothing is absent. Absent from a loader before 1.2.17. */
  readonly offer?: Readonly<Record<string, string>>;
  readonly policy: "hold" | "auto" | "unknown";
  /** False after an `off` request until an `on` (rev 7). */
  readonly enabled: boolean;
  readonly lastAsk?: string;
  readonly lastAskError?: string;
  readonly lastDiscovery?: string;
  readonly waiting: Readonly<Record<string, string>>;
  /** Per component, the newest version newer than committed the loader judged bad and does not
      install: `until` is the end of a transient backoff, absent for a permanent mark. */
  readonly failed: Readonly<Record<string, LoaderFailedMark>>;
  /** Newest first or last as the loader keeps them; a reader finds its own by id. */
  readonly requests: ReadonlyArray<LoaderRequest>;
  readonly capabilities: Readonly<Record<string, ReadonlyArray<string>>>;
  /** The attempt the loader abandoned last (rev 7): only its snapshot may be restored. */
  readonly abandoned?: { readonly attempt: string; readonly at: string };
}

export type LoaderStateRead =
  | { readonly kind: "absent" }
  | { readonly kind: "read"; readonly state: LoaderState }
  | { readonly kind: "failed"; readonly why: string };

const PHASES = new Set(["idle", "starting", "exiting", "go", "committing", "off"]);
const POLICIES = new Set(["hold", "auto", "unknown"]);
const RESULTS = new Set(["pending", "committed", "failed", "partial", "held", "done"]);
const OUTCOMES = new Set(["committed", "failed", "waiting", "held"]);

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const optionalString = (value: unknown, field: string): string | undefined => {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string") throw new Error(`${field} is not a string`);
  return value;
};
const stringMap = (value: unknown, field: string): Record<string, string> => {
  if (value === undefined || value === null) return {};
  if (!isObject(value)) throw new Error(`${field} is not an object`);
  for (const [key, entry] of Object.entries(value))
    if (typeof entry !== "string") throw new Error(`${field}.${key} is not a string`);
  return value as Record<string, string>;
};

const parseFailed = (value: unknown): Record<string, LoaderFailedMark> => {
  if (value === undefined || value === null) return {};
  if (!isObject(value)) throw new Error("state.json failed is not an object");
  const marks: Record<string, LoaderFailedMark> = {};
  for (const [component, entry] of Object.entries(value)) {
    const field = `state.json failed.${component}`;
    if (!isObject(entry) || typeof entry.version !== "string" || entry.version === "")
      throw new Error(`${field} has no version`);
    const at = optionalString(entry.at, `${field}.at`);
    const until = optionalString(entry.until, `${field}.until`);
    marks[component] = {
      version: entry.version,
      why: optionalString(entry.why, `${field}.why`) ?? "",
      class: optionalString(entry.class, `${field}.class`) ?? "",
      ...(at === undefined ? {} : { at }),
      ...(until === undefined ? {} : { until }),
    };
  }
  return marks;
};

const parseRequest = (value: unknown, index: number): LoaderRequest => {
  const field = `requests[${index}]`;
  if (!isObject(value) || typeof value.id !== "string" || value.id === "")
    throw new Error(`${field} has no id`);
  const outcome: Record<string, LoaderRequestOutcome> = {};
  if (value.outcome !== undefined && value.outcome !== null) {
    if (!isObject(value.outcome)) throw new Error(`${field}.outcome is not an object`);
    for (const [component, entry] of Object.entries(value.outcome)) {
      if (!isObject(entry) || typeof entry.state !== "string" || !OUTCOMES.has(entry.state))
        throw new Error(`${field}.outcome.${component} has no known state`);
      const why = optionalString(entry.why, `${field}.outcome.${component}.why`);
      const version = optionalString(entry.version, `${field}.outcome.${component}.version`);
      outcome[component] = {
        state: entry.state as LoaderRequestOutcome["state"],
        ...(why === undefined ? {} : { why }),
        ...(version === undefined ? {} : { version }),
      };
    }
  }
  if (typeof value.result !== "string" || !RESULTS.has(value.result))
    throw new Error(`${field}.result ${String(value.result)} is unknown`);
  const targets = Array.isArray(value.targets)
    ? value.targets.filter((target): target is string => typeof target === "string")
    : [];
  return {
    id: value.id,
    kind: typeof value.kind === "string" ? value.kind : "",
    targets,
    at: typeof value.at === "string" ? value.at : "",
    done: value.done === true,
    outcome,
    resolved: stringMap(value.resolved, `${field}.resolved`),
    result: value.result as LoaderRequestResult,
  };
};

/**
 * Reads one `state.json` text. Throws with the reason on anything that is not schema 1 as C2
 * writes it, so a reader never takes a half or foreign file for "nothing committed"; fields C2
 * does not name are ignored, so the loader may add some.
 */
export const parseLoaderState = (text: string): LoaderState => {
  const value: unknown = JSON.parse(text);
  if (!isObject(value)) throw new Error("state.json is not an object");
  if (value.schema !== LOADER_STATE_SCHEMA)
    throw new Error(
      `state.json schema ${String(value.schema)}, this server reads ${LOADER_STATE_SCHEMA}`,
    );
  if (typeof value.phase !== "string" || !PHASES.has(value.phase))
    throw new Error(`state.json phase ${String(value.phase)} is unknown`);
  if (typeof value.zcpGeneration !== "number" || !Number.isInteger(value.zcpGeneration))
    throw new Error("state.json has no zcpGeneration");
  const committed: Record<string, LoaderComponent> = {};
  if (value.committed !== undefined && value.committed !== null) {
    if (!isObject(value.committed)) throw new Error("state.json committed is not an object");
    for (const [component, entry] of Object.entries(value.committed)) {
      if (!isObject(entry) || typeof entry.version !== "string" || entry.version === "")
        throw new Error(`state.json committed.${component} has no version`);
      committed[component] = {
        version: entry.version,
        sha256: typeof entry.sha256 === "string" ? entry.sha256 : "",
      };
    }
  }
  if (typeof value.policy !== "string" || !POLICIES.has(value.policy))
    throw new Error(`state.json policy ${String(value.policy)} is unknown`);
  if (typeof value.enabled !== "boolean") throw new Error("state.json has no enabled");
  const policy = value.policy;
  const capabilities: Record<string, ReadonlyArray<string>> = {};
  if (isObject(value.capabilities))
    for (const [component, list] of Object.entries(value.capabilities))
      if (Array.isArray(list))
        capabilities[component] = list.filter(
          (entry): entry is string => typeof entry === "string",
        );
  const lastAsk = optionalString(value.lastAsk, "lastAsk");
  const offer = value.offer === undefined ? undefined : stringMap(value.offer, "offer");
  const lastAskError = optionalString(value.lastAskError, "lastAskError");
  const lastDiscovery = optionalString(value.lastDiscovery, "lastDiscovery");
  const abandoned =
    isObject(value.abandoned) &&
    typeof value.abandoned.attempt === "string" &&
    value.abandoned.attempt !== ""
      ? {
          attempt: value.abandoned.attempt,
          at: typeof value.abandoned.at === "string" ? value.abandoned.at : "",
        }
      : undefined;
  return {
    phase: value.phase as LoaderState["phase"],
    committed,
    zcpGeneration: value.zcpGeneration,
    available: stringMap(value.available, "available"),
    ...(offer === undefined ? {} : { offer }),
    policy: policy as LoaderState["policy"],
    enabled: value.enabled,
    ...(lastAsk === undefined ? {} : { lastAsk }),
    ...(lastAskError === undefined ? {} : { lastAskError }),
    ...(lastDiscovery === undefined ? {} : { lastDiscovery }),
    waiting: stringMap(value.waiting, "waiting"),
    failed: parseFailed(value.failed),
    requests: Array.isArray(value.requests) ? value.requests.map(parseRequest) : [],
    capabilities,
    ...(abandoned === undefined ? {} : { abandoned }),
  };
};

/** One read of the file at `path`: absent, read, or failed with why. */
export const readLoaderStateFile = (path: string): LoaderStateRead => {
  let text: string;
  try {
    text = NodeFS.readFileSync(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { kind: "absent" };
    return { kind: "failed", why: `state.json unreadable: ${(error as Error).message}` };
  }
  try {
    return { kind: "read", state: parseLoaderState(text) };
  } catch (error) {
    return { kind: "failed", why: (error as Error).message };
  }
};

/**
 * The zcp generation this server's open sessions must be moved to, if any: the generation the
 * loader committed now, when it is past the one the sessions were started with. A read that is
 * not a state (absent, failed) moves nothing; the baseline is the first generation seen.
 */
const zcpGenerationToReplace = (
  baseline: number | undefined,
  read: LoaderStateRead,
): number | undefined =>
  read.kind === "read" && baseline !== undefined && read.state.zcpGeneration > baseline
    ? read.state.zcpGeneration
    : undefined;

/** Whether the loader's last ask of HQ went unanswered, so what it holds waits for its timer. */
export const loaderMissedHq = (path: string | undefined): Effect.Effect<boolean> =>
  Effect.sync(() => {
    const read = path === undefined ? undefined : readLoaderStateFile(path);
    return read?.kind === "read" && read.state.lastAskError !== undefined;
  });

/**
 * A request to the loader (C4, revision 7): `update` for a person's Update, `wake` for a run now.
 * Targets: each named component's newest offered version (""); one not named stays as it is.
 */
export interface LoaderInboxRequest {
  readonly id: string;
  readonly kind: "update" | "wake";
  readonly targets?: Readonly<Partial<Record<"mate" | "zcp", "">>>;
}

export class LoaderRequestNotWritten extends Data.TaggedError("LoaderRequestNotWritten")<{
  readonly cause: unknown;
}> {
  get diskFull(): boolean {
    const { cause } = this;
    return (
      typeof cause === "object" &&
      cause !== null &&
      "code" in cause &&
      (cause.code === "ENOSPC" || cause.code === "EDQUOT")
    );
  }
}

/**
 * Writes one request into `inbox/` beside `state.json`: `.<id>.tmp` first, renamed to
 * `<id>.json`. The rename is the loader's acceptance (C4): from then the request is durable and
 * its receipt comes in `state.json` `requests` by the same id, so no zcp stands between a
 * person's Update and the loader.
 */
export const writeLoaderRequest = (statePath: string, request: LoaderInboxRequest): void => {
  const inbox = NodePath.join(NodePath.dirname(statePath), "inbox");
  const temporary = NodePath.join(inbox, `.${request.id}.tmp`);
  NodeFS.writeFileSync(temporary, JSON.stringify(request));
  NodeFS.renameSync(temporary, NodePath.join(inbox, `${request.id}.json`));
};

export class LoaderStateReader extends Context.Service<
  LoaderStateReader,
  {
    /** The last read of `state.json`; absent when the server is not under the loader. */
    readonly current: Effect.Effect<LoaderStateRead>;
    /** {@link current} now, then at every change of the file. */
    readonly changes: Stream.Stream<LoaderStateRead>;
    /** Hands the loader one request ({@link writeLoaderRequest}); fails when no loader runs here. */
    readonly request: (request: LoaderInboxRequest) => Effect.Effect<void, LoaderRequestNotWritten>;
  }
>()("t3/zerops/loaderState/LoaderStateReader") {}

const sameRead = (a: LoaderStateRead, b: LoaderStateRead) =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * Watches `MATE_LOADER_STATE` (C3b, carried by the gate's attempt) when the loader started this server; without it the read is
 * absent and never changes. The watch is armed before each read, so a write between them still
 * wakes it.
 */
export const make = (
  path: string | undefined,
  watch: (files: ReadonlyArray<string>) => WatchFiles = watchFiles,
) =>
  Effect.gen(function* () {
    if (path === undefined || path === "") {
      const absent: LoaderStateRead = { kind: "absent" };
      return LoaderStateReader.of({
        current: Effect.succeed(absent),
        changes: Stream.make(absent),
        request: () => new LoaderRequestNotWritten({ cause: "no release loader runs here" }),
      });
    }
    const watcher = yield* watch([path]);
    const ref = yield* SubscriptionRef.make<LoaderStateRead>(readLoaderStateFile(path));
    yield* Effect.forkScoped(
      Effect.forever(
        watcher.next.pipe(
          Effect.andThen(
            SubscriptionRef.update(ref, (previous) => {
              const next = readLoaderStateFile(path);
              return sameRead(previous, next) ? previous : next;
            }),
          ),
        ),
      ),
    );
    return LoaderStateReader.of({
      current: SubscriptionRef.get(ref),
      changes: SubscriptionRef.changes(ref),
      request: (request) =>
        Effect.try({
          try: () => writeLoaderRequest(path, request),
          catch: (cause) => new LoaderRequestNotWritten({ cause }),
        }),
    });
  });

/**
 * Moves open agent sessions to every zcp the loader commits after this server started (C3e,
 * section 6 step 5): the first generation read is the one they were started with; each rise is
 * told until every open session took it (audit F7): one not taken is told again at the next read,
 * and the engine closes each session at rest, never under a turn.
 */
export const followZcpGenerations = (
  reads: Stream.Stream<LoaderStateRead>,
  replaceTools: (generation: number) => Effect.Effect<boolean>,
) => {
  let baseline: number | undefined;
  // A generation committed and not yet taken by every session.
  let wanted: number | undefined;
  return reads.pipe(
    Stream.runForEach((read) => {
      const generation = zcpGenerationToReplace(baseline, read) ?? wanted;
      if (read.kind === "read" && baseline === undefined) baseline = read.state.zcpGeneration;
      if (generation === undefined) return Effect.void;
      return replaceTools(generation).pipe(
        Effect.map((taken) => {
          if (taken) {
            if (baseline === undefined || generation > baseline) baseline = generation;
            wanted = undefined;
          } else wanted = generation;
        }),
      );
    }),
  );
};

export const layer = Layer.effect(
  LoaderStateReader,
  Effect.gen(function* () {
    return yield* make(loaderAttempt()?.statePath);
  }),
);
