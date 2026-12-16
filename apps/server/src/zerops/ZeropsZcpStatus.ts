/**
 * zcp's status file (`ZCP_STATUS_FILE`), the one read, parse and watch of it: what runs for the
 * Mate's application, its copies, its runtimes and its stand-up, as zcp writes them.
 *
 * A read has three outcomes: the status, absent (zcp names no file or has written none yet) and
 * unreadable (the file cannot be read, holds no JSON, or is of another version). zcp writes the
 * file by an atomic rename, so unreadable is no write in progress: it is logged here, once each
 * time a read turns unreadable rather than at every read, and every reader takes it as no status,
 * as it takes an absent file; nothing older is held in its place.
 *
 * @module ZeropsZcpStatus
 */
import {
  StandUpHeadline,
  StandUpRowKind,
  StandUpRowState,
  ZcpErrorClass,
  ZeropsCopyStatus,
  type StandUpRow,
  type StandUpVerdict,
} from "@t3tools/contracts";
import {
  HqRun,
  PAGES_UNKNOWN,
  PagesAt,
  RunIdentity,
  RunInstant,
  RunListener,
  ServicePages,
} from "@t3tools/shared/hqChanges";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";

import { ServerConfig } from "../config.ts";
import { watchFiles, type WatchFiles } from "./fileWatch.ts";
import { readKept } from "./keptFile.ts";

export type RuntimesState = "none" | "pending" | "importing" | "done" | "failed";
export type StandUpState = "idle" | "running" | "done" | "failed";
export type StandUpServiceStep = "build" | "deploy" | "verify";
export type StandUpServiceState = "pending" | "running" | "done" | "failed";

export interface StandUpService {
  readonly hostname: string;
  readonly step: StandUpServiceStep;
  readonly state: StandUpServiceState;
  readonly processId: string;
  readonly at: string;
  readonly error: string;
}

/**
 * The zcp MCP server running a stand-up: its PID and its start time, which tells it from a later
 * process under the same PID (`/proc/<pid>/stat`'s field 22; empty where zcp could not read it).
 */
export interface ZcpProcess {
  readonly pid: number;
  readonly start: string;
}

/** `ZCP_STATUS_FILE`, version 1, as far as this build reads it. */
export interface ZcpStatus {
  /** The copy sets zcp has read, independent of any conversation. */
  readonly copies?: ZeropsCopyStatus | undefined;
  /**
   * What runs for the Mate's application, as zcp composed it (spec-mate §1.0a, §2.8e);
   * `undefined` where zcp has not said, or said it unreadably.
   */
  readonly runs?: ReadonlyArray<HqRun> | undefined;
  readonly runtimes:
    | {
        /** A state this build does not know reads as `undefined`. */
        readonly state: RuntimesState | undefined;
        readonly startedAt: string;
        readonly endedAt: string;
      }
    | undefined;
  readonly standup:
    | {
        readonly state: StandUpState | undefined;
        readonly phase: string;
        readonly startedAt: string;
        /**
         * When the call now running it began: a later call's start for a section it goes on
         * with (the stage call's); `startedAt` from a zcp that stamps none.
         */
        readonly callStartedAt: string;
        readonly endedAt: string;
        readonly error: string;
        readonly services: ReadonlyArray<StandUpService>;
        /** Its process; `undefined` from a zcp that names none. */
        readonly process: ZcpProcess | undefined;
        /** The pooled stand-up's verdict; `undefined` where zcp wrote none (no pooled part). */
        readonly verdict: StandUpVerdict | undefined;
      }
    | undefined;
}

const RUNTIMES_STATES: ReadonlyArray<RuntimesState> = [
  "none",
  "pending",
  "importing",
  "done",
  "failed",
];
const STAND_UP_STATES: ReadonlyArray<StandUpState> = ["idle", "running", "done", "failed"];
const SERVICE_STEPS: ReadonlyArray<StandUpServiceStep> = ["build", "deploy", "verify"];
const SERVICE_STATES: ReadonlyArray<StandUpServiceState> = ["pending", "running", "done", "failed"];

const VERDICT_HEADLINES = StandUpHeadline.literals;
const ROW_KINDS = StandUpRowKind.literals;
const ROW_STATES = StandUpRowState.literals;
const ERROR_CLASSES = ZcpErrorClass.literals;

const record = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
const text = (value: unknown): string => (typeof value === "string" ? value : "");
const oneOf = <T extends string>(values: ReadonlyArray<T>, value: unknown): T | undefined =>
  (values as ReadonlyArray<unknown>).includes(value) ? (value as T) : undefined;

const readService = (value: unknown): StandUpService | undefined => {
  const row = record(value);
  const step = oneOf(SERVICE_STEPS, row?.["step"]);
  const state = oneOf(SERVICE_STATES, row?.["state"]);
  const hostname = text(row?.["hostname"]);
  if (row === undefined || step === undefined || state === undefined || hostname === "") {
    return undefined;
  }
  return {
    hostname,
    step,
    state,
    processId: text(row["processId"]),
    at: text(row["at"]),
    error: text(row["error"]),
  };
};

const readVerdictRow = (value: unknown): StandUpRow | undefined => {
  const row = record(value);
  const kind = oneOf(ROW_KINDS, row?.["kind"]);
  const state = oneOf(ROW_STATES, row?.["state"]);
  const hostname = text(row?.["hostname"]);
  if (row === undefined || kind === undefined || state === undefined || hostname === "") {
    return undefined;
  }
  const errorClass = oneOf(ERROR_CLASSES, row["class"]);
  return {
    hostname,
    kind,
    commit: text(row["commit"]),
    state,
    appVersionId: text(row["appVersionId"]),
    processId: text(row["processId"]),
    ...(errorClass === undefined ? {} : { class: errorClass }),
    cause: text(row["cause"]),
    next: text(row["next"]),
  };
};

/**
 * The verdict as zcp wrote it; `undefined` where it wrote none, or one whose headline this build
 * does not know — a row this build cannot read is left out, never guessed.
 */
const readVerdict = (value: unknown): StandUpVerdict | undefined => {
  const verdict = record(value);
  const headline = oneOf(VERDICT_HEADLINES, verdict?.["headline"]);
  if (verdict === undefined || headline === undefined) return undefined;
  return {
    headline,
    rows: (Array.isArray(verdict["rows"]) ? verdict["rows"] : []).flatMap((row) => {
      const read = readVerdictRow(row);
      return read === undefined ? [] : [read];
    }),
  };
};

const readProcess = (value: unknown): ZcpProcess | undefined => {
  const row = record(value);
  const pid = row?.["pid"];
  if (typeof pid !== "number" || !Number.isSafeInteger(pid) || pid <= 0) return undefined;
  return { pid, start: text(row?.["start"]) };
};

const decodeCopyStatus = Schema.decodeUnknownOption(ZeropsCopyStatus);
const decodeRuns = Schema.decodeUnknownOption(Schema.Array(HqRun));
const isIdentity = Schema.is(RunIdentity);
const isInstant = Schema.is(RunInstant);
const isListeners = Schema.is(Schema.Array(RunListener));
const isPages = Schema.is(ServicePages);
const isPagesAt = Schema.is(PagesAt);

/**
 * A run's places and pages as HQ's protocol (Runs) takes them, refused here where they enter: a
 * member that breaks its rule counts as not said, and pages that break theirs, or have no commit
 * they were read at, as `unknown`, so metadata never costs the run or the report. A preview's pages
 * are its build's, never a run's. The run's own fields are left to {@link HqRun}.
 */
export const runAtDoor = (raw: unknown): unknown => {
  const row = record(raw);
  if (row === undefined) return raw;
  const slot = row["slot"];
  const kept: Record<string, unknown> = { ...row };
  const keepWhere = (key: string, holds: (value: unknown) => boolean) => {
    if (key in kept && !holds(kept[key])) delete kept[key];
  };
  keepWhere("serviceId", isIdentity);
  keepWhere("appVersionId", (value) => slot !== "dev" && isIdentity(value));
  keepWhere("acquiredAt", (value) => slot === "dev" && isInstant(value));
  keepWhere("listeners", isListeners);
  const pages = kept["pages"];
  const at = kept["pagesAt"];
  delete kept["pagesAt"];
  if (!("pages" in kept) || slot === "preview") {
    delete kept["pages"];
    return kept;
  }
  const read =
    isPages(pages) &&
    pages.state !== "unknown" &&
    isPagesAt(at) &&
    (at.dirty === undefined || slot === "dev");
  return read ? { ...kept, pagesAt: at } : { ...kept, pages: PAGES_UNKNOWN };
};

/**
 * zcp's status file, tolerantly: unknown fields are ignored, and a file of
 * another version is not read at all — a field a reader may ignore arrives
 * within the version, one it must understand with a bump.
 */
export const parseZcpStatus = (raw: unknown): ZcpStatus | undefined => {
  const file = record(raw);
  if (file === undefined || file["version"] !== 1) return undefined;
  const runtimes = record(file["runtimes"]);
  const standup = record(file["standup"]);
  return {
    copies: Option.getOrUndefined(decodeCopyStatus(file["copies"])),
    runs: Option.getOrUndefined(
      decodeRuns(Array.isArray(file["runs"]) ? file["runs"].map(runAtDoor) : file["runs"]),
    ),
    runtimes:
      runtimes === undefined
        ? undefined
        : {
            state: oneOf(RUNTIMES_STATES, runtimes["state"]),
            startedAt: text(runtimes["startedAt"]),
            endedAt: text(runtimes["endedAt"]),
          },
    standup:
      standup === undefined
        ? undefined
        : {
            state: oneOf(STAND_UP_STATES, standup["state"]),
            phase: text(standup["phase"]),
            startedAt: text(standup["startedAt"]),
            callStartedAt: text(standup["callStartedAt"]) || text(standup["startedAt"]),
            endedAt: text(standup["endedAt"]),
            error: text(standup["error"]),
            services: (Array.isArray(standup["services"]) ? standup["services"] : []).flatMap(
              (service) => {
                const read = readService(service);
                return read === undefined ? [] : [read];
              },
            ),
            process: readProcess(standup["process"]),
            verdict: readVerdict(standup["verdict"]),
          },
  };
};

const decodeJson = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Unknown));

/** The file's text as this build reads it; none where it is no JSON or of another version. */
const decodeStatus = (text: string): Option.Option<ZcpStatus> =>
  Option.flatMap(decodeJson(text), (raw) => Option.fromUndefinedOr(parseZcpStatus(raw)));

export class ZeropsZcpStatus extends Context.Service<
  ZeropsZcpStatus,
  {
    /** Whether zcp names a status file (`ZCP_STATUS_FILE`): only then does it relay its runs. */
    readonly named: boolean;
    /** zcp's status as the file holds it now; `undefined` where it is absent or unreadable. */
    readonly current: Effect.Effect<ZcpStatus | undefined>;
    /** A watch on the file: `current` is read again at its change; one that never fires where no file is named. */
    readonly changes: WatchFiles;
  }
>()("t3/zerops/ZeropsZcpStatus") {}

export const make = Effect.gen(function* () {
  const file = (yield* ServerConfig).zerops?.statusFile;
  if (file === undefined || file.length === 0) {
    return ZeropsZcpStatus.of({
      named: false,
      current: Effect.succeed(undefined),
      changes: Effect.succeed({ next: Effect.never }),
    });
  }
  const fs = yield* FileSystem.FileSystem;
  // The last read's outcome: a warning is logged where a read turns unreadable, not at each read.
  const lastOutcome = yield* Ref.make<"read" | "absent" | "unreadable">("absent");
  const current = readKept(file, decodeStatus).pipe(
    Effect.provideService(FileSystem.FileSystem, fs),
    Effect.flatMap((read) =>
      Effect.flatMap(Ref.getAndSet(lastOutcome, read.kind), (before) => {
        switch (read.kind) {
          case "read":
            return Effect.succeed(read.value);
          case "absent":
            return Effect.succeed(undefined);
          case "unreadable":
            return before === "unreadable"
              ? Effect.succeed(undefined)
              : Effect.logWarning("zcp status file: unreadable, read as no status", {
                  file,
                  reason: read.reason,
                }).pipe(Effect.as(undefined));
        }
      }),
    ),
  );
  return ZeropsZcpStatus.of({ named: true, current, changes: watchFiles([file]) });
});

export const layer = Layer.effect(ZeropsZcpStatus, make);
