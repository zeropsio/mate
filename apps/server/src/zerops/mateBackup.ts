/**
 * The Mate's backup of its own state into its project's `matebackup` bucket, which zcp creates,
 * grows and reads (`zcp mate backup put|get <dir>`, zcp docs/mate-contract.md).
 *
 * - **Restore** (`restoreOnEmptyDisk`), before the database opens: on an empty disk (no
 *   `state.sqlite`) the newest point is fetched and placed, and `backup-restored.json` tells the
 *   engine's boot to settle it (`RestoredBackup`): nothing unfinished in the copy goes on. No
 *   point leaves the disk empty; a point that cannot be read leaves `backup-pending.json`, and
 *   while that holds nothing is uploaded, so an empty state never rotates the person's points out.
 * - **Backup** (`mateBackupLayer`): once a day, and at the next start after a missed day, a
 *   consistent copy is staged and uploaded when anything changed since the last upload. The copy
 *   holds no sign-in, session key, secret setting or environment identity.
 *
 * @module zerops/mateBackup
 */
import * as Clock from "effect/Clock";
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schedule from "effect/Schedule";

import { ServerConfig } from "../config.ts";
import * as ProcessRunner from "../processRunner.ts";
import { openRaw } from "./mateUpdateDatabase.ts";
import { isZeropsEnvironment } from "./ZeropsEnvironment.ts";

const ZCP = "zcp";
/** zcp retries a failed upload for about 6 minutes and grows the quota first: 30 minutes bounds it. */
const PUT_TIMEOUT = Duration.minutes(31);
const GET_TIMEOUT = Duration.minutes(20);
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
export const FORMAT = 1;

/** The two migration chains of the database: their tables, or the heads this server knows. */
export interface Chains<A> {
  readonly main: A;
  readonly engine: A;
}

export const RESTORED_FILE = "backup-restored.json";
export const PENDING_FILE = "backup-pending.json";
export const STATE_FILE = "backup-state.json";
/** An operator's nudge: an upload at the next minute, due or not. */
export const NOW_FILE = "backup-now";

/** zcp's one answer line (zcp internal/matebackup). */
export interface BackupAnswer {
  readonly outcome: string;
  readonly point?: string;
  readonly quotaGb?: number;
  readonly grewFromGb?: number;
  readonly neededBytes?: number;
  readonly targetGb?: number;
  readonly error?: string;
}

/** The last line of zcp's output that is a JSON answer; zcp's own notices come before it. */
export const answerOf = (stdout: string): BackupAnswer | undefined => {
  for (const line of stdout.trim().split("\n").toReversed()) {
    const text = line.trim();
    if (!text.startsWith("{")) continue;
    try {
      const parsed = JSON.parse(text) as Partial<BackupAnswer>;
      if (typeof parsed.outcome === "string") return parsed as BackupAnswer;
    } catch {
      // not the answer
    }
  }
  return undefined;
};

const SECRET_KEY = /password|secret|token|apikey|managementkey|^environment$|^env$/iu;

/** Settings as the copy holds them: every field that may carry a secret is left out. */
export const strippedSettings = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(strippedSettings);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !SECRET_KEY.test(key))
      .map(([key, inner]) => [key, strippedSettings(inner)]),
  );
};

/** One JSON value as a line; unknown text read as JSON, or undefined. */
const jsonLine = (value: unknown): string => `${JSON.stringify(value)}\n`;
const readJson = (text: string): unknown => {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
};

/** Whether an upload is due: nudged, or never uploaded or a day since the last, once past a failed one's retry time. */
export const isDue = (input: {
  readonly lastAt: number | undefined;
  readonly now: number;
  readonly nudged: boolean;
  readonly retryAt?: number | undefined;
}): boolean =>
  input.nudged ||
  ((input.retryAt === undefined || input.now >= input.retryAt) &&
    (input.lastAt === undefined || input.now - input.lastAt >= DAY_MS));

/** How long a failed upload waits before the next: a day when this zcp keeps no backup at all. */
export const retryAfter = (outcome: string): number =>
  outcome === "unsupported" ? DAY_MS : HOUR_MS;

/**
 * What zcp's output with no answer line means: an older zcp's usage text is a zcp with no backup,
 * anything else an unreachable one.
 */
export const unanswered = (text: string): BackupAnswer =>
  /usage: zcp mate <status/u.test(text)
    ? { outcome: "unsupported", error: "this zcp keeps no backup" }
    : { outcome: "unreachable", error: text.trim().split("\n")[0] || "no answer" };

export interface Manifest {
  readonly format: number;
  readonly takenAt: string;
  readonly projectId: string;
  readonly heads: { readonly main: number; readonly engine: number };
  readonly lastEventSeq: number;
  readonly bytes: number;
}

/** A point this server can migrate forward: its format known and its schema no newer. */
export const placeable = (
  manifest: Partial<Manifest> | undefined,
  known: Chains<number>,
): string | null => {
  if (manifest?.format !== FORMAT) return "a point of an unknown format";
  const heads = manifest.heads;
  if (heads === undefined || heads.main > known.main || heads.engine > known.engine) {
    return "a point of a newer Mate";
  }
  return null;
};

/** What a point holds beside the database: each moved into the state directory as it was. */
const STATE_ENTRIES = [
  "attachments",
  "assets",
  "settings.json",
  "keybindings.json",
  "automated-tasks.json",
  "environment-id",
];

const runZcp = (args: ReadonlyArray<string>, timeout: Duration.Duration) =>
  Effect.gen(function* () {
    const runner = yield* ProcessRunner.ProcessRunner;
    const config = yield* ServerConfig;
    const result = yield* runner
      .run({
        command: ZCP,
        args: ["mate", "backup", ...args],
        cwd: config.cwd,
        timeout,
        maxOutputBytes: 256 * 1024,
        outputMode: "truncate",
        timeoutBehavior: "timedOutResult",
      })
      .pipe(Effect.option);
    if (result._tag === "None")
      return { outcome: "unreachable", error: "zcp did not run" } as BackupAnswer;
    if (result.value.timedOut)
      return { outcome: "unreachable", error: "zcp timed out" } as BackupAnswer;
    return answerOf(result.value.stdout) ?? unanswered(result.value.stderr || result.value.stdout);
  });

/**
 * Moves a fetched point into an empty state directory: the database, then each entry the point
 * holds over an empty one the server made. Returns the manifest's refusal, or null once placed.
 */
export const placePoint = Effect.fn("placePoint")(function* (
  fetched: string,
  stateDir: string,
  dbPath: string,
  known: Chains<number>,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const manifestFile = path.join(fetched, "manifest.json");
  const manifest = (yield* fs.exists(manifestFile))
    ? (readJson(yield* fs.readFileString(manifestFile)) as Partial<Manifest> | undefined)
    : undefined;
  const refused = placeable(manifest, known);
  if (refused !== null) return refused;
  for (const entry of STATE_ENTRIES) {
    const from = path.join(fetched, entry);
    if (!(yield* fs.exists(from))) continue;
    const to = path.join(stateDir, entry);
    yield* fs.remove(to, { recursive: true, force: true });
    yield* fs.rename(from, to);
  }
  const crew = path.join(fetched, "crew");
  if (yield* fs.exists(crew)) {
    const config = yield* ServerConfig;
    const to = path.join(config.cwd, ".mate", "crew");
    if (!(yield* fs.exists(to))) {
      yield* fs.makeDirectory(path.dirname(to), { recursive: true });
      yield* fs.rename(crew, to);
    }
  }
  // The database last: a stop before this rename leaves the disk empty, restored again next start.
  yield* fs.rename(path.join(fetched, "state.sqlite"), dbPath);
  return null;
});

/**
 * At start, before any connection opens the database: an empty disk takes its newest point.
 * Never fails the start: whatever goes wrong starts the Mate fresh and keeps it from uploading.
 */
export const restoreOnEmptyDisk = Effect.fn("restoreOnEmptyDisk")(
  function* (dbPath: string, known: Chains<number>) {
    const config = yield* ServerConfig;
    if (!isZeropsEnvironment(config)) return;
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    if (yield* fs.exists(dbPath)) return;
    const fetched = path.join(config.stateDir, "backup-restore.tmp");
    const since = DateTime.formatIso(yield* DateTime.now);
    const pending = (why: string) =>
      fs.writeFileString(path.join(config.stateDir, PENDING_FILE), jsonLine({ since, why }));
    yield* fs.remove(fetched, { recursive: true, force: true });
    const answer = yield* runZcp(["get", fetched], GET_TIMEOUT).pipe(
      Effect.provide(ProcessRunner.layer),
    );
    if (answer.outcome === "none" || answer.outcome === "unsupported") {
      yield* Effect.logInfo(
        `mate backup: an empty disk and no backup point (${answer.outcome}): starting fresh`,
      );
      return;
    }
    if (answer.outcome !== "restored") {
      yield* Effect.logWarning(
        "mate backup: no point could be read: starting fresh, uploads held",
        {
          outcome: answer.outcome,
          error: answer.error,
        },
      );
      yield* pending(answer.error ?? answer.outcome);
      return;
    }
    const refused = yield* placePoint(fetched, config.stateDir, dbPath, known);
    yield* fs.remove(fetched, { recursive: true, force: true });
    if (refused !== null) {
      yield* Effect.logWarning(`mate backup: point ${answer.point} not placed: ${refused}`);
      yield* pending(refused);
      return;
    }
    yield* fs.writeFileString(
      path.join(config.stateDir, RESTORED_FILE),
      jsonLine({ point: answer.point ?? "", restoredAt: since }),
    );
    yield* Effect.logInfo(`mate backup: restored point ${answer.point} on an empty disk`);
  },
  (effect) =>
    effect.pipe(
      Effect.catchCause((cause) => Effect.logError("mate backup: restore failed", { cause })),
    ),
);

const copyTree = (fs: FileSystem.FileSystem, from: string, to: string) =>
  Effect.gen(function* () {
    if (!(yield* fs.exists(from))) return;
    yield* fs.copy(from, to);
  });

const treeBytes = (
  fs: FileSystem.FileSystem,
  path: Path.Path,
  dir: string,
): Effect.Effect<number> =>
  Effect.gen(function* () {
    const listed = yield* fs.readDirectory(dir, { recursive: true }).pipe(Effect.option);
    // An unreadable tree counts nothing: the fingerprint then differs, and the point is uploaded.
    const names = listed._tag === "Some" ? listed.value : [];
    let total = 0;
    for (const name of names) {
      const info = yield* fs.stat(path.join(dir, name)).pipe(Effect.option);
      if (info._tag === "Some" && info.value.type === "File") total += Number(info.value.size);
    }
    return total;
  });

/** Stages one consistent copy of the Mate's state in `stage`; answers its manifest. */
export const stagePoint = Effect.fn("stagePoint")(function* (
  stage: string,
  tables: Chains<string>,
) {
  const config = yield* ServerConfig;
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* fs.remove(stage, { recursive: true, force: true });
  yield* fs.makeDirectory(stage, { recursive: true });
  const copy = path.join(stage, "state.sqlite");
  const live = yield* Effect.promise(() => openRaw(config.dbPath));
  yield* Effect.sync(() => {
    try {
      // VACUUM INTO writes a consistent copy, the WAL's commits included.
      live.exec(`VACUUM INTO '${copy.replaceAll("'", "''")}'`);
    } finally {
      live.close();
    }
  });
  const db = yield* Effect.promise(() => openRaw(copy));
  const facts = yield* Effect.sync(() => {
    try {
      // No sign-in and no provider's resume in a copy: a restored Mate is signed into again.
      for (const table of ["auth_sessions", "auth_pairing_links"]) {
        if (db.get(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = '${table}'`)) {
          db.exec(`DELETE FROM ${table}`);
        }
      }
      if (
        db.get(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'provider_session_runtime'",
        )
      ) {
        db.exec("UPDATE provider_session_runtime SET resume_cursor_json = NULL");
      }
      const head = (table: string) =>
        db.get(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = '${table}'`)
          ? Number(db.get(`SELECT MAX(migration_id) AS id FROM "${table}"`)?.id ?? 0)
          : 0;
      const seq = db.get(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'engine_event'",
      )
        ? Number(db.get("SELECT MAX(rowid) AS seq FROM engine_event")?.seq ?? 0)
        : 0;
      db.exec("VACUUM");
      return {
        heads: { main: head(tables.main), engine: head(tables.engine) },
        seq,
      };
    } finally {
      db.close();
    }
  });
  for (const entry of STATE_ENTRIES.filter((name) => name !== "settings.json")) {
    yield* copyTree(fs, path.join(config.stateDir, entry), path.join(stage, entry));
  }
  const settings = yield* fs.readFileString(config.settingsPath).pipe(Effect.option);
  if (settings._tag === "Some") {
    const parsed = readJson(settings.value);
    if (parsed !== undefined) {
      yield* fs.writeFileString(
        path.join(stage, "settings.json"),
        jsonLine(strippedSettings(parsed)),
      );
    }
  }
  yield* copyTree(fs, path.join(config.cwd, ".mate", "crew"), path.join(stage, "crew"));
  const manifest: Manifest = {
    format: FORMAT,
    takenAt: DateTime.formatIso(yield* DateTime.now),
    projectId: config.zerops?.projectId ?? "",
    heads: facts.heads,
    lastEventSeq: facts.seq,
    bytes: yield* treeBytes(fs, path, stage),
  };
  yield* fs.writeFileString(path.join(stage, "manifest.json"), jsonLine(manifest));
  return manifest;
});

/** One check: stages and uploads when due and changed; never while a restore is pending. */
export const backupOnce = Effect.fn("backupOnce")(function* (now: number, tables: Chains<string>) {
  const config = yield* ServerConfig;
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const at = (name: string) => path.join(config.stateDir, name);
  if (yield* fs.exists(at(PENDING_FILE))) return "pending" as const;
  const nudged = yield* fs.exists(at(NOW_FILE));
  // No state read is no upload yet: one is due now.
  const kept = yield* fs.readFileString(at(STATE_FILE)).pipe(Effect.option);
  const last = (kept._tag === "Some" ? (readJson(kept.value) ?? {}) : {}) as {
    lastAt?: number;
    fingerprint?: string;
    retryAt?: number;
  };
  if (!isDue({ lastAt: last.lastAt, now, nudged, retryAt: last.retryAt }))
    return "not-due" as const;
  yield* fs.remove(at(NOW_FILE), { force: true });
  const stage = at("backup-stage");
  const manifest = yield* stagePoint(stage, tables);
  const fingerprint = `${manifest.lastEventSeq}:${manifest.bytes}`;
  if (!nudged && fingerprint === last.fingerprint) {
    yield* fs.remove(stage, { recursive: true, force: true });
    yield* fs.writeFileString(at(STATE_FILE), jsonLine({ ...last, lastAt: now }));
    return "unchanged" as const;
  }
  const answer = yield* runZcp(["put", stage], PUT_TIMEOUT);
  yield* fs.remove(stage, { recursive: true, force: true });
  if (answer.outcome !== "uploaded") {
    yield* fs.writeFileString(
      at(STATE_FILE),
      jsonLine({ ...last, retryAt: now + retryAfter(answer.outcome) }),
    );
    yield* Effect.logWarning(`mate backup: not uploaded: ${answer.outcome}`, answer);
    return answer.outcome;
  }
  yield* fs.writeFileString(
    at(STATE_FILE),
    jsonLine({ lastAt: now, fingerprint, point: answer.point }),
  );
  yield* Effect.logInfo(`mate backup: point ${answer.point} uploaded`, {
    bytes: manifest.bytes,
    quotaGb: answer.quotaGb,
    grewFromGb: answer.grewFromGb,
  });
  return "uploaded" as const;
});

/** The cadence: a check each minute, the first one a minute after the start. */
export const mateBackupLayer = (tables: Chains<string>) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const services = yield* Effect.context<
        ServerConfig | FileSystem.FileSystem | Path.Path | ProcessRunner.ProcessRunner
      >();
      const check = Effect.gen(function* () {
        yield* backupOnce(yield* Clock.currentTimeMillis, tables);
      }).pipe(
        Effect.provide(services),
        Effect.catchCause((cause) => Effect.logError("mate backup: check failed", { cause })),
      );
      yield* Effect.forkScoped(
        Effect.sleep(Duration.minutes(1)).pipe(
          Effect.andThen(check),
          Effect.repeat(Schedule.forever),
        ),
      );
    }),
  ).pipe(Layer.provide(ProcessRunner.layer));
