#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalConsole:off -- Repository dependency graph and Git baseline CLI.
import madge from "madge";
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import { ratchetBase, ratchetGrownAt } from "./lib/github-ratchet.ts";

const ROOT = NodePath.resolve(NodePath.dirname(NodeURL.fileURLToPath(import.meta.url)), "..");
const CHECK = "scripts/check-runtime-cycles.ts";
import {
  runtimeCycleExcludes as EXCLUDES,
  runtimeCycleSourceRoots as SOURCE_ROOTS,
  sourceAliases,
} from "./gate-input-scopes.ts";

type Graph = Readonly<Record<string, readonly string[]>>;

/** Count strongly connected components, rather than Madge's overlapping circular paths. */
function cyclicComponents(graph: Graph): string[][] {
  const indices = new Map<string, number>();
  const low = new Map<string, number>();
  const active = new Set<string>();
  const stack: string[] = [];
  const cycles: string[][] = [];
  function visit(node: string): void {
    const index = indices.size;
    indices.set(node, index);
    low.set(node, index);
    stack.push(node);
    active.add(node);
    for (const next of graph[node] ?? []) {
      if (!indices.has(next)) {
        visit(next);
        low.set(node, Math.min(low.get(node)!, low.get(next)!));
      } else if (active.has(next)) {
        low.set(node, Math.min(low.get(node)!, indices.get(next)!));
      }
    }
    if (low.get(node) !== index) return;
    const component: string[] = [];
    let member: string;
    do {
      member = stack.pop()!;
      active.delete(member);
      component.push(member);
    } while (member !== node);
    if (component.length > 1 || graph[node]?.includes(node)) cycles.push(component.sort());
  }
  for (const node of Object.keys(graph).sort()) if (!indices.has(node)) visit(node);
  return cycles.sort((a, b) => a[0]!.localeCompare(b[0]!));
}

async function scanRuntimeCycles(root: string, roots = SOURCE_ROOTS) {
  const result = await madge(
    roots.map((source) => NodePath.join(root, source)),
    {
      baseDir: root,
      fileExtensions: ["ts", "tsx"],
      excludeRegExp: EXCLUDES,
      tsConfig: {
        compilerOptions: {
          baseUrl: root,
          module: "ESNext",
          moduleResolution: "Bundler",
          paths: sourceAliases(root),
        },
      },
      detectiveOptions: { ts: { skipTypeImports: true }, tsx: { skipTypeImports: true } },
    },
  );
  const skipped = result.warnings().skipped;
  // Bundler assets/query imports are outside this runtime TS graph. Missing local TS targets
  // and workspace aliases must fail, rather than silently making the graph look smaller.
  const unresolved = skipped.filter(
    (target) =>
      !target.includes("?") &&
      (target.startsWith("@t3tools/") ||
        target.startsWith("~/") ||
        ((target.startsWith(".") || target.startsWith("/")) &&
          (NodePath.extname(target) === "" || /\.[cm]?[jt]sx?$/.test(target)))),
  );
  if (unresolved.length)
    throw new Error(`Unresolved local runtime dependencies:\n${unresolved.join("\n")}`);
  return {
    components: cyclicComponents(result.obj()),
    nodes: Object.keys(result.obj()).length,
    skipped,
  };
}

/**
 * The refusal when the tree has more cyclic components than its comparison: each component the
 * comparison does not hold is named. A count that stays or falls passes, so nothing is stored.
 */
export function cycleGrowth(
  now: ReadonlyArray<ReadonlyArray<string>>,
  then: ReadonlyArray<ReadonlyArray<string>>,
): string | undefined {
  if (now.length <= then.length) return undefined;
  const known = new Set(then.map((component) => component.join("\n")));
  const added = now.filter((component) => !known.has(component.join("\n")));
  return [
    `Runtime cyclic components grew: ${then.length} → ${now.length}. New or changed:`,
    ...added.map((component) => component.join(" ↔ ")),
  ].join("\n");
}

/** A commit's source roots and package manifests, written into a temporary directory and scanned. */
async function scanCommit(root: string, commit: string) {
  const directory = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "runtime-cycles-"));
  // A gate that stops this scan (another stage went red) sends SIGTERM: the extracted tree goes too.
  const removeOnStop = () => {
    NodeFS.rmSync(directory, { recursive: true, force: true });
    process.exit(143);
  };
  process.once("SIGTERM", removeOnStop);
  try {
    const archive = NodeChildProcess.spawnSync(
      "git",
      [
        "archive",
        commit,
        "--",
        ":(glob)apps/*/src/**",
        ":(glob)packages/*/src/**",
        // A source file may import its package's scripts: without them the copy misses what the tree has.
        ":(glob)apps/*/scripts/**",
        ":(glob)packages/*/scripts/**",
        ":(glob)apps/*/package.json",
        ":(glob)packages/*/package.json",
      ],
      { cwd: root, maxBuffer: 1 << 30 },
    );
    if (archive.status !== 0) throw new Error(`git archive of ${commit} failed`);
    const extract = NodeChildProcess.spawnSync("tar", ["-x", "-C", directory], {
      input: archive.stdout,
    });
    if (extract.status !== 0) throw new Error(`Extracting ${commit} failed`);
    // The installed packages resolve imports outside the source roots, as they do for HEAD.
    for (const group of ["", "apps", "packages"])
      for (const entry of group === ""
        ? [""]
        : NodeFS.readdirSync(NodePath.join(directory, group))) {
        const modules = NodePath.join(group, entry, "node_modules");
        if (
          NodeFS.existsSync(NodePath.join(root, modules)) &&
          NodeFS.existsSync(NodePath.join(directory, group, entry))
        )
          NodeFS.symlinkSync(NodePath.join(root, modules), NodePath.join(directory, modules));
      }
    return await scanRuntimeCycles(
      directory,
      SOURCE_ROOTS.filter((source) => NodeFS.existsSync(NodePath.join(directory, source))),
    );
  } finally {
    process.off("SIGTERM", removeOnStop);
    NodeFS.rmSync(directory, { recursive: true, force: true });
  }
}

/**
 * A commit's cyclic components, scanned by a child process of this script, so the scans of the tree
 * and of its comparisons run at once rather than one after another.
 */
function scanCommitApart(commit: string): Promise<string[][]> {
  return new Promise((resolve, reject) => {
    NodeChildProcess.execFile(
      process.execPath,
      [...process.execArgv, NodeURL.fileURLToPath(import.meta.url), "--commit", commit],
      { cwd: ROOT, maxBuffer: 1 << 26 },
      (error, stdout, stderr) =>
        error
          ? reject(new Error(`Scanning ${commit} failed:\n${stderr}`))
          : resolve(JSON.parse(stdout) as string[][]),
    );
  });
}

if (
  process.argv[1] &&
  NodePath.resolve(process.argv[1]) === NodeURL.fileURLToPath(import.meta.url)
) {
  const args = process.argv.slice(2);
  if (args.length !== 0 && !(args.length === 2 && (args[0] === "--base" || args[0] === "--commit")))
    throw new Error("Usage: node scripts/check-runtime-cycles.ts [--base <ref>]");
  if (args[0] === "--commit") {
    console.log(JSON.stringify((await scanCommit(ROOT, args[1]!)).components));
  } else {
    // The comparison is the same scan of the merge base's tree: nothing is stored. A Ratchet-grows
    // commit's tree is the comparison instead, and the tree before it may not grow on the base, so
    // the trailer lets only its own commit's growth through.
    const base = ratchetBase(ROOT, args[1] ?? "origin/main");
    const grownAt = ratchetGrownAt(ROOT, base, "HEAD", CHECK);
    const [scan, baseComponents, grownComponents, beforeGrown] = await Promise.all([
      scanRuntimeCycles(ROOT),
      scanCommitApart(base),
      grownAt === undefined ? undefined : scanCommitApart(grownAt),
      grownAt === undefined ? undefined : scanCommitApart(`${grownAt}^`),
    ]);
    console.log(
      `Runtime cycles: ${scan.components.length} components, ${scan.nodes} nodes; ${scan.skipped.length} external/bundler targets skipped.`,
    );
    for (const component of scan.components) console.log(component.join(" ↔ "));
    const problems = [
      cycleGrowth(scan.components, grownComponents ?? baseComponents),
      beforeGrown === undefined ? undefined : cycleGrowth(beforeGrown, baseComponents),
    ].filter((problem) => problem !== undefined);
    if (problems.length) {
      console.error(problems.join("\n"));
      process.exitCode = 1;
    }
  }
}
