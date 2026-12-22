#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalConsole:off -- Repository ledger and Git baseline CLI.
/**
 * Holds `scripts/data-paths-ledger.json`, the crossings each gesture may send (engineering rules
 * §2, "a fact another part needs"). A line is a gesture's crossing: its count (per `per`, when
 * set), the sentence of its need (`<unit directory>:<id>`), the owner of the fact it reads and its
 * bound. Each gesture's T1 case (`case`) compares what the gesture sends with its lines. Against
 * the base the ledger only shrinks: a new crossing, a raised count or a new `per` passes only
 * with a decision id (`d_…`) its base line did not carry.
 *
 *   node scripts/check-data-paths.ts [--base <ref>]
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import { readLists } from "./check-sentences.ts";
import { ratchetBases } from "./lib/github-ratchet.ts";
import type { SentenceList } from "./sentence-list.ts";

const ROOT = NodePath.resolve(NodePath.dirname(NodeURL.fileURLToPath(import.meta.url)), "..");
const LEDGER = "scripts/data-paths-ledger.json";
const DECISION = /^d_[0-9a-f]{8,}$/u;

interface Crossing {
  readonly count: number;
  readonly per?: string;
  readonly need: string;
  readonly owner: string;
  readonly bound: string;
  readonly decision?: string;
}
interface Gesture {
  readonly trigger: string;
  readonly case: string;
  readonly crossings: Readonly<Record<string, Crossing>>;
}
type Ledger = Readonly<Record<string, Gesture>>;

const text = (value: unknown): value is string => typeof value === "string" && value.length > 0;

/** The ledger's own problems: its shape, each case file and each need's sentence. */
function ledgerProblems(
  ledger: unknown,
  exists: (path: string) => string | null,
  lists: ReadonlyMap<string, SentenceList>,
): string[] {
  if (typeof ledger !== "object" || ledger === null) return ["the ledger is no object"];
  const problems: string[] = [];
  for (const [name, gesture] of Object.entries(ledger as Record<string, Partial<Gesture>>)) {
    if (!text(gesture.trigger)) problems.push(`${name}: no trigger`);
    if (!text(gesture.case) || exists(gesture.case) === null)
      problems.push(`${name}: its case ${String(gesture.case)} does not exist`);
    const crossings = Object.entries(gesture.crossings ?? {});
    if (crossings.length === 0) problems.push(`${name}: no crossings`);
    for (const [crossing, line] of crossings) {
      const at = `${name} ${crossing}`;
      if (!Number.isSafeInteger(line.count) || line.count < 1)
        problems.push(`${at}: a count is a positive integer`);
      if (line.per !== undefined && !text(line.per)) problems.push(`${at}: per names a unit`);
      if (!text(line.owner)) problems.push(`${at}: no owner`);
      if (!text(line.bound)) problems.push(`${at}: no bound`);
      if (line.decision !== undefined && !DECISION.test(line.decision))
        problems.push(`${at}: ${line.decision} is no decision id`);
      const [unit, id] = text(line.need) ? line.need.split(":") : [];
      const list = unit === undefined ? undefined : lists.get(unit);
      if (id === undefined || !list?.sentences.some((entry) => entry.id === id))
        problems.push(`${at}: its need ${String(line.need)} names no sentence`);
    }
  }
  return problems;
}

/** Every line that grew against the base without a decision of its own. */
function growthProblems(ledger: Ledger, base: Ledger): string[] {
  const problems: string[] = [];
  for (const [name, gesture] of Object.entries(ledger))
    for (const [crossing, line] of Object.entries(gesture.crossings)) {
      const before = base[name]?.crossings[crossing];
      const grew =
        before === undefined ||
        line.count > before.count ||
        (line.per !== undefined && line.per !== before.per);
      if (grew && (line.decision === undefined || line.decision === before?.decision))
        problems.push(
          `${name} ${crossing}: ${before === undefined ? "a new crossing" : `${before.count}${before.per ? ` per ${before.per}` : ""} → ${line.count}${line.per ? ` per ${line.per}` : ""}`} needs a decision id of its own; the ledger only shrinks`,
        );
    }
  return problems;
}

/** The base's ledger; none at the commit that installs it. */
function baseLedger(revision: string): Ledger | null {
  const has = (path: string) =>
    NodeChildProcess.spawnSync("git", ["cat-file", "-e", `${revision}:${path}`], { cwd: ROOT })
      .status === 0;
  if (!has(LEDGER)) {
    if (has("scripts/check-data-paths.ts"))
      throw new Error(`The base ${revision} has no ${LEDGER}`);
    return null;
  }
  return JSON.parse(
    NodeChildProcess.execFileSync("git", ["show", `${revision}:${LEDGER}`], {
      cwd: ROOT,
      encoding: "utf8",
    }),
  ) as Ledger;
}

if (
  process.argv[1] &&
  NodePath.resolve(process.argv[1]) === NodeURL.fileURLToPath(import.meta.url)
) {
  const args = process.argv.slice(2);
  if (args.length !== 0 && !(args.length === 2 && args[0] === "--base"))
    throw new Error("Usage: node scripts/check-data-paths.ts [--base <ref>]");
  const ledger: unknown = JSON.parse(NodeFS.readFileSync(NodePath.join(ROOT, LEDGER), "utf8"));
  const read = (path: string) => {
    const file = NodePath.join(ROOT, path);
    return NodeFS.existsSync(file) ? NodeFS.readFileSync(file, "utf8") : null;
  };
  const problems = ledgerProblems(ledger, read, readLists(ROOT));
  const bases = ratchetBases(ROOT, args[1] ?? "origin/main").map(baseLedger);
  if (problems.length === 0)
    for (const base of bases)
      if (base !== null) problems.push(...growthProblems(ledger as Ledger, base));
  if (problems.length > 0) {
    console.error(`${LEDGER}:\n${problems.map((problem) => `  ${problem}`).join("\n")}`);
    process.exit(1);
  }
  const lines = Object.values(ledger as Ledger).flatMap((gesture) =>
    Object.keys(gesture.crossings),
  ).length;
  console.log(
    `data-path ledger holds: ${Object.keys(ledger as Ledger).length} gestures, ${lines} crossings`,
  );
}
