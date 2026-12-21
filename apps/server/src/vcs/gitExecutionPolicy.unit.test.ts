// @effect-diagnostics nodeBuiltinImport:off -- the source walk reads the server's own files.
import { expect, it } from "@effect/vitest";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

const { readdirSync, readFileSync } = NodeFS;
const { join, relative } = NodePath;

import {
  checkoutOverrides,
  locationArgs,
  parseConfigListing,
  withSubcommandPrograms,
} from "./gitExecutionPolicy.ts";

/** The server's source files, repository-relative to `src`. */
const sourceFiles = (dir: string, root = dir): Array<string> =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? sourceFiles(join(dir, entry.name), root)
      : entry.name.endsWith(".ts")
        ? [relative(root, join(dir, entry.name))]
        : [],
  );

// witness: apps/server/src/vcs/gitExecutionPolicy.ts | if (!restored && lower.endsWith(".textconv")) args.push("-c", `${key}=cat`); → if (!restored && lower.endsWith(".textconv")) args.push("-c", `${key}=`);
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

// witness: apps/server/src/server.ts |         Layer.provideMerge(GitExecutionPolicy.localLayer), →         Layer.provideMerge(Layer.empty),
it("GIT-SPAWN-ONE: No server code spawns Git around ChildProcessSpawner, and the server puts the policy on both sides of the Zerops Git spawner; breaks: a new Git route starts a checkout's programs as the Mate", () => {
  const src = join(import.meta.dirname, "..");
  const files = sourceFiles(src).filter(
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
