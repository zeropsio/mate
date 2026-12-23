#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalConsole:off -- Repository ledger and Git baseline CLI.
/**
 * Holds `scripts/openings-ledger.json` against the base: what an opening may ask only shrinks, and
 * grows only with a decision id (`d_…`) its base line did not carry. `opening-count.ts` counts the
 * openings themselves.
 *
 *   node scripts/check-openings-ledger.ts [--base <ref>]
 */
import * as NodeChildProcess from "node:child_process";
import * as NodePath from "node:path";
import { ratchetBases } from "./lib/github-ratchet.ts";
import {
  openingsGrowth,
  openingsLedger,
  type OpeningsLedger,
  readOpeningsLedger,
} from "./opening-count/ledger.ts";

const root = NodePath.resolve(import.meta.dirname, "..");
const git = (...args: string[]) =>
  NodeChildProcess.spawnSync("git", args, { cwd: root, encoding: "utf8" });

/** The base's ledger; none at the commit that installs it. */
function baseLedger(revision: string): OpeningsLedger {
  const { status, stdout } = git("show", `${revision}:${openingsLedger}`);
  if (status === 0) return JSON.parse(stdout) as OpeningsLedger;
  if (git("cat-file", "-e", `${revision}:scripts/check-openings-ledger.ts`).status === 0)
    throw new Error(`The base ${revision} has no ${openingsLedger}`);
  return {};
}

const args = process.argv.slice(2);
if (args.length !== 0 && !(args.length === 2 && args[0] === "--base"))
  throw new Error("Usage: node scripts/check-openings-ledger.ts [--base <ref>]");
const ledger = readOpeningsLedger();
const problems = new Set(
  ratchetBases(root, args[1] ?? "origin/main").flatMap((base) =>
    openingsGrowth(ledger, baseLedger(base)),
  ),
);
if (problems.size > 0) {
  console.error(`${openingsLedger}:\n${[...problems].map((one) => `  ${one}`).join("\n")}`);
  process.exit(1);
}
console.log(`openings ledger holds: ${Object.keys(ledger).length} openings`);
