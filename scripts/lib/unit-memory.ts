// @effect-diagnostics nodeBuiltinImport:off globalDate:off -- test runner CLI.
/**
 * A unit file whose cases all passed is not run again on this machine while nothing its run used
 * has changed. The run itself says what that is: every repository module Vitest loaded for the
 * unit, every path it read, the Vitest config with what that loads, the runner, the installed
 * lockfile, Node, and the environment variables those sources name. An answer is kept as that list
 * of paths and one digest of the states they had, so another checkout with the same content is
 * answered too, and an edit taken back is answered again.
 *
 * What cannot be held to a state is not kept and the unit runs every time: it read a file outside
 * the repository, started a program, copied a tree, globs its imports, or shares a module that did
 * so for another unit of the run. A red, a skipped case, a run with an unhandled error and a run
 * during which one of its files was written are never kept, and CI keeps nothing.
 * `MATE_CHECK_MEMORY=off` runs everything; a path there holds the memory instead of
 * `~/.cache/mate-checks`.
 */
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import type { VitestReport } from "../witness-replay.ts";
import type { UnitRead } from "./unit-reads.ts";

/** What one package's run says of its units, all paths repository-relative. */
export interface UnitRunEvidence {
  readonly report: VitestReport;
  /** The repository files Vitest loaded for each unit. */
  readonly loads: Readonly<Record<string, ReadonlyArray<string>>>;
  /** The repository files its config, setup and environment are made of. */
  readonly harness: ReadonlyArray<string>;
  readonly reads: ReadonlyArray<UnitRead>;
}

/** One thing an answer rests on: a path and what of it was used. */
type Use = readonly [Exclude<UnitRead["kind"], "unseen">, string];

const always: ReadonlyArray<Use> = [
  ...[
    "scripts/t1.ts",
    "scripts/t1-worker-environment.ts",
    "scripts/lib/unit-memory.ts",
    "scripts/lib/unit-reads.ts",
    "scripts/lib/unit-reads-preload.ts",
    "package.json",
    "tsconfig.json",
    "tsconfig.base.json",
    "node_modules/.pnpm/lock.yaml",
  ].map((file): Use => ["content", file]),
  // The Vite configs put its values in the environment.
  ["stat", ".env"],
  ["stat", ".env.local"],
];
const keptDays = 14;
/** Lists of uses tried for one unit, the last asked first. */
const triedLists = 20;

const digest = (content: string | Uint8Array) =>
  NodeCrypto.createHash("sha256").update(content).digest("hex");

/** What each unit the run proves rests on; a unit missing here is not kept. */
export function provenUnits({
  report,
  loads,
  harness,
  reads,
}: UnitRunEvidence): Map<string, Use[]> {
  const proven = new Map<string, Use[]>();
  for (const { name: unit, status, assertionResults } of report.testResults) {
    const loaded = new Set(loads[unit]);
    if (
      status !== "passed" ||
      !loaded.has(unit) ||
      !assertionResults.length ||
      assertionResults.some((result) => result.status !== "passed")
    )
      continue;
    const snapshot = /\/__snapshots__\/[^/]+\.snap$/u;
    const own = reads.filter(
      ({ unit: reader, what, through }) =>
        reader === unit ||
        // Vitest reads a unit's snapshot for that unit alone. Else, with no caller on the stack
        // any unit may hold what was read, and with one, the units that loaded the caller.
        (!snapshot.test(what) &&
          (!through.length || through.some((file) => file !== reader && loaded.has(file)))),
    );
    if (own.some(({ kind }) => kind === "unseen")) continue;
    proven.set(unit, [
      ...[...loaded, ...harness].map((file): Use => ["content", file]),
      ...own.flatMap(({ kind, what }): Use[] => (kind === "unseen" ? [] : [[kind, what]])),
    ]);
  }
  return proven;
}

/** Where a check keeps what it found; undefined in CI and when the memory is off. */
export function checkMemoryDirectory(check: "unit-memory" | "owner-map"): string | undefined {
  const named = process.env.MATE_CHECK_MEMORY;
  if (named === "off" || (!named && process.env.CI)) return undefined;
  return NodePath.join(named || NodePath.join(NodeOS.homedir(), ".cache/mate-checks"), check);
}

/** The states of uses as they are now, each read once. */
function machineStates(root: string) {
  const states = new Map<string, string | undefined>();
  /** The variables set now that a source names in any way. */
  const variables = new Map<string, ReadonlyArray<string>>();
  const read = ([kind, what]: Use): string | undefined => {
    const path = NodePath.resolve(root, what);
    const outside = NodePath.isAbsolute(what);
    const found = NodeFS.lstatSync(path, { throwIfNoEntry: false });
    if (!found) return "absent";
    const target = found.isSymbolicLink()
      ? `${NodeFS.readlinkSync(path)} ${NodeFS.existsSync(path)}`
      : "";
    if (NodeFS.statSync(path, { throwIfNoEntry: false })?.isDirectory()) {
      if (kind === "stat") return `directory ${target}`;
      // Another person's directory is not the repository's content.
      return outside
        ? undefined
        : `directory ${target}${JSON.stringify(
            NodeFS.readdirSync(path, { withFileTypes: true, recursive: kind === "tree" })
              .map((entry) => [
                NodePath.relative(path, NodePath.join(entry.parentPath, entry.name)),
                entry.isDirectory(),
              ])
              .sort(),
          )}`;
    }
    // Another's file, or one that holds keys, is never read for this.
    if (outside || /(?:^|\/)\.env(?:\.|$)/u.test(what))
      return kind === "stat"
        ? `file ${target}${NodeFS.statSync(path).size} ${NodeFS.statSync(path).mtimeMs}`
        : undefined;
    const content = NodeFS.readFileSync(path);
    if (/\.[cm]?[jt]sx?$/u.test(what)) {
      const source = content.toString();
      // Vite lists a glob's matches itself, so a new match shows in no load.
      if (
        kind === "content" &&
        /import\.meta\.glob\b/u.test(source) &&
        !what.startsWith("scripts/")
      )
        return undefined;
      variables.set(
        what,
        [...new Set(source.match(/\b[A-Z][A-Z0-9_]+\b/gu))].filter(
          // What is found through PATH is a read or a start of its own, and the gate's own name
          // where this one run writes its times.
          (name) => !/^(?:PATH$|MATE_GATE_)/u.test(name) && process.env[name] !== undefined,
        ),
      );
      // A new file of the same name with another extension can take the import's place.
      const stem = NodePath.basename(path).replace(/\..*$/u, "");
      const siblings = NodeFS.readdirSync(NodePath.dirname(path)).filter((name) =>
        name.startsWith(`${stem}.`),
      );
      return `${target}${digest(content)} ${siblings.sort().join(" ")}`;
    }
    return `${target}${digest(content)}`;
  };
  const stateOf = (use: Use): string | undefined => {
    const key = use.join(" ");
    if (states.has(key)) return states.get(key);
    let state: string | undefined;
    try {
      state = read(use);
    } catch {
      state = undefined;
    }
    states.set(key, state);
    return state;
  };
  return {
    /** One digest of every use's state; undefined where one has none. */
    digestOf(uses: ReadonlyArray<Use>): string | undefined {
      const all = uses.map(stateOf);
      if (all.includes(undefined)) return undefined;
      const named = [...new Set(uses.flatMap(([, what]) => variables.get(what) ?? []))]
        .sort()
        .map((name) => [name, process.env[name]]);
      return digest(JSON.stringify([process.version, process.execPath, named, uses, all]));
    },
    /** Whether a path was written, or removed, since the time given. */
    writtenSince([kind, what]: Use, time: number): boolean {
      let path = NodePath.resolve(root, what);
      let found = NodeFS.lstatSync(path, { throwIfNoEntry: false });
      while (!found) {
        path = NodePath.dirname(path);
        found = NodeFS.lstatSync(path, { throwIfNoEntry: false });
      }
      if (kind === "stat" && found.isDirectory() && path === NodePath.resolve(root, what))
        return false;
      return Math.max(found.mtimeMs, found.ctimeMs) >= time;
    },
  };
}

export function openUnitMemory(root: string, directory: string) {
  const placeOf = (unit: string) => {
    const key = digest(unit);
    return NodePath.join(directory, key.slice(0, 2), key);
  };
  const listsOf = (place: string): string[] => {
    if (!NodeFS.existsSync(place)) return [];
    return NodeFS.readdirSync(place)
      .filter((name) => name.endsWith(".json"))
      .map((name) => ({ name, asked: NodeFS.statSync(NodePath.join(place, name)).mtimeMs }))
      .toSorted((a, b) => b.asked - a.asked)
      .slice(0, triedLists)
      .map(({ name }) => name.slice(0, -".json".length));
  };
  return {
    /** The units with no answer for the content as it is now: they run. */
    unanswered(units: ReadonlyArray<string>): string[] {
      const machine = machineStates(root);
      const now = new Date();
      return units.filter((unit) => {
        try {
          const place = placeOf(unit);
          for (const list of listsOf(place)) {
            const file = NodePath.join(place, `${list}.json`);
            const state = machine.digestOf(
              JSON.parse(NodeFS.readFileSync(file, "utf8")) as ReadonlyArray<Use>,
            );
            const answer = NodePath.join(place, `${list}-${state}`);
            if (state === undefined || !NodeFS.existsSync(answer)) continue;
            NodeFS.utimesSync(file, now, now);
            NodeFS.utimesSync(answer, now, now);
            return false;
          }
        } catch {
          // An answer that cannot be read is none.
        }
        return true;
      });
    },
    /** Keeps what the run proved of units none of whose files was written since it started. */
    keep(evidence: ReadonlyArray<UnitRunEvidence>, started: number): string[] {
      const machine = machineStates(root);
      const kept: string[] = [];
      try {
        for (const run of evidence)
          for (const [unit, found] of provenUnits(run)) {
            const uses = [
              ...new Map([...always, ...found].map((use) => [use.join(" "), use])).values(),
            ].toSorted((a, b) => (a.join(" ") < b.join(" ") ? -1 : 1));
            const state = machine.digestOf(uses);
            if (state === undefined || uses.some((use) => machine.writtenSince(use, started)))
              continue;
            const text = JSON.stringify(uses);
            const list = digest(text).slice(0, 16);
            const place = placeOf(unit);
            NodeFS.mkdirSync(place, { recursive: true });
            const scratch = NodePath.join(place, `${list}.${process.pid}`);
            NodeFS.writeFileSync(scratch, text);
            NodeFS.renameSync(scratch, NodePath.join(place, `${list}.json`));
            NodeFS.writeFileSync(NodePath.join(place, `${list}-${state}`), "");
            kept.push(unit);
          }
        trim(directory);
      } catch {
        // The memory saves a run; a disk that refuses it never changes a verdict.
      }
      return kept;
    },
  };
}

/** Removes, once a day, what nobody asked for in `keptDays`. */
function trim(directory: string): void {
  const day = 24 * 60 * 60 * 1000;
  const marker = NodePath.join(directory, "trimmed");
  const last = NodeFS.statSync(marker, { throwIfNoEntry: false })?.mtimeMs ?? 0;
  if (!NodeFS.existsSync(directory) || Date.now() - last < day) return;
  NodeFS.writeFileSync(marker, "");
  for (const entry of NodeFS.readdirSync(directory, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || entry.name === "trimmed") continue;
    const file = NodePath.join(entry.parentPath, entry.name);
    const asked = NodeFS.statSync(file, { throwIfNoEntry: false })?.mtimeMs;
    if (asked !== undefined && Date.now() - asked > keptDays * day)
      NodeFS.rmSync(file, { force: true });
  }
}
