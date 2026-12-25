/**
 * CrewApp - a crewmate's own app on its crew port (PRD §5.7).
 *
 * The dev service's supervisor `zcp-devsup` owns every process it runs (spec-mate §2.8a.2): the
 * engine adds the app as the supervisor's runtime entry `crew-<crew>-<handle>` over ssh — `cwd` its copy
 * `.crew/<crew>-<handle>`, `port` its crew port — and removes it to stop it. The supervisor starts it as
 * the leader of its own process group, keeps its output in its own log, stops the whole group, and
 * outlives the ssh session that asked, so an OOM that kills the session loses only the answer.
 * Every `ctl` verb is idempotent: `run` of an entry already running as asked starts nothing.
 *
 * A container restart keeps the supervisor's entries; a redeploy drops them, and the engine adds
 * them again once the redeploy ends.
 *
 * A dev service whose supervisor does not answer (its zcp has none yet, or its dev setup runs none)
 * runs the app as before the supervisor, decided at each call: under `setsid`, so it leads its own
 * session and process group, its output in `.crew/<crew>-<handle>.run.log` and its pid in
 * `.crew/<crew>-<handle>.run.pid`, both beside the lane and outside every tree. Stop signals the whole
 * group - the dev server and whatever it spawned - TERM first, KILL after five seconds.
 *
 * `CREW_PORT` is the crewmate's crew port, exported with its `env:` ahead of its *Run command*.
 *
 * The app on the crew port is whatever listens there from the crewmate's copy: the supervisor's
 * entry, the `setsid` fallback's, or the app its crewmate runs itself, as a writer's rules let it
 * keep one running for whoever reviews it. `run` answers that one as running and starts nothing,
 * since a start would only wait out the port the copy's own app holds.
 *
 * @module CrewApp
 */
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import type { CrewAppState } from "@t3tools/contracts";

import { shellQuote } from "../ZeropsWorkspaceAccess.ts";
import { laneEnvironment } from "./CrewChecks.ts";
import { laneDirectory, laneName, type CrewSeat } from "./crewLanes.ts";
import {
  CrewGitError,
  CrewShell,
  field,
  runFields,
  script,
  type CrewShellError,
  type ShellResult,
} from "./CrewShell.ts";

interface AppLane extends CrewSeat {
  readonly host: string;
}

/** A crewmate's app to stop: on its crew port, where it has one, whatever listens from its copy. */
export interface AppStop extends AppLane {
  readonly port: number | null;
}

interface AppRun extends AppLane {
  readonly command: string;
  readonly port: number;
  readonly env?: Readonly<Record<string, string>> | undefined;
}

export type AppStatus =
  | { readonly state: Extract<CrewAppState, "running">; readonly pid: number }
  | { readonly state: Extract<CrewAppState, "stopped"> }
  /** The supervisor tried it and it is not running: `reason` says why, in plain words. */
  | { readonly state: "failed"; readonly reason: string }
  | { readonly state: "lane-missing" };

/** The supervisor's name for a seat's app; a seat's name fits its name rule behind the prefix. */
export const appEntryName = (seat: CrewSeat): string => `crew-${laneName(seat)}`;

/** `zcp-devsup ctl` exit codes (spec-mate §2.8a.2). */
const CTL_NO_SUPERVISOR = 2;
const CTL_UNKNOWN_NAME = 3;

const LANE_MISSING = "crew-app-lane-missing";
const LANE_APP = "crew-app-from-lane";

/** The working directories in the copy at `$lane`, one removed meanwhile included. */
const IN_LANE = `"$lane" | "$lane"/* | "$lane (deleted)" | "$lane"/*" (deleted)"`;

/**
 * Sets `$listeners` to the processes whose working directory is in the copy and that listen on its
 * crew port: the listening socket's inode from `/proc/net/tcp{,6}`, the process holding it, that
 * process's `cwd` (a copy removed meanwhile reads ` (deleted)` behind it). The copy's path is the
 * service root's own, not a `cd` into it, so a removed copy still matches. A process of another
 * user is not read.
 */
const LANE_LISTENERS = (directory: string, port: number) =>
  `lane="$(pwd -P)/${directory}"\n` +
  `listeners=\n` +
  `for inode in $(awk -v p=":${port.toString(16).toUpperCase().padStart(4, "0")}" ` +
  `'toupper(substr($2, length($2) - 4)) == p && $4 == "0A" { print $10 }' /proc/net/tcp /proc/net/tcp6 2>/dev/null); do\n` +
  `  for pid in $(ls -l /proc/[0-9]*/fd 2>/dev/null | awk -v s="socket:[$inode]" ` +
  `'/^\\/proc\\/[0-9]+\\/fd:$/ { split($0, part, "/"); pid = part[3] } index($0, s) { print pid }'); do\n` +
  `    case "$(readlink /proc/$pid/cwd 2>/dev/null)" in\n` +
  `      ${IN_LANE}) listeners="$listeners $pid" ;;\n` +
  `    esac\n` +
  `  done\n` +
  `done\n`;

/** Prints `LANE_APP\t<pid>` and exits when the copy's own app listens on its crew port. */
const LANE_APP_RUNNING = (directory: string, port: number) =>
  LANE_LISTENERS(directory, port) +
  `for pid in $listeners; do printf '%s\\t%s\\n' ${LANE_APP} "$pid"; exit 0; done\n`;

/** Stops the processes `$<list>` names: TERM, then KILL after the stop's grace. */
const stopListed = (list: string): string =>
  `if [ -n "$${list}" ]; then\n` +
  `  kill -s TERM $${list} 2>/dev/null\n` +
  `  n=0\n` +
  `  while [ "$n" -lt ${STOP_GRACE_TENTHS} ]; do\n` +
  `    alive=; for pid in $${list}; do kill -0 "$pid" 2>/dev/null && alive=1; done\n` +
  `    [ -n "$alive" ] || break\n` +
  `    sleep 0.1; n=$((n + 1))\n` +
  `  done\n` +
  `  [ -z "$alive" ] || kill -s KILL $${list} 2>/dev/null\n` +
  `fi\n`;

/**
 * Stops every process of the copy listening on its crew port, the app its crewmate ran itself
 * included.
 */
const LANE_APP_STOP = (directory: string, port: number) =>
  LANE_LISTENERS(directory, port) + stopListed("listeners") + `exit 0\n`;

/** Stops every process whose working directory is in the copy, for a copy about to go. */
export const stopLaneProcesses = (directory: string): string =>
  `lane="$(pwd -P)/${directory}"\n` +
  `running=\n` +
  `for process in /proc/[0-9]*; do\n` +
  `  case "$(readlink "$process/cwd" 2>/dev/null)" in\n` +
  `    ${IN_LANE}) running="$running \${process#/proc/}" ;;\n` +
  `  esac\n` +
  `done\n` +
  stopListed("running");

const appLogPath = (seat: CrewSeat): string => `${laneDirectory(seat)}.run.log`;
const appPidPath = (seat: CrewSeat): string => `${laneDirectory(seat)}.run.pid`;

const APP_SCRIPT_TIMEOUT = Duration.seconds(30);

/** Seconds between TERM and KILL, in tenths polled by the stop script. */
const STOP_GRACE_TENTHS = 50;

/**
 * One server of the supervisor's answer; only what the app's status needs. `exit` is its last end
 * nobody asked for: a start that failed signals `port_busy` or `start_failed` (spec-mate §2.8a.2).
 */
const SupervisedServer = Schema.Struct({
  status: Schema.String,
  pid: Schema.Number,
  exit: Schema.optional(
    Schema.NullOr(Schema.Struct({ code: Schema.Number, signal: Schema.String })),
  ),
});
const SupervisorAnswer = Schema.Struct({
  servers: Schema.Record(Schema.String, SupervisedServer),
});
const decodeAnswer = Schema.decodeUnknownOption(Schema.fromJsonString(SupervisorAnswer));

export interface CrewAppService {
  /** Starts the app unless it already runs as asked; either way, its status. */
  readonly run: (input: AppRun) => Effect.Effect<AppStatus, CrewShellError | CrewGitError>;
  /** Stops the app and everything listening on its crew port from its copy. */
  readonly stop: (lane: AppStop) => Effect.Effect<AppStatus, CrewShellError | CrewGitError>;
  /**
   * Whether an app runs on the crew port from the copy, whoever started it (the supervisor's
   * entry or its crewmate, as its rules let it): the Try it probe, nothing started.
   */
  readonly probe: (lane: AppStop) => Effect.Effect<AppStatus, CrewShellError | CrewGitError>;
}

export class CrewApp extends Context.Service<CrewApp, CrewAppService>()("t3/zerops/crew/CrewApp") {}

/** Prints the running pid and exits when the pidfile names a live process. */
const IF_RUNNING = (pidFile: string) =>
  `if [ -f ${pidFile} ] && pid=$(cat ${pidFile}) && [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then\n` +
  `  printf 'state\\trunning\\npid\\t%s\\n' "$pid"; exit 0\n` +
  `fi\n`;

const toStatus = (out: ReadonlyArray<readonly [string, string]>): AppStatus => {
  const state = field(out, "state");
  if (state === "lane-missing") return { state: "lane-missing" };
  return state === "running"
    ? { state: "running", pid: Number(field(out, "pid")) }
    : { state: "stopped" };
};

/**
 * `zcp-devsup ctl` with these arguments, answering in JSON; a service without the binary has no
 * supervisor. `--json` goes first: everything after `--` is the command.
 */
const ctl = (args: ReadonlyArray<string>): string =>
  `command -v zcp-devsup >/dev/null 2>&1 || exit ${CTL_NO_SUPERVISOR}\n` +
  `exec zcp-devsup ctl --json ${args.map(shellQuote).join(" ")}\n`;

/** Why a crashed app is not running, as the person reads it after *Try it*. */
const crashWords = (exit: { readonly code: number; readonly signal: string }, port: number) => {
  switch (exit.signal) {
    case "port_busy":
      return `port ${port} is busy`;
    case "start_failed":
      return "it failed to start; its log says why";
    case "":
      return `it exited with code ${exit.code}`;
    default:
      return `it was stopped by ${exit.signal}`;
  }
};

/**
 * The app as the supervisor's answer shows it: a live group runs, `starting` included; a crashed
 * one (a `run` whose start failed answers so, exit 0) failed, with why.
 */
const statusOf = (stdout: string, seat: CrewSeat, port: number): AppStatus | undefined => {
  const answer = decodeAnswer(stdout);
  if (Option.isNone(answer)) return undefined;
  const server = answer.value.servers[appEntryName(seat)];
  if (server === undefined) return { state: "stopped" };
  if (server.status === "running" || server.status === "starting") {
    return { state: "running", pid: server.pid };
  }
  return server.status === "crashed" && server.exit != null
    ? { state: "failed", reason: crashWords(server.exit, port) }
    : { state: "stopped" };
};

export const make = Effect.gen(function* () {
  const shell = yield* CrewShell;

  const failed = (host: string, operation: string, result: ShellResult) =>
    new CrewGitError({
      host,
      operation,
      detail: result.stderr.trim() || result.stdout.trim() || `exit ${result.code}`,
    });

  const runScript = (host: string, operation: string, body: string) =>
    runFields(shell, host, operation, body, APP_SCRIPT_TIMEOUT).pipe(Effect.map(toStatus));

  const setsidRun = (input: AppRun) => {
    const directory = shellQuote(laneDirectory(input));
    const pidFile = shellQuote(appPidPath(input));
    return runScript(
      input.host,
      "appRun",
      `[ -d ${directory} ] || { printf 'state\\tlane-missing\\n'; exit 0; }\n` +
        IF_RUNNING(pidFile) +
        `(\n` +
        `  cd ${directory} || exit 1\n` +
        laneEnvironment(input.port, input.env) +
        `  exec setsid sh -c ${shellQuote(input.command)}\n` +
        `) > ${shellQuote(appLogPath(input))} 2>&1 < /dev/null &\n` +
        `pid=$!\n` +
        `printf '%s\\n' "$pid" > ${pidFile}\n` +
        `printf 'state\\trunning\\npid\\t%s\\n' "$pid"\n`,
    );
  };

  const setsidStop = (lane: AppLane) => {
    const pidFile = shellQuote(appPidPath(lane));
    return runScript(
      lane.host,
      "appStop",
      `if [ -f ${pidFile} ] && pid=$(cat ${pidFile}) && [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then\n` +
        `  kill -s TERM -- -"$pid" 2>/dev/null || kill -s TERM "$pid" 2>/dev/null\n` +
        `  n=0\n` +
        `  while kill -0 "$pid" 2>/dev/null && [ "$n" -lt ${STOP_GRACE_TENTHS} ]; do sleep 0.1; n=$((n + 1)); done\n` +
        `  kill -0 "$pid" 2>/dev/null && kill -s KILL -- -"$pid" 2>/dev/null\n` +
        `fi\n` +
        `rm -f ${pidFile}\n` +
        `printf 'state\\tstopped\\n'\n`,
    );
  };

  const run: CrewAppService["run"] = (input) => {
    const directory = laneDirectory(input);
    const body =
      `[ -d ${shellQuote(directory)} ] || { printf '%s\\n' ${LANE_MISSING}; exit 0; }\n` +
      LANE_APP_RUNNING(directory, input.port) +
      ctl([
        "run",
        "--name",
        appEntryName(input),
        "--cwd",
        directory,
        "--port",
        String(input.port),
        "--",
        laneEnvironment(input.port, input.env) + input.command,
      ]);
    return Effect.flatMap(
      shell.run(input.host, script(body), { timeout: APP_SCRIPT_TIMEOUT }),
      (result): Effect.Effect<AppStatus, CrewShellError | CrewGitError> => {
        if (result.code === CTL_NO_SUPERVISOR) return setsidRun(input);
        if (result.code === 0 && result.stdout.trim() === LANE_MISSING) {
          return Effect.succeed({ state: "lane-missing" });
        }
        const [mark, pid] = result.stdout.trim().split("\t");
        if (result.code === 0 && mark === LANE_APP && pid !== undefined) {
          return Effect.succeed({ state: "running", pid: Number(pid) });
        }
        const status = result.code === 0 ? statusOf(result.stdout, input, input.port) : undefined;
        return status === undefined
          ? Effect.fail(failed(input.host, "appRun", result))
          : Effect.succeed(status);
      },
    );
  };

  // Once the supervisor forgot the entry, nothing of the app's runs.
  // What its crewmate left listening on the crew port from its copy goes too.
  const stopListeners = (lane: AppStop) =>
    typeof lane.port !== "number"
      ? Effect.void
      : Effect.flatMap(
          shell.run(lane.host, script(LANE_APP_STOP(laneDirectory(lane), lane.port)), {
            timeout: APP_SCRIPT_TIMEOUT,
          }),
          (result) =>
            result.code === 0 ? Effect.void : Effect.fail(failed(lane.host, "appStop", result)),
        );

  const stop: CrewAppService["stop"] = (lane) =>
    Effect.flatMap(
      shell.run(lane.host, script(ctl(["rm", appEntryName(lane)])), {
        timeout: APP_SCRIPT_TIMEOUT,
      }),
      (result): Effect.Effect<AppStatus, CrewShellError | CrewGitError> => {
        const entry: Effect.Effect<AppStatus, CrewShellError | CrewGitError> =
          result.code === CTL_NO_SUPERVISOR
            ? setsidStop(lane)
            : result.code === 0 || result.code === CTL_UNKNOWN_NAME
              ? Effect.succeed({ state: "stopped" })
              : Effect.fail(failed(lane.host, "appStop", result));
        return Effect.tap(entry, () => stopListeners(lane));
      },
    );

  const probe: CrewAppService["probe"] = (lane) =>
    typeof lane.port !== "number"
      ? Effect.succeed({ state: "stopped" } as const)
      : Effect.flatMap(
          shell.run(lane.host, script(LANE_APP_RUNNING(laneDirectory(lane), lane.port)), {
            timeout: APP_SCRIPT_TIMEOUT,
          }),
          (result): Effect.Effect<AppStatus, CrewShellError | CrewGitError> => {
            if (result.code !== 0) return Effect.fail(failed(lane.host, "appProbe", result));
            const [mark, pid] = result.stdout.trim().split("\t");
            return Effect.succeed(
              mark === LANE_APP && pid !== undefined
                ? { state: "running", pid: Number(pid) }
                : { state: "stopped" },
            );
          },
        );

  return CrewApp.of({ run, stop, probe });
});

export const layer = Layer.effect(CrewApp, make);
