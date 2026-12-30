#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalConsole:off -- a release step over git and gh.
/**
 * Prints the commit a connector release builds: of main alone, and of green CI. The run that started it
 * names one, and by then a newer one may be green too, whose own waiting run this one replaced; started
 * by hand it is that commit alone, or main's head where none is named. It stands on Node alone, since
 * what it names is installed only after it.
 *
 *   node scripts/connector-source.ts [--from-sha <commit> [--ci-run-id <run>]]
 */
import * as NodeChildProcess from "node:child_process";
import * as NodePath from "node:path";
import * as NodeUtil from "node:util";

import { githubApi, newestGreen, releaseVerdict } from "./ci-blame.ts";

const REPOSITORY = "zeropsio/mate";

export function connectorSource(options: {
  /** `git`'s answer; it throws where git refuses. */
  readonly git: (...args: ReadonlyArray<string>) => string;
  readonly api: ReturnType<typeof githubApi>;
  /** Without a run, by hand: that commit alone. */
  readonly started?: { readonly source: string; readonly runId?: string | undefined } | undefined;
}): string {
  const { git, api, started } = options;
  const main = git("rev-parse", "origin/main");
  if (started === undefined) {
    const verdict = releaseVerdict(api, REPOSITORY, main);
    if ("refusal" in verdict) throw new Error(verdict.refusal);
    return main;
  }
  const { source, runId } = started;
  if (!/^[0-9a-f]{40}$/u.test(source)) throw new Error("--from-sha requires a full commit SHA");
  // First: a branch of a fork may be named main as well, and its commit is none of ours.
  git("merge-base", "--is-ancestor", source, main);
  if (runId === undefined) {
    const verdict = releaseVerdict(api, REPOSITORY, source);
    if ("refusal" in verdict) throw new Error(verdict.refusal);
    return source;
  }
  const newer = git("rev-list", "--first-parent", `${source}..${main}`).split("\n").filter(Boolean);
  const newest = newestGreen(api, REPOSITORY, source, runId, newer);
  const verdict = releaseVerdict(api, REPOSITORY, newest.source, newest.runId);
  if ("refusal" in verdict) throw new Error(verdict.refusal);
  return newest.source;
}

if (import.meta.main) {
  const root = NodePath.resolve(import.meta.dirname, "..");
  const { values } = NodeUtil.parseArgs({
    options: { "from-sha": { type: "string" }, "ci-run-id": { type: "string" } },
  });
  const { "from-sha": source, "ci-run-id": runId } = values;
  if (source === undefined && runId !== undefined) {
    throw new Error("--ci-run-id needs --from-sha");
  }
  console.log(
    connectorSource({
      git: (...args) =>
        NodeChildProcess.execFileSync("git", [...args], { cwd: root, encoding: "utf8" }).trim(),
      api: githubApi(root),
      started: source === undefined ? undefined : { source, runId },
    }),
  );
}
