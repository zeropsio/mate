// @effect-diagnostics nodeBuiltinImport:off globalConsole:off -- CI and scenario setup share this checkout contract.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

/** The z3 tree, not the current mate-hq branch, owns the test HQ revision. */
export function readHqRef(root: string): string {
  let ref: string;
  try {
    ref = NodeFS.readFileSync(NodePath.join(root, ".mate-hq-ref"), "utf8").trim();
  } catch {
    throw new Error(".mate-hq-ref must contain one full mate-hq SHA; the file is missing");
  }
  if (!/^[0-9a-f]{40}$/u.test(ref))
    throw new Error(`.mate-hq-ref must contain one full mate-hq SHA; got ${JSON.stringify(ref)}`);
  return ref;
}

export type HqMain = { readonly checkout: string; readonly sha: string };
type GitResult = { readonly status: number | null };
type RunGit = (args: ReadonlyArray<string>, checkout: string) => GitResult | Promise<GitResult>;

/** A promotable web tree must be compatible with an HQ already on production's source branch. */
export async function requireHqMain(
  ref: string,
  { checkout, sha }: HqMain,
  git: RunGit,
): Promise<void> {
  const ancestry = await git(["merge-base", "--is-ancestor", ref, sha], checkout);
  if (ancestry.status !== 0)
    throw new Error(`mate-hq pin ${ref} is not contained in mate-hq main ${sha}`);
}

if (import.meta.main) {
  try {
    const ref = readHqRef(process.cwd());
    if (process.argv[2] === "--check-main") {
      const checkout = process.argv[3] ?? "mate-hq";
      const git = (args: ReadonlyArray<string>, cwd: string) =>
        NodeChildProcess.spawnSync("git", args, { cwd, encoding: "utf8" });
      const main = git(["rev-parse", "HEAD"], checkout);
      const sha = main.status === 0 ? main.stdout.trim() : "unavailable";
      await requireHqMain(ref, { checkout, sha }, git);
    } else console.log(ref);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
