/**
 * CrewChecks - a crewmate's `setup` and `check`, run in its lane on the dev
 * service.
 *
 * `setup` (for example `npm ci`) runs when a lane is created and again when a
 * merge-in changes the lockfile; `check` runs on exactly the tree that will
 * land (the bors rule, CONCEPT §3.2). Both run as
 * `cd .crew/<lane> && <command>` with `CREW_PORT` and the crewmate's `env:`
 * exported, so two lanes' test servers do not both bind 3000 and a lane's
 * tests reach its own database when one is declared.
 *
 * The outcome is classified, not just passed through: a command stopped by
 * its timeout, or killed by a signal before it (whose sender the exit does not
 * say: the kernel's memory killer, a person, another process), ends with that
 * reason and the output it printed, and waits for a person to choose what
 * continues.
 *
 * @module CrewChecks
 */
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { shellQuote } from "../ZeropsWorkspaceAccess.ts";
import { laneDirectory, type CrewSeat } from "./crewLanes.ts";
import { CrewShell, script, type CrewShellError } from "./CrewShell.ts";

/** Both run at most ten minutes unless the crewmate says otherwise (CONCEPT §3.1). */
const DEFAULT_CHECK_TIMEOUT = Duration.minutes(10);

/** How much of a command's output an outcome carries. */
const CHECK_TAIL_BYTES = 4_000;

/** How long the crew session outlives the command's own timeout. */
const SESSION_MARGIN = Duration.seconds(30);

const EXIT_MARKER = "crew-check-exit";
const LANE_MISSING_MARKER = "crew-check-lane-missing";

interface CheckInput {
  readonly host: string;
  readonly lane: CrewSeat;
  readonly kind: "setup" | "check";
  readonly command: string;
  readonly timeout?: Duration.Input | undefined;
  readonly crewPort?: number | undefined;
  readonly env?: Readonly<Record<string, string>> | undefined;
}

export type CheckOutcome =
  | { readonly _tag: "passed"; readonly tail: string }
  | { readonly _tag: "failed"; readonly code: number; readonly tail: string }
  | { readonly _tag: "timed-out"; readonly tail: string }
  | { readonly _tag: "killed"; readonly signal: number; readonly tail: string }
  | { readonly _tag: "lane-missing" };

/**
 * The lane's environment as `export` lines: `CREW_PORT` first, then the
 * crewmate's `env:`. Names are quoted too, so a malformed one fails the
 * command visibly instead of being interpreted.
 */
export const laneEnvironment = (
  crewPort: number | undefined,
  env: Readonly<Record<string, string>> | undefined,
): string =>
  [
    ...(crewPort === undefined ? [] : [`export CREW_PORT=${crewPort}`]),
    ...Object.entries(env ?? {}).map(
      ([name, value]) => `export ${shellQuote(name)}=${shellQuote(value)}`,
    ),
  ]
    .map((line) => `${line}\n`)
    .join("");

/** The highest signal number a shell reports as 128 + n (Linux's `SIGRTMAX`). */
const HIGHEST_SIGNAL = 64;

/**
 * 124 is `timeout`'s own; 128 + n is death by signal n. A code past the signals is the command's
 * own failure: npm ends with 254 when it finds no `package.json`.
 *
 * A death by signal at or past the timeout is the timeout's: `timeout -k 5` sends TERM at the
 * limit and exits 124 only when the command dies of it; a command that outlives TERM (npm waiting
 * on a slow vitest) gets KILL five seconds later and `timeout` exits 137. `elapsed` is whole
 * seconds the script read from `date +%s` around the command, so a KILL from `timeout` reads at
 * least `limit + 4`, and a signal from anyone else before the limit at most `limit`.
 */
export const classifyExit = (
  code: number,
  tail: string,
  elapsed: number,
  limit: number,
): CheckOutcome =>
  code === 0
    ? { _tag: "passed", tail }
    : code === 124
      ? { _tag: "timed-out", tail }
      : code > 128 && code <= 128 + HIGHEST_SIGNAL
        ? elapsed > limit
          ? { _tag: "timed-out", tail }
          : { _tag: "killed", signal: code - 128, tail }
        : { _tag: "failed", code, tail };

export interface CrewChecksService {
  readonly run: (input: CheckInput) => Effect.Effect<CheckOutcome, CrewShellError>;
}

export class CrewChecks extends Context.Service<CrewChecks, CrewChecksService>()(
  "t3/zerops/crew/CrewChecks",
) {}

/**
 * A check judges the committed tree, the one that lands: the copy's untracked
 * (not ignored) files are set aside while it runs and put back after, so none
 * can make it pass. Ignored files — dependencies, build caches — stay.
 */
const SET_ASIDE_UNTRACKED =
  `aside=\n` +
  `if [ "$(git rev-parse --show-toplevel 2>/dev/null)" = "$(pwd -P)" ]; then\n` +
  `  aside=$(mktemp -d) || exit 1\n` +
  `  git -c core.quotePath=false ls-files --others --exclude-standard > "$aside/list" || exit 1\n` +
  `  if [ -s "$aside/list" ]; then\n` +
  `    tar -cf "$aside/files.tar" -T "$aside/list" || exit 1\n` +
  `    while IFS= read -r f; do rm -f -- "$f"; done < "$aside/list"\n` +
  `  fi\n` +
  `fi\n`;
const PUT_BACK_UNTRACKED =
  `if [ -n "$aside" ]; then\n` +
  `  [ ! -f "$aside/files.tar" ] || tar -xf "$aside/files.tar"\n` +
  `  rm -rf "$aside"\n` +
  `fi\n`;

export const make = Effect.gen(function* () {
  const shell = yield* CrewShell;

  const run: CrewChecksService["run"] = (input) =>
    Effect.gen(function* () {
      const timeout = Duration.fromInputUnsafe(input.timeout ?? DEFAULT_CHECK_TIMEOUT);
      const seconds = Math.max(1, Math.ceil(Duration.toSeconds(timeout)));
      const body = script(
        `cd ${shellQuote(laneDirectory(input.lane))} 2>/dev/null || { printf '%s\\n' ${LANE_MISSING_MARKER}; exit 0; }\n` +
          laneEnvironment(input.crewPort, input.env) +
          (input.kind === "check" ? SET_ASIDE_UNTRACKED : "") +
          `log=$(mktemp) || exit 1\n` +
          `start=$(date +%s)\n` +
          `timeout -k 5 ${seconds} sh -c ${shellQuote(input.command)} > "$log" 2>&1 < /dev/null\n` +
          `code=$?\n` +
          `elapsed=$(($(date +%s) - start))\n` +
          (input.kind === "check" ? PUT_BACK_UNTRACKED : "") +
          `printf '%s %s %s\\n' ${EXIT_MARKER} "$code" "$elapsed"\n` +
          `tail -c ${CHECK_TAIL_BYTES} "$log"\n` +
          `rm -f "$log"\n`,
      );
      const result = yield* shell.run(input.host, body, {
        timeout: Duration.sum(timeout, SESSION_MARGIN),
      });
      if (result.stdout.startsWith(LANE_MISSING_MARKER)) {
        return { _tag: "lane-missing" } satisfies CheckOutcome;
      }
      const newline = result.stdout.indexOf("\n");
      const header = result.stdout.slice(0, newline === -1 ? undefined : newline);
      const tail = newline === -1 ? "" : result.stdout.slice(newline + 1);
      const [code = Number.NaN, elapsed = 0] = header.startsWith(`${EXIT_MARKER} `)
        ? header
            .slice(EXIT_MARKER.length + 1)
            .split(" ")
            .map(Number)
        : [];
      return classifyExit(
        Number.isFinite(code) ? code : result.code,
        tail,
        Number.isFinite(elapsed) ? elapsed : 0,
        seconds,
      );
    });

  return CrewChecks.of({ run });
});

export const layer = Layer.effect(CrewChecks, make);
