/**
 * What a Zerops step runs now (Karel 2026-12-20: an import's build ran nine minutes under
 * "Import services from YAML" and a clock, and nothing said it was building): the project's
 * running processes as the platform reports them (`runningLines`), those the call started —
 * begun after it, as a card attributes them (`attributeActivity`: at most 5 s before it).
 */
import type { RunningLine } from "@t3tools/client-runtime/zerops/activity/runningNow";

/** The Zerops calls that wait on a platform process: an import, a deploy, a service's change. */
const WAITS_ON_PLATFORM = /(?:^|__)zerops_(?:import|deploy|manage|subdomain|scale)$/u;

/** How long before a call's start a process it started may be stamped (the clocks differ). */
const SKEW_MS = 5_000;

/** The operations whose call waits on a Zerops process; a deploy and a stand-up read their own. */
const OPERATION_WAITS = new Set(["bootstrap", "import", "subdomain", "scale", "manage"]);

/** Whether an operation's line in the working row says what the platform runs for it. */
export function operationWaitsOnPlatform(kind: string): boolean {
  return OPERATION_WAITS.has(kind);
}

/**
 * Whether the set-up's row in the tray says what the platform runs for it: its services build with
 * no row of their own, unless another operation's row beside it names them.
 */
export function setupSaysRuns(operations: ReadonlyArray<{ readonly kind: string }>): boolean {
  return operations.length === 1 && operations[0]?.kind === "bootstrap";
}

/** Whether a call waits on a Zerops process while it runs. */
export function waitsOnPlatform(toolName: string | undefined): boolean {
  return toolName !== undefined && WAITS_ON_PLATFORM.test(toolName);
}

/**
 * The lines of what runs now for a call begun at `startedAt`: a build, deploy or start before
 * work that only waits behind it on the same service, so the line says what moves.
 */
export function stepRunsNow(
  lines: ReadonlyArray<RunningLine>,
  startedAt: string,
): ReadonlyArray<RunningLine> {
  const began = Date.parse(startedAt);
  if (Number.isNaN(began)) return [];
  const mine = lines.filter((line) => Date.parse(line.since) >= began - SKEW_MS);
  return mine.filter(
    (line) =>
      !line.waiting || !mine.some((other) => other.service === line.service && !other.waiting),
  );
}
