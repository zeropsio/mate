#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalConsole:off -- Repository ledger and Git baseline CLI.
/**
 * Holds `packages/client-runtime/src/zerops/refusalWords.unworded.json`, the codes and reasons the
 * pinned HQ refuses with that the web has no words for yet (ZV-REFUSALS-WORDED reads it; GA-LEDGER-SHRINKS holds this check). It is the
 * `refusal-words` migration's ledger (`oxlint-plugin-t3code/migrations.ts`): each row names it in
 * `expires`, and from its day on every row left is a problem. Against the base it only shrinks: a
 * pair HQ starts sending gets words in the same change, not a row; only a commit whose
 * `Ratchet-grows: <ledger path> - <reason>` trailer names the ledger may grow it (AGENTS.md).
 *
 *   node scripts/check-refusal-words.ts [--base <ref>]
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import { loadCompletedPhases, todayUtc } from "@t3tools/oxlint-plugin-t3code/exceptions";
import { ratchetBase, ratchetGrownAt } from "./lib/github-ratchet.ts";

const ROOT = NodePath.resolve(NodePath.dirname(NodeURL.fileURLToPath(import.meta.url)), "..");
const LEDGER = "packages/client-runtime/src/zerops/refusalWords.unworded.json";
const MIGRATION = "refusal-words";
// The ledgers' completed phases (a migration ended early is listed there as well as by its day).
const EXCEPTIONS = NodePath.join(ROOT, "oxlint-plugin-t3code", "exceptions");

/** One code and reason the web has no words for, and the migration that ends it. */
export interface UnwordedRow {
  readonly code: string;
  readonly reason: string;
  readonly expires: string;
}

const key = (row: Pick<UnwordedRow, "code" | "reason">) => JSON.stringify([row.code, row.reason]);

/** The ledger's own problems: its shape, each row's end and the migration's day. */
export function rowProblems(ledger: unknown, ended: ReadonlySet<string>): string[] {
  if (!Array.isArray(ledger)) return ["the ledger is no array of rows"];
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const row of ledger as Array<Partial<UnwordedRow>>) {
    if (typeof row?.code !== "string" || typeof row.reason !== "string") {
      problems.push(`a row without a code and a reason: ${JSON.stringify(row)}`);
      continue;
    }
    const at = `${row.code} <- ${JSON.stringify(row.reason)}`;
    if (seen.has(key(row as UnwordedRow))) problems.push(`${at} is listed twice`);
    seen.add(key(row as UnwordedRow));
    if (row.expires !== MIGRATION)
      problems.push(`${at} names no end: its expires is not "${MIGRATION}"`);
    else if (ended.has(MIGRATION))
      problems.push(`${at}: the ${MIGRATION} migration's day has passed; give it words`);
  }
  return problems;
}

/** Every row the base did not hold: a pair HQ started sending reaches a person with no words. */
export function growthProblems(
  ledger: ReadonlyArray<UnwordedRow>,
  base: ReadonlyArray<UnwordedRow>,
): string[] {
  const held = new Set(base.map(key));
  return ledger
    .filter((row) => !held.has(key(row)))
    .map(
      (row) =>
        `${row.code} <- ${JSON.stringify(row.reason)} is new: give it words in hq/refusals.ts instead`,
    );
}

/** The ledger at a revision; none at a base from before it. */
function ledgerAt(revision: string): ReadonlyArray<UnwordedRow> | null {
  const has = (path: string) =>
    NodeChildProcess.spawnSync("git", ["cat-file", "-e", `${revision}:${path}`], { cwd: ROOT })
      .status === 0;
  if (!has(LEDGER)) {
    if (has("scripts/check-refusal-words.ts"))
      throw new Error(`The base ${revision} has no ${LEDGER}`);
    return null;
  }
  return JSON.parse(
    NodeChildProcess.execFileSync("git", ["show", `${revision}:${LEDGER}`], {
      cwd: ROOT,
      encoding: "utf8",
    }),
  ) as ReadonlyArray<UnwordedRow>;
}

if (
  process.argv[1] &&
  NodePath.resolve(process.argv[1]) === NodeURL.fileURLToPath(import.meta.url)
) {
  const args = process.argv.slice(2);
  if (args.length !== 0 && !(args.length === 2 && args[0] === "--base"))
    throw new Error("Usage: node scripts/check-refusal-words.ts [--base <ref>]");
  const ledger: unknown = JSON.parse(NodeFS.readFileSync(NodePath.join(ROOT, LEDGER), "utf8"));
  const problems = rowProblems(ledger, loadCompletedPhases(EXCEPTIONS, todayUtc()));
  const revision = ratchetBase(ROOT, args[1] ?? "origin/main");
  // A Ratchet-grows commit's own ledger is the baseline; the tree before it may not grow on the base.
  const grownAt = ratchetGrownAt(ROOT, revision, "HEAD", LEDGER);
  const base = ledgerAt(grownAt ?? revision);
  if (grownAt !== undefined) {
    const before = ledgerAt(`${grownAt}^`);
    const atBase = ledgerAt(revision);
    if (before !== null && atBase !== null) problems.push(...growthProblems(before, atBase));
  }
  if (problems.length === 0 && base !== null)
    problems.push(...growthProblems(ledger as ReadonlyArray<UnwordedRow>, base));
  if (problems.length > 0) {
    console.error(`${LEDGER}:\n${problems.map((problem) => `  ${problem}`).join("\n")}`);
    process.exit(1);
  }
  console.log(
    `refusal words: ${(ledger as ReadonlyArray<UnwordedRow>).length} pairs still unworded`,
  );
}
