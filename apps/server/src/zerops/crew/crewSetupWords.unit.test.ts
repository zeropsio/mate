import { expect, it } from "vite-plus/test";

import { classifyExit } from "./CrewChecks.ts";
import { setupCause } from "./crewSetupWords.ts";

const causeOf = (code: number, tail: string) => {
  const outcome = classifyExit(code, tail, 30, 600);
  return outcome._tag === "passed" ? null : setupCause(outcome);
};

const NO_PACKAGE = [
  "npm error code ENOENT",
  "npm error syscall open",
  "npm error path /var/www/.crew/main-sol/package.json",
  "npm error errno -2",
  "npm error enoent Could not read package.json: Error: ENOENT: no such file or directory, open '/var/www/.crew/main-sol/package.json'",
  "npm error enoent This is related to npm not being able to find a file.",
  "npm error enoent",
  "npm error A complete log of this run can be found in: /root/.npm/_logs/2026-12-12T09_14_03_001Z-debug-0.log",
  "",
].join("\n");

const NOT_FOUND = [
  "npm error code E404",
  "npm error 404 Not Found - GET https://registry.npmjs.org/left-padd - Not found",
  "npm error A complete log of this run can be found in:",
  "npm error     /root/.npm/_logs/2026-12-12T09_20_41_002Z-debug-0.log",
  "",
].join("\n");

// witness: apps/server/src/zerops/crew/CrewChecks.ts |         : code > 128 && code <= 128 + HIGHEST_SIGNAL →         : code > 128
it('CM-SETUPCAUSE: A builder\'s setup that failed says its command\'s own failing line: npm finding no package.json (its exit 254) is "no package.json in this copy", another failure its error line, and only a death by signal is a stop; breaks: the copy\'s row says "killed" and a log path inside the container, and nobody sees that the copy holds no app', () => {
  expect([
    causeOf(254, NO_PACKAGE),
    causeOf(1, NOT_FOUND),
    causeOf(127, "sh: 1: pnpm: not found\n"),
    causeOf(137, ""),
  ]).toEqual([
    "no package.json in this copy",
    "404 Not Found - GET https://registry.npmjs.org/left-padd - Not found",
    "pnpm: not found",
    "it was stopped before it finished",
  ]);
});
