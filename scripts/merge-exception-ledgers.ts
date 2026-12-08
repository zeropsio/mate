#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalJsonInEffect:off -- Git runs this driver without workspace dependencies.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

const driverKey = "merge.mate-exceptions.driver";
const driverPath = [
  "rev-parse",
  "--path-format=absolute",
  "--git-path",
  "info/mate-exception-ledgers.mts",
];
const driverCommand = `node "$(git ${driverPath.join(" ")})" %O %A %B`;
const attributesBlock =
  /^# Mate exception ledger merge\r?\n[\s\S]*?^# End Mate exception ledger merge(?:\r?\n|$)/mu;

function installGitInfoFile(path: string, contents: string): void {
  NodeFS.mkdirSync(NodePath.dirname(path), { recursive: true });
  const temporary = NodeFS.mkdtempSync(`${path}-`);
  try {
    const staged = NodePath.join(temporary, "file");
    NodeFS.writeFileSync(staged, contents);
    NodeFS.renameSync(staged, path);
  } finally {
    NodeFS.rmSync(temporary, { recursive: true, force: true });
  }
}

export function configureExceptionLedgerMerge(root: string): void {
  // The board merges before review. Its worker cannot write the shared Git info directory.
  const attributes = NodeFS.readFileSync(NodePath.join(root, ".gitattributes"), "utf8");
  const rules = attributes.match(attributesBlock)?.[0];
  if (!rules) throw new Error("Missing exception ledger merge attributes in .gitattributes.");

  const installedPath = NodeChildProcess.execFileSync("git", driverPath, {
    cwd: root,
    encoding: "utf8",
  }).trimEnd();
  const source = NodeFS.readFileSync(import.meta.filename, "utf8");
  if (!NodeFS.existsSync(installedPath) || NodeFS.readFileSync(installedPath, "utf8") !== source) {
    installGitInfoFile(installedPath, source);
  }

  const current = NodeChildProcess.spawnSync("git", ["config", "--local", "--get-all", driverKey], {
    cwd: root,
    encoding: "utf8",
  });
  if (current.status !== 0 || current.stdout.trimEnd() !== driverCommand) {
    NodeChildProcess.execFileSync(
      "git",
      ["config", "--local", "--replace-all", driverKey, driverCommand],
      { cwd: root },
    );
  }

  // A rebase reads attributes from its target before it can apply this branch's attributes.
  const infoAttributes = NodePath.join(NodePath.dirname(installedPath), "attributes");
  const existing = NodeFS.existsSync(infoAttributes)
    ? NodeFS.readFileSync(infoAttributes, "utf8")
    : "";
  const previousRules = existing.match(attributesBlock)?.[0];
  if (previousRules === rules) return;
  const separator = existing.length > 0 && !existing.endsWith("\n") ? "\n" : "";
  const updated = previousRules
    ? existing.replace(attributesBlock, () => rules)
    : `${existing}${separator}${rules}`;
  installGitInfoFile(infoAttributes, updated);
}

// Keep the finding first on each line and include the reviewed metadata in the row's identity.
const entryFields = ["path", "kind", "fingerprint", "owner", "reason", "expires", "class"];

function rowCounts(source: string): Map<string, number> {
  const rows: unknown = JSON.parse(source.replace(/^\uFEFF/u, ""));
  if (!Array.isArray(rows)) throw new Error("Expected a JSON array in the exception ledger.");

  const counts = new Map<string, number>();
  for (const row of rows as unknown[]) {
    if (typeof row !== "object" || row === null || Array.isArray(row)) {
      throw new Error("Expected a JSON object for the exception ledger entry.");
    }
    const entry = row as Record<string, unknown>;
    const fields = new Set([...entryFields, ...Object.keys(entry).sort()]);
    const line = JSON.stringify(Object.fromEntries(Array.from(fields, (key) => [key, entry[key]])));
    counts.set(line, (counts.get(line) ?? 0) + 1);
  }
  return counts;
}

function nameCounts(source: string): Map<string, number> | undefined {
  const value: unknown = JSON.parse(source.replace(/^\uFEFF/u, ""));
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  const counts = new Map<string, number>();
  for (const [name, count] of Object.entries(value)) {
    if (!Number.isSafeInteger(count)) throw new Error(`Expected a whole count for ${name}.`);
    counts.set(name, count as number);
  }
  return counts;
}

/** A ledger of counts per name (`raw-reads.json`) is exact on each side: both sides' changes add up. */
function mergeNameCounts(
  base: ReadonlyMap<string, number>,
  ours: ReadonlyMap<string, number>,
  theirs: ReadonlyMap<string, number>,
): string {
  const names = [...new Set([...base.keys(), ...ours.keys(), ...theirs.keys()])].sort((a, b) =>
    a < b ? -1 : a > b ? 1 : 0,
  );
  const merged: Record<string, number> = {};
  for (const name of names) {
    const was = base.get(name) ?? 0;
    const count = (ours.get(name) ?? 0) + (theirs.get(name) ?? 0) - was;
    if (count > 0) merged[name] = count;
  }
  return `${JSON.stringify(merged, null, 2)}\n`;
}

/** Some reviewed rows are identical. Each copy covers a separate occurrence in lint. */
export function mergeExceptionLedgers(
  ancestor: string,
  current: string,
  incoming: string,
): { readonly merged: string } | { readonly conflicts: readonly string[] } {
  const currentNames = nameCounts(current);
  if (currentNames !== undefined) {
    const incomingNames = nameCounts(incoming);
    const baseNames = ancestor === "" ? new Map<string, number>() : nameCounts(ancestor);
    if (incomingNames === undefined || baseNames === undefined)
      throw new Error("Expected a JSON object of counts on every side of the ledger.");
    return { merged: mergeNameCounts(baseNames, currentNames, incomingNames) };
  }
  const base = ancestor === "" ? new Map<string, number>() : rowCounts(ancestor);
  const ours = rowCounts(current);
  const theirs = rowCounts(incoming);
  const rows = new Set([...base.keys(), ...ours.keys(), ...theirs.keys()]);
  const merged: string[] = [];
  const conflicts: string[] = [];
  for (const row of [...rows].sort()) {
    const baseCount = base.get(row) ?? 0;
    const currentCount = ours.get(row) ?? 0;
    const incomingCount = theirs.get(row) ?? 0;
    const currentChanged = currentCount !== baseCount;
    if (currentChanged && incomingCount !== baseCount) {
      conflicts.push(row);
      continue;
    }
    const count = currentChanged ? currentCount : incomingCount;
    for (let copy = 0; copy < count; copy++) merged.push(row);
  }
  if (conflicts.length > 0) return { conflicts };
  return { merged: merged.length === 0 ? "[]\n" : `[\n  ${merged.join(",\n  ")}\n]\n` };
}

if (import.meta.main) {
  try {
    const [ancestor, current, incoming] = process.argv.slice(2);
    if (ancestor === "--configure") {
      configureExceptionLedgerMerge(process.cwd());
    } else {
      if (!ancestor || !current || !incoming) throw new Error("Expected Git's %O %A %B files.");
      const merged = mergeExceptionLedgers(
        NodeFS.readFileSync(ancestor, "utf8"),
        NodeFS.readFileSync(current, "utf8"),
        NodeFS.readFileSync(incoming, "utf8"),
      );
      if ("conflicts" in merged) {
        process.stderr.write(`Overlapping exception entries:\n${merged.conflicts.join("\n")}\n`);
        process.exitCode = 1;
      } else {
        NodeFS.writeFileSync(current, merged.merged);
      }
    }
  } catch (error) {
    process.stderr.write(
      `Exception ledger merge: ${error instanceof Error ? error.message : error}\n`,
    );
    process.exitCode = 2;
  }
}
