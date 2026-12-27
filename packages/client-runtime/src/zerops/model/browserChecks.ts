import { browserCheckCaption, browserCheckUrl } from "../operations/phrases.ts";
import type { ZeropsOperation, ZeropsOperationPhase } from "./types.ts";

/** Which page a check looked at, for counting pages: its host and its path. */
export function browserCheckPage(operation: ZeropsOperation): string {
  const url = browserCheckUrl(operation);
  return url === null
    ? browserCheckCaption(operation)
    : `${url.host}${browserCheckCaption(operation)}`;
}

export type BrowserTakeState =
  | "running"
  | "passed"
  | "retried"
  | "failed"
  | "unfinished"
  | "not-known";

/** What a call's phase says of its check; `read`: what it read of the page decides. */
const PHASE = {
  running: "running",
  done: "read",
  failed: "failed",
  declined: "not-known",
  stopped: "not-known",
  interrupted: "not-known",
  reset: "not-known",
  uncertain: "not-known",
} as const satisfies Record<ZeropsOperationPhase, BrowserTakeState | "read">;

/**
 * One check on its own. One that finished without reading the page's errors neither passed nor
 * failed; one whose result cannot be read is not known.
 */
function takeState({ phase, browserSummary: summary }: ZeropsOperation): BrowserTakeState {
  const state = PHASE[phase];
  if (state !== "read") return state;
  if (summary === undefined) return "not-known";
  if (summary.failedStep !== undefined || summary.errorCount > 0) return "failed";
  return summary.unfinished ? "unfinished" : "passed";
}

/**
 * How checks made one after another ended, each and together: the one answer the log, the pictures
 * and the report read. A failure that a later check of the same page passed is a retry, never the
 * page's failure, and that pass settles an earlier check that did not finish; only a pass settles
 * anything. `failures` and `unfinished` count what still stands.
 */
class BrowserChecks {
  readonly #states = new Map<string, BrowserTakeState>();
  readonly takes: readonly ZeropsOperation[];
  readonly passed: number;
  readonly failures: number;
  readonly unfinished: number;
  readonly views: number;
  readonly running: boolean;
  readonly count: number;
  readonly allPassed: boolean;

  constructor(checks: readonly ZeropsOperation[]) {
    const pages = new Set<string>();
    const passedLater = new Set<string>();
    let passed = 0;
    let failures = 0;
    let unfinished = 0;
    let running = false;
    for (let index = checks.length - 1; index >= 0; index--) {
      const check = checks[index]!;
      const page = browserCheckPage(check);
      pages.add(page);
      let state = takeState(check);
      if (state === "passed") {
        passed++;
        passedLater.add(page);
      } else if (state === "failed") {
        if (passedLater.has(page)) state = "retried";
        else failures++;
      } else if (state === "unfinished" && !passedLater.has(page)) {
        unfinished++;
      } else if (state === "running") {
        running = true;
      }
      this.#states.set(check.key, state);
    }
    this.takes = checks;
    this.passed = passed;
    this.failures = failures;
    this.unfinished = unfinished;
    this.views = pages.size;
    this.running = running;
    this.count = checks.length;
    this.allPassed = passed > 0 && passed === checks.length;
  }

  stateOf(check: ZeropsOperation): BrowserTakeState {
    return this.#states.get(check.key) ?? "not-known";
  }
}

export type { BrowserChecks };

export const browserChecks = (checks: readonly ZeropsOperation[]) => new BrowserChecks(checks);
