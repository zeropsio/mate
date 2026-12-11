#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalConsole:off - a release check over git.
/**
 * The one order rule of Mate releases: a release's source contains the newest release before it.
 * Every path that cuts or publishes one applies it: release-mate.ts before it pushes a tag, and
 * release.yml's build job before the tag's bundle can be published. On 12-11 two clones cut
 * v0.16.564 and, 7 s later, v0.16.565 from an older main that did not contain 564's commits;
 * release.yml published 565 as Latest and every Mate updated backwards.
 *
 *   node scripts/release-tag-order.ts --tag v0.16.566       exit 1 with the reason when the tag's
 *     source lacks the source of the highest release tag below it (needs every v* tag and the
 *     installed workspace: the source is read by the shared releaseSource reader)
 *   node scripts/release-tag-order.ts --highest "<tags>"    print the highest vX.Y.Z of the
 *     newline-separated tags: release.yml makes the highest published release Latest with it
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeUtil from "node:util";

const VERSION = /^v(\d+)\.(\d+)\.(\d+)$/;

const versionOf = (tag: string): ReadonlyArray<number> | undefined => {
  const match = VERSION.exec(tag);
  return match ? match.slice(1).map(Number) : undefined;
};

const byVersion = (a: string, b: string): number => {
  const x = versionOf(a)!;
  const y = versionOf(b)!;
  return x[0]! - y[0]! || x[1]! - y[1]! || x[2]! - y[2]!;
};

/** The highest `vX.Y.Z` tag below `tag`, or the highest of all when `tag` is undefined. */
export const previousTag = (tags: ReadonlyArray<string>, tag?: string): string | undefined =>
  tags
    .filter((name) => versionOf(name) !== undefined)
    .filter((name) => tag === undefined || byVersion(name, tag) < 0)
    .toSorted(byVersion)
    .at(-1);

/**
 * Why `source` may not be released, or undefined when it may: it must contain the source of the
 * newest release before it. `contains(ancestor, descendant)` is `git merge-base --is-ancestor`.
 */
export const orderRefusal = (
  newest: { readonly tag: string; readonly source: string } | undefined,
  source: string,
  contains: (ancestor: string, descendant: string) => boolean,
): string | undefined =>
  newest === undefined || contains(newest.source, source)
    ? undefined
    : `the newest release ${newest.tag} (source ${newest.source.slice(0, 10)}) is not in source ${source.slice(0, 10)}: a release from it would take every Mate back; cut from a main that contains ${newest.tag}`;

const git = (...args: ReadonlyArray<string>): string =>
  NodeChildProcess.execFileSync("git", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();

export const isAncestor = (ancestor: string, descendant: string): boolean => {
  try {
    git("merge-base", "--is-ancestor", ancestor, descendant);
    return true;
  } catch {
    return false;
  }
};

async function main(): Promise<void> {
  const { values } = NodeUtil.parseArgs({
    options: { tag: { type: "string" }, highest: { type: "string" } },
  });
  if (values.highest !== undefined) {
    console.log(previousTag(values.highest.split("\n").map((line) => line.trim())) ?? "");
    return;
  }
  const tag = values.tag ?? "";
  if (versionOf(tag) === undefined) throw new Error(`--tag names no vX.Y.Z tag: "${tag}"`);
  // The one reader of a release's source, the one release-mate.ts uses (it needs the workspace).
  const { readReleaseSource } = await import("@t3tools/shared/releaseSource");
  const Effect = await import("effect/Effect");
  const sourceOf = (ref: string): string => {
    const source = Effect.runSync(
      readReleaseSource(ref, (args) =>
        Effect.sync(() => {
          try {
            return { output: git(...args), code: 0 };
          } catch {
            return { output: "", code: 1 };
          }
        }),
      ),
    );
    if (source === undefined) throw new Error(`release ${ref} is not a version-only commit`);
    return source;
  };
  const tags = git("tag", "--list", "v*").split("\n");
  const previous = previousTag(tags, tag);
  const refusal = orderRefusal(
    previous === undefined ? undefined : { tag: previous, source: sourceOf(previous) },
    sourceOf(tag),
    isAncestor,
  );
  if (refusal !== undefined) {
    console.error(`refused ${tag}: ${refusal}`);
    process.exit(1);
  }
  console.log(`${tag} contains ${previous ?? "no earlier release"}`);
}

if (import.meta.main) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
