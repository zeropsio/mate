// @effect-diagnostics nodeBuiltinImport:off -- the source walk reads the server's own files.
import { expect, it } from "@effect/vitest";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

const { readdirSync, readFileSync } = NodeFS;
const { join, relative } = NodePath;

/** The server's source files, repository-relative to `src`. */
const sourceFiles = (dir: string, root = dir): Array<string> =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? sourceFiles(join(dir, entry.name), root)
      : entry.name.endsWith(".ts")
        ? [relative(root, join(dir, entry.name))]
        : [],
  );

// witness: apps/server/src/server.ts |         Layer.provideMerge(GitExecutionPolicy.layer), →         Layer.provideMerge(Layer.empty),
it("GIT-SPAWN-ONE: No server code spawns Git around ChildProcessSpawner, and the server puts the policy above the Zerops Git spawner, so a service's Git gets it too; breaks: a new Git route starts a checkout's hook or file-system monitor as the Mate", () => {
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
  const policy = server.indexOf("Layer.provideMerge(GitExecutionPolicy.layer)");
  const zerops = server.indexOf("Layer.provideMerge(ZeropsGitSpawner.layer)");
  expect(policy).toBeGreaterThan(0);
  expect(zerops).toBeGreaterThan(policy);
});
