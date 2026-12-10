// @effect-diagnostics nodeBuiltinImport:off globalDate:off -- Vitest reports a run to a host log file.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import type { Reporter, TestCase, TestModule, Vitest } from "vite-plus/test/node";
import { failureItemCap, gateLogDirectory, removeGateLogs } from "../gate-log.ts";

type Failure = { readonly title: string; readonly error?: TestErrorLike | undefined };
type TestErrorLike = {
  readonly message: string;
  readonly name?: string | undefined;
  readonly stack?: string | undefined;
  readonly diff?: string | undefined;
  readonly stacks?: ReadonlyArray<{ readonly file: string; readonly line: number }> | undefined;
};

// oxlint-disable-next-line eslint/no-control-regex -- Terminal colour contains ESC.
const plain = (text: string) => text.replace(/\u001b\[[\d;]*m/gu, "");

/**
 * A run's report for the person or agent who started it: one line when green, its log removed;
 * when red, each failing test with its assertion, capped, and the path of the log that holds every
 * test, error and console line.
 */
class CheckReporter implements Reporter {
  private ctx: Vitest | undefined;
  private logPath = "";
  private started = 0;

  onInit(ctx: Vitest): void {
    this.ctx = ctx;
  }

  // Each run gets its own log, so a watch run's next one has a log after a green one removed its.
  onTestRunStart(): void {
    this.started = Date.now();
    this.logPath = NodePath.join(gateLogDirectory("vitest"), "vitest.log");
    NodeFS.writeFileSync(this.logPath, "", { mode: 0o600 });
  }

  onUserConsoleLog(log: { content: string; type: "stdout" | "stderr" }): void {
    NodeFS.appendFileSync(this.logPath, `[${log.type}] ${log.content}`);
  }

  onTestRunEnd(modules: ReadonlyArray<TestModule>, unhandled: ReadonlyArray<TestErrorLike>): void {
    const root = this.ctx?.config.root ?? process.cwd();
    const relative = (file: string) => NodePath.relative(root, file);
    const failures: Failure[] = [];
    const counts = { passed: 0, failed: 0, skipped: 0 };
    const log: string[] = [];
    for (const module of modules) {
      const file = relative(module.moduleId);
      for (const error of module.errors()) {
        failures.push({ title: file, error });
        log.push(`FAIL ${file}`, errorText(error, true));
      }
      for (const test of module.children.allTests()) {
        const result = test.result();
        const duration = test.diagnostic()?.duration;
        const title = `${file}${line(test, module)} > ${test.fullName}`;
        log.push(
          `${result.state} ${title}${duration === undefined ? "" : ` ${Math.round(duration)}ms`}`,
        );
        if (result.state === "passed") counts.passed += 1;
        else if (result.state === "failed") {
          counts.failed += 1;
          for (const error of result.errors ?? []) log.push(errorText(error, true));
          failures.push({ title, error: result.errors?.[0] });
        } else counts.skipped += 1;
      }
    }
    for (const error of unhandled) {
      failures.push({ title: "unhandled error", error });
      log.push("unhandled error", errorText(error, true));
    }
    NodeFS.appendFileSync(this.logPath, `${log.join("\n")}\n`);
    const seconds = ((Date.now() - this.started) / 1000).toFixed(2);
    const tally = [
      counts.failed ? `${counts.failed} failed` : "",
      `${counts.passed} passed`,
      counts.skipped ? `${counts.skipped} skipped` : "",
    ]
      .filter(Boolean)
      .join(", ");
    const head = `vitest ${failures.length ? "FAIL" : "ok"} · ${tally} · ${modules.length} files · ${seconds}s`;
    if (!failures.length) {
      removeGateLogs(NodePath.dirname(this.logPath));
      process.stdout.write(`${head}\n`);
      return;
    }
    const shown = failures
      .slice(0, failureItemCap)
      .map(({ title, error }) => `FAIL ${title}${error ? `\n${errorText(error, false)}` : ""}`);
    const more = failures.length - failureItemCap;
    process.stdout.write(
      `${[head, ...shown, more > 0 ? `+${more} more in ${this.logPath}` : `log ${this.logPath}`].join("\n")}\n`,
    );
  }
}

/** The failing assertion's line in the test file, else the test's own. */
function line(test: TestCase, module: TestModule): string {
  const result = test.result();
  const frame =
    result.state === "failed"
      ? result.errors?.[0]?.stacks?.find((stack) => stack.file === module.moduleId)
      : undefined;
  const at = frame?.line ?? test.location?.line;
  return at === undefined ? "" : `:${at}`;
}

/** An error's name and message and its diff's changed lines; the log keeps the whole diff and stack. */
function errorText(error: TestErrorLike, full: boolean): string {
  const message = plain(`${error.name ?? "Error"}: ${error.message}`).split("\n");
  const diff = error.diff ? plain(error.diff).split("\n") : [];
  const lines = full
    ? [...message, ...diff, ...(error.stack ? plain(error.stack).split("\n").slice(1) : [])]
    : [
        ...message.slice(0, 4),
        ...diff
          .filter((text) => /^\s*[-+]/u.test(text) && !/^[-+] (?:Expected|Received)$/u.test(text))
          .slice(0, 8),
      ];
  return lines.map((text) => `  ${text}`).join("\n");
}

/**
 * The reporters of a Vitest run. CI's job log and the gate's stage log keep Vitest's whole default
 * report, and the gate prints its own summary; a run a person or agent starts reports through
 * `CheckReporter`.
 */
export function checkReporters(env: NodeJS.ProcessEnv): Array<"default" | Reporter> {
  return env.CI || env.MATE_GATE_TIMINGS ? ["default"] : [new CheckReporter()];
}
