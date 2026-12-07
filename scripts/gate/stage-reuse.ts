// @effect-diagnostics nodeBuiltinImport:off -- host gate receipts fingerprint files on disk.
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

export const documentation = (path: string) =>
  /^(?:docs|\.plans)\//u.test(path) || /\.md$/iu.test(path);
export const worktreeTestStages = new Set(["t1", "t1 units", "unit witness replay"]);

/** Git supplies the mode and blob of each clean indexed file. */
export function checkoutIndex(index: string, worktreeChanges: string) {
  const dirty = new Set(worktreeChanges.split("\0"));
  const tracked = new Set<string>();
  const cleanBlobs = new Map<string, string>();
  for (const entry of index.split("\0").filter(Boolean)) {
    const tab = entry.indexOf("\t");
    const path = entry.slice(tab + 1);
    const [status, mode, blob, stage] = entry.slice(0, tab).split(" ");
    tracked.add(path);
    // Skip-worktree, assume-unchanged and unmerged entries need their on-disk identity.
    if (status === "H" && stage === "0" && !dirty.has(path)) {
      cleanBlobs.set(path, `${mode} ${blob}`);
    }
  }
  return { tracked, cleanBlobs };
}

/** Fingerprint the current files and the immutable comparison-tree entries a stage reads. */
export function stageInputHash(
  root: string,
  paths: ReadonlyArray<string>,
  baseline: string,
  cleanBlobs?: ReadonlyMap<string, string>,
): string {
  const hash = NodeCrypto.createHash("sha256");
  hash.update(baseline);
  for (const path of [...new Set(paths)].sort()) {
    const blob = cleanBlobs?.get(path);
    if (blob !== undefined) {
      hash.update(JSON.stringify([path, blob]));
      continue;
    }
    const absolute = NodePath.join(root, path);
    const stat = NodeFS.lstatSync(absolute, { throwIfNoEntry: false });
    const bytes = !stat
      ? Buffer.alloc(0)
      : stat.isSymbolicLink()
        ? Buffer.from(NodeFS.readlinkSync(absolute))
        : NodeFS.readFileSync(absolute);
    hash.update(
      JSON.stringify([
        path,
        stat ? (stat.isSymbolicLink() ? "symlink" : "file") : "deleted",
        Boolean(stat && stat.mode & 0o111),
        bytes.length,
      ]),
    );
    hash.update(bytes);
  }
  return hash.digest("hex");
}

export function testStageInputs(
  root: string,
  inventory: ReadonlyArray<string>,
  cleanBlobs: ReadonlyMap<string, string>,
  toolchain: string,
): string {
  return stageInputHash(
    root,
    inventory.filter(
      (path) => !documentation(path) || NodePath.posix.basename(path) === "SENTENCES.md",
    ),
    toolchain,
    cleanBlobs,
  );
}

/** The installed lock, tool manifests and lint configuration identify this checkout's tools. */
export function toolchainIdentity(root: string): string | undefined {
  const required = [
    "pnpm-lock.yaml",
    "node_modules/.modules.yaml",
    "node_modules/.bin/vp",
    "vite.config.ts",
    ...["vite-plus", "madge", "effect", "@effect/platform-node"].map(
      (name) => `scripts/node_modules/${name}/package.json`,
    ),
  ];
  const optional = [".oxlintrc.json", ".oxlintrc.jsonc", ".oxlintignore"];
  try {
    const hash = NodeCrypto.createHash("sha256").update(process.version);
    for (const path of [...required, ...optional]) {
      const absolute = NodePath.join(root, path);
      if (optional.includes(path) && !NodeFS.existsSync(absolute)) continue;
      const bytes = NodeFS.readFileSync(absolute);
      // pnpm embeds the checkout path in the shim. Keep the rest of the executable byte for byte.
      const content =
        path === "node_modules/.bin/vp"
          ? Buffer.from(
              bytes.toString("latin1").replaceAll(Buffer.from(root).toString("latin1"), "<repo>"),
              "latin1",
            )
          : bytes;
      hash.update(JSON.stringify([path, content.length])).update(content);
    }
    return hash.digest("hex");
  } catch {
    return undefined;
  }
}

export function stageKey(command: string, inputs: string): string {
  return NodeCrypto.createHash("sha256")
    .update(JSON.stringify([command, inputs]))
    .digest("hex");
}

type PreviousReceipt = {
  readonly completed?: boolean;
  readonly selectionHash: string;
  readonly stageHashes?: Readonly<Record<string, string>>;
  readonly selectedStages: ReadonlyArray<{ readonly name: string }>;
  readonly results: ReadonlyArray<{
    readonly name: string;
    readonly status: number;
    readonly durationMs: number;
  }>;
};

/** The guard's identified inputs replace the wider gate-selection hash for its receipt. */
export function canReuseStage(
  name: string,
  fingerprint: string | undefined,
  selection: string,
  previous: PreviousReceipt | undefined,
  guardIdentified: boolean,
): boolean {
  if (!previous || fingerprint === undefined) return false;
  if (worktreeTestStages.has(name) && previous.completed !== true) return false;
  return (
    (name === "guard ledgers" ? guardIdentified : previous.selectionHash === selection) &&
    previous.stageHashes?.[name] === fingerprint &&
    previous.selectedStages.some((stage) => stage.name === name) &&
    previous.results.some(
      (result) =>
        result.name === name &&
        result.status === 0 &&
        Number.isFinite(result.durationMs) &&
        result.durationMs >= 0,
    )
  );
}
