/**
 * Why a builder's setup failed, in the person's words: the command's own failing line out of its
 * output, never the exit status or where its tool wrote a log inside the container. A setup that
 * found no `package.json` says so plainly: that copy holds code without the app, and the crew names
 * whose code it holds (`setupFailedWords`).
 *
 * @module crew/crewSetupWords
 */
import type { CheckOutcome } from "./CrewChecks.ts";

/** At most this much of one line reaches the person. */
const LONGEST_CAUSE = 200;

const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*[A-Za-z]`, "gu");

/** A package manager that found no manifest where it ran: npm, Yarn and pnpm each say it so. */
const NO_MANIFEST =
  /could not read package\.json|couldn't find a package\.json|no package\.json|ERR_PNPM_NO_PKG_MANIFEST|ENOENT[^\n]*package\.json/iu;

/** Lines a tool adds around its failure: where it logged, its codes, its own bookkeeping. */
const NOISE: ReadonlyArray<RegExp> = [
  /complete log of this run/iu,
  /^\S*\/\S+\.log$/u,
  /^(?:npm (?:error|ERR!)) (?:code|syscall|path|errno|enoent)\b/iu,
  /^(?:npm (?:error|ERR!))\s*$/iu,
  /this is related to npm not being able to find a file/iu,
];

/** The prefixes a line carries ahead of what it says. */
const PREFIX = /^(?:npm (?:error|ERR!)|error:?|ERROR:?|sh: \d+:|bash: line \d+:)\s*/u;

const SAYS_FAILURE =
  /error|not found|no such|cannot|can't|couldn't|failed|denied|missing|ENOENT|EACCES/iu;

/** The failing line of a command's output; `null` where it printed nothing to read. */
const failingLine = (tail: string): string | null => {
  const lines = tail
    .replace(ANSI, "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "" && !NOISE.some((noise) => noise.test(line)))
    .map((line) => line.replace(PREFIX, "").trim())
    .filter((line) => line !== "");
  const line = lines.find((candidate) => SAYS_FAILURE.test(candidate)) ?? lines.at(-1);
  return line === undefined ? null : line.slice(0, LONGEST_CAUSE);
};

/** What went wrong in a setup that did not pass, after its command's name. */
export const setupCause = (setup: Exclude<CheckOutcome, { readonly _tag: "passed" }>): string => {
  switch (setup._tag) {
    case "lane-missing":
      return "its copy is gone";
    case "timed-out":
      return "it ran past its time limit";
    case "killed":
      return setup.oom === true
        ? "the container ran out of memory"
        : "it was stopped before it finished";
    case "out-of-heap":
      return setup.heap === null
        ? "it ran out of memory"
        : `it needs more memory than the service's ${setup.heap.serviceGb} GB`;
    case "failed":
      if (NO_MANIFEST.test(setup.tail)) return "no package.json in this copy";
      return failingLine(setup.tail) ?? `it ended with exit code ${setup.code}`;
  }
};
