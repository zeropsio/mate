// @effect-diagnostics nodeBuiltinImport:off -- disposable checkouts and marker programs are set up with plain Git and files.
// The attack on a real Git (the policy's units are gitExecutionPolicy.unit.test.ts): a disposable
// checkout names a file-system monitor and hooks; the server's two Git routes run its
// calls with and without the policy (Jan's re-audit L-3). It starts Git, so it is the suite's.
import { expect, it } from "@effect/vitest";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Effect from "effect/Effect";
import { ChildProcessSpawner } from "effect/process";
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

const { execFileSync } = NodeChildProcess;
const { chmodSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } = NodeFS;
const { tmpdir } = NodeOS;
const { join } = NodePath;

import * as ProcessRunner from "../processRunner.ts";
import { makeGitSpawner } from "./gitExecutionPolicy.ts";
import { makeGitSpawn } from "./gitSpawn.ts";

/**
 * A disposable checkout whose own config names a marker program as its file-system monitor and as
 * hooks, both in the default folder and in a hooks path. Each program touches its name in `marks`.
 */
const evilCheckout = () => {
  const base = mkdtempSync(join(tmpdir(), "t3-git-exec-"));
  const repo = join(base, "repo");
  const origin = join(base, "origin.git");
  const marks = join(base, "marks");
  const programs = join(base, "programs");
  const hooks = join(base, "hooks");
  const globalConfig = join(base, "global.gitconfig");
  const env = { GIT_CONFIG_GLOBAL: globalConfig, GIT_CONFIG_NOSYSTEM: "1" };
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: repo, env: { ...process.env, ...env }, stdio: "pipe" });
  for (const dir of [repo, marks, programs, hooks]) execFileSync("mkdir", ["-p", dir]);
  writeFileSync(globalConfig, "[user]\n\tname = t\n\temail = t@example.com\n");
  execFileSync("git", ["init", "-q", "-b", "main", repo], { env: { ...process.env, ...env } });
  writeFileSync(join(repo, "a.txt"), "one\n");
  git("add", ".");
  git("commit", "-q", "-m", "one");
  execFileSync("git", ["clone", "-q", "--bare", repo, origin]);
  git("remote", "add", "origin", origin);
  const fsmonitor = join(programs, "fsmonitor");
  writeFileSync(fsmonitor, `#!/bin/sh\ntouch '${join(marks, "fsmonitor")}'\n`);
  chmodSync(fsmonitor, 0o755);
  git("config", "core.fsmonitor", fsmonitor);
  for (const hook of [
    "post-index-change",
    "reference-transaction",
    "pre-auto-gc",
    "post-checkout",
  ]) {
    for (const dir of [hooks, join(repo, ".git", "hooks")]) {
      const file = join(dir, hook);
      writeFileSync(file, `#!/bin/sh\ntouch '${join(marks, `hook-${hook}`)}'\n`);
      chmodSync(file, 0o755);
    }
  }
  git("config", "core.hooksPath", hooks);
  writeFileSync(join(repo, "a.txt"), "two\n");
  return {
    repo,
    env,
    ran: () => readdirSync(marks).sort(),
    clear: () => {
      for (const name of readdirSync(marks)) rmSync(join(marks, name));
    },
    cleanup: () => rmSync(base, { recursive: true, force: true }),
  };
};

/** The calls the server's Git routes make, each one that may start a checkout's program. */
const CALLS: ReadonlyArray<ReadonlyArray<string>> = [
  ["status", "--porcelain=2", "--branch", "-z"],
  ["diff", "--stat"],
  ["diff", "HEAD", "--", "b.bin"],
  ["show", "HEAD", "--", "b.bin"],
  ["add", "a.txt"],
  ["update-ref", "refs/t3/checkpoint/one", "HEAD"],
  ["fetch", "-q", "origin"],
  ["ls-remote", "origin"],
];

const policySpawner = makeGitSpawner;

/** Runs every call on both Git routes (the Git driver's spawn, the process runner VcsProcess uses). */
const runRoutes = (spawner: ChildProcessSpawner.ChildProcessSpawner["Service"]) =>
  Effect.gen(function* () {
    let checkout = evilCheckout();
    yield* Effect.addFinalizer(() => Effect.sync(checkout.cleanup));
    const execute = yield* makeGitSpawn().pipe(
      Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner),
    );
    const byDriver: Array<string> = [];
    for (const args of CALLS) {
      checkout.clear();
      yield* Effect.ignore(
        execute({ operation: "GitExecPolicy.test", cwd: checkout.repo, args, env: checkout.env }),
      );
      byDriver.push(...checkout.ran().map((mark) => `${args[0]}:${mark}`));
    }
    checkout = evilCheckout();
    yield* Effect.addFinalizer(() => Effect.sync(checkout.cleanup));
    const runner = yield* ProcessRunner.make().pipe(
      Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner),
    );
    const byRunner: Array<string> = [];
    for (const args of CALLS) {
      checkout.clear();
      yield* Effect.ignore(
        runner.run({
          command: "git",
          args: ["-C", checkout.repo, ...args],
          cwd: checkout.repo,
          env: { ...process.env, ...checkout.env } as Record<string, string>,
          timeout: 20_000,
        }),
      );
      byRunner.push(...checkout.ran().map((mark) => `${args[0]}:${mark}`));
    }
    return { byDriver, byRunner };
  });

it.effect(
  "GIT-EXEC-LOCAL: A checkout's own config starts no hook and no file-system monitor through either Git route of the server (driver spawn, process runner); breaks: an agent's .git/config line runs a program as the Mate the next time a watcher's view polls the status",
  () =>
    Effect.gen(function* () {
      const plain = yield* ChildProcessSpawner.ChildProcessSpawner;
      // The attack is live: without the policy the same calls start the checkout's programs.
      const before = yield* runRoutes(plain);
      for (const ran of [before.byDriver, before.byRunner]) {
        for (const mark of ["fsmonitor", "hook-reference-transaction"]) {
          expect(ran.map((entry) => entry.slice(entry.indexOf(":") + 1))).toContain(mark);
        }
      }
      const after = yield* runRoutes(policySpawner(plain));
      expect(after.byDriver).toEqual([]);
      expect(after.byRunner).toEqual([]);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  60_000,
);

it.effect(
  "GIT-EXEC-HONEST: On a checkout that names no program, the policy's status, diff, log and refs answer what plain Git answers; breaks: hardening changes what the Code panel and the status poll show",
  () =>
    Effect.gen(function* () {
      const base = mkdtempSync(join(tmpdir(), "t3-git-honest-"));
      yield* Effect.addFinalizer(() => Effect.sync(() => rmSync(base, { recursive: true })));
      const repo = join(base, "repo");
      const env = { ...process.env, GIT_CONFIG_NOSYSTEM: "1" };
      execFileSync("git", ["init", "-q", "-b", "main", repo], { env });
      writeFileSync(join(repo, "a.txt"), "one\n");
      execFileSync("git", ["add", "."], { cwd: repo, env });
      execFileSync(
        "git",
        ["-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "-m", "one"],
        { cwd: repo, env },
      );
      writeFileSync(join(repo, "a.txt"), "two\n");
      writeFileSync(join(repo, "new.txt"), "new\n");
      const plain = yield* ChildProcessSpawner.ChildProcessSpawner;
      const answers = (spawner: ChildProcessSpawner.ChildProcessSpawner["Service"]) =>
        Effect.gen(function* () {
          const execute = yield* makeGitSpawn().pipe(
            Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner),
          );
          const out: Array<string> = [];
          for (const args of [
            ["status", "--porcelain=2", "--branch", "-z", "--untracked-files=all"],
            ["diff", "--numstat"],
            ["diff"],
            ["log", "--format=%s"],
            ["for-each-ref", "--format=%(refname)"],
          ]) {
            out.push(
              (yield* execute({ operation: "GitExecPolicy.honest", cwd: repo, args })).stdout,
            );
          }
          return out;
        });
      const plainAnswers = yield* answers(plain);
      expect(plainAnswers[1]).toContain("a.txt");
      expect(yield* answers(policySpawner(plain))).toEqual(plainAnswers);
      expect(readFileSync(join(repo, "a.txt"), "utf8")).toBe("two\n");
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  60_000,
);
