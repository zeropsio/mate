// @effect-diagnostics nodeBuiltinImport:off -- disposable checkouts and marker programs are set up with plain Git and files.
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
import {
  checkoutOverrides,
  locationArgs,
  makeFixedGitSpawner,
  makeLocalGitSpawner,
  parseConfigListing,
  withSubcommandPrograms,
} from "./gitExecutionPolicy.ts";
import { makeGitSpawn } from "./gitSpawn.ts";

/**
 * A disposable checkout whose own config names a marker program in every place Git takes one
 * from: filters (also through an included file), text conversion, external diff, the file-system
 * monitor, hooks (both the default folder and a hooks path), the alternate refs command and the
 * upload pack of a local remote. Each program touches its name in `marks`. The Mate's own (global)
 * config names a filter too: that one is the Mate's and must keep running.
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
  const program = (name: string, passThrough: boolean) => {
    const file = join(programs, name);
    writeFileSync(
      file,
      `#!/bin/sh\ntouch '${join(marks, name)}'\n${passThrough ? 'if [ -n "$1" ] && [ -f "$1" ]; then cat "$1"; else cat; fi\n' : ""}`,
    );
    chmodSync(file, 0o755);
    return file;
  };
  execFileSync("git", ["init", "-q", "-b", "main", repo], { env: { ...process.env, ...env } });
  writeFileSync(
    join(repo, ".gitattributes"),
    "*.txt filter=x\n*.bin diff=y\n*.inc filter=z\n*.mate filter=mate\n",
  );
  writeFileSync(join(repo, "a.txt"), "one\n");
  writeFileSync(join(repo, "b.bin"), "one\n");
  writeFileSync(join(repo, "c.inc"), "one\n");
  writeFileSync(join(repo, "d.mate"), "one\n");
  git("add", ".");
  git("commit", "-q", "-m", "one");
  execFileSync("git", ["clone", "-q", "--bare", repo, origin]);
  git("remote", "add", "origin", origin);
  // The Mate's own filter, in its global config: it keeps running.
  writeFileSync(
    globalConfig,
    `[user]\n\tname = t\n\temail = t@example.com\n[filter "mate"]\n\tclean = ${program("mate-clean", true)}\n`,
  );
  // The checkout's: none of these runs.
  const included = join(repo, ".git", "included");
  writeFileSync(included, `[filter "z"]\n\tclean = ${program("included-clean", true)}\n`);
  git("config", "include.path", included);
  git("config", "filter.x.clean", program("filter-clean", true));
  git("config", "filter.x.smudge", program("filter-smudge", true));
  git("config", "filter.mate.clean", program("checkout-mate-clean", true));
  git("config", "diff.y.textconv", program("textconv", true));
  git("config", "diff.external", program("external-diff", false));
  git("config", "core.fsmonitor", program("fsmonitor", false));
  git("config", "core.alternateRefsCommand", program("alternate-refs", false));
  git("config", "remote.origin.uploadpack", program("upload-pack", false));
  git("config", "core.pager", program("pager", false));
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
  // Stat-dirty, so status and diff run the clean filters to compare contents.
  for (const name of ["a.txt", "c.inc", "d.mate"]) writeFileSync(join(repo, name), "two\n");
  writeFileSync(join(repo, "b.bin"), "two\n");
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

const policySpawner = (inner: ChildProcessSpawner.ChildProcessSpawner["Service"]) =>
  makeFixedGitSpawner(makeLocalGitSpawner(inner));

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

/** The status poll reads the changed file the Mate's own filter cleans (no index is written). */
const MATE_FILTER = "status:mate-clean";

// witness: apps/server/src/vcs/gitExecutionPolicy.ts |       (rewritten) => inner.spawn(rewritten),\n    ),\n  );\n};\n\n/** Above → (rewritten) => inner.spawn(command),\n    ),\n  );\n};\n\n/** Above
it.effect(
  "GIT-EXEC-LOCAL: A checkout's own config starts no program through either Git route of the server (driver spawn, process runner): filters (included ones too), text conversion, external diff, file-system monitor, hooks, alternate refs, upload pack; the Mate's own filter still runs; breaks: an agent's .git/config line runs a program as the Mate the next time a watcher's view polls the status",
  () =>
    Effect.gen(function* () {
      const plain = yield* ChildProcessSpawner.ChildProcessSpawner;
      // The attack is live: without the policy the same calls start the checkout's programs.
      const before = yield* runRoutes(plain);
      for (const ran of [before.byDriver, before.byRunner]) {
        for (const mark of [
          "filter-clean",
          "included-clean",
          "checkout-mate-clean",
          "textconv",
          "fsmonitor",
          "upload-pack",
          "hook-reference-transaction",
        ]) {
          expect(ran.map((entry) => entry.slice(entry.indexOf(":") + 1))).toContain(mark);
        }
      }
      const after = yield* runRoutes(policySpawner(plain));
      expect(after.byDriver.filter((mark) => !mark.endsWith(":mate-clean"))).toEqual([]);
      expect(after.byRunner.filter((mark) => !mark.endsWith(":mate-clean"))).toEqual([]);
      // Honest: the Mate's own filter, from its global config, still cleans what it adds.
      expect(after.byDriver).toContain(MATE_FILTER);
      expect(after.byRunner).toContain(MATE_FILTER);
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

it("GIT-EXEC-OVERRIDES: A program key the checkout sets is emptied, then given back the Mate's own values in Git's order (a credential helper list, Git LFS); a key only the Mate's config sets is left alone; breaks: hardening drops the Mate's own credential helper or LFS filter, or keeps the checkout's", () => {
  const entries = parseConfigListing(
    [
      "global\0credential.helper\nstore",
      "global\0filter.lfs.clean\ngit-lfs clean -- %f",
      "global\0core.editor\nvi",
      "local\0credential.helper\nevil",
      "local\0filter.lfs.clean\nevil-lfs",
      "worktree\0filter.x.process\nevil-x",
      "local\0Diff.Y.TextConv\nevil-y",
      "local\0remote.origin.url\n/tmp/o",
      "local\0diff.external\nevil-ext",
      "local\0remote.origin.uploadpack\nevil-up",
      "local\0alias.st\n!evil",
      "command\0credential.helper\nlater",
      "",
    ].join("\0"),
  );
  expect(checkoutOverrides(entries)).toEqual([
    "-c",
    "credential.helper=",
    "-c",
    "credential.helper=store",
    "-c",
    "filter.lfs.clean=",
    "-c",
    "filter.lfs.clean=git-lfs clean -- %f",
    "-c",
    "filter.x.process=",
    "-c",
    "Diff.Y.TextConv=",
    "-c",
    "Diff.Y.TextConv=cat",
    "-c",
    "alias.st=",
  ]);
  expect(withSubcommandPrograms(["-C", "/r", "show", "HEAD"])).toEqual([
    "-C",
    "/r",
    "show",
    "--no-ext-diff",
    "--no-textconv",
    "HEAD",
  ]);
  expect(withSubcommandPrograms(["status", "--porcelain=2"])).toEqual(["status", "--porcelain=2"]);
  expect(withSubcommandPrograms(["-c", "x=y", "fetch", "origin"])).toEqual([
    "-c",
    "x=y",
    "fetch",
    "--upload-pack=git-upload-pack",
    "origin",
  ]);
  expect(locationArgs(["-c", "a=b", "-C", "/r", "--git-dir=/g", "status", "-C", "x"])).toEqual([
    "-C",
    "/r",
    "--git-dir=/g",
  ]);
});

it("GIT-SPAWN-ONE: No server code spawns Git around ChildProcessSpawner, and the server puts the policy on both sides of the Zerops Git spawner; breaks: a new Git route starts a checkout's programs as the Mate", () => {
  const src = join(import.meta.dirname, "..");
  const files = execFileSync("git", ["ls-files", "--", "*.ts"], { cwd: src, encoding: "utf8" })
    .split("\n")
    .filter(
      (name) => name !== "" && !/\.(unit|integration|browser)\.test\.ts$|\.test\.ts$/.test(name),
    );
  const around = files.filter((name) => {
    const text = readFileSync(join(src, name), "utf8");
    return (
      /from "node:child_process"|from "child_process"|Bun\.spawn/.test(text) &&
      /["'`]git["'`]/.test(text)
    );
  });
  expect(around).toEqual([]);
  const server = readFileSync(join(src, "server.ts"), "utf8");
  const fixed = server.indexOf("Layer.provideMerge(GitExecutionPolicy.fixedLayer)");
  const zerops = server.indexOf("Layer.provideMerge(ZeropsGitSpawner.layer)");
  const local = server.indexOf("Layer.provideMerge(GitExecutionPolicy.localLayer)");
  expect(fixed).toBeGreaterThan(0);
  expect(zerops).toBeGreaterThan(fixed);
  expect(local).toBeGreaterThan(zerops);
});
