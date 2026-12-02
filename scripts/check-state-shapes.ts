#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalConsole:off -- Repository check CLI over the engine owners' state types.
/**
 * The version moves with the shape. An engine owner reuses a stored snapshot only when its version
 * equals the owner's state version (`EngineStore.load`), so a change to what the state holds —
 * a key of the state or of any record it holds, its optionality or its type — that leaves the
 * version alone hands every older snapshot to code that reads keys the snapshot lacks.
 *
 * The shape is read from the state's TypeScript type, followed through every type it holds, and
 * hashed. `scripts/state-shapes.json` holds one hash per owner and version and only grows: the
 * current version's entry must hold the current shape, versions run on without a gap, and an
 * entry the comparison commit holds never changes or leaves.
 *
 *   node scripts/check-state-shapes.ts [--base <ref>]   check (the gate's stage)
 *   node scripts/check-state-shapes.ts --print <owner>  the shape that is hashed, to compare
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import {
  API,
  isIntersectionType,
  isIntrinsicType,
  isLiteralType,
  isTypeReference,
  isUnionType,
  SymbolFlags,
  TypeFlags,
  type Checker,
  type Type,
} from "typescript/unstable/sync";

import { stateShapeOwners } from "./gate-input-scopes.ts";
import { ratchetBase } from "./lib/github-ratchet.ts";

const ROOT = NodePath.resolve(NodePath.dirname(NodeURL.fileURLToPath(import.meta.url)), "..");
const STATE_SHAPES_LEDGER = "scripts/state-shapes.json";
const SERVER_SOURCES = "apps/server/src";

type Ledger = Readonly<Record<string, Readonly<Record<string, string>>>>;

/**
 * One canonical text per type: each object's keys sorted with their optionality and types, union
 * members sorted, a branded primitive as its primitive. Equal shapes give equal texts whatever
 * the declaration order.
 */
function shapeReader(checker: Checker) {
  const memo = new Map<number, string>();
  const read = (type: Type, ancestors: ReadonlyArray<number>): string => {
    const known = memo.get(type.id);
    if (known !== undefined) return known;
    if (ancestors.includes(type.id))
      return `<recursive ${type.getAliasSymbol()?.name ?? type.getSymbol()?.name ?? "type"}>`;
    const inner = [...ancestors, type.id];
    const sorted = (members: ReadonlyArray<Type>) =>
      [...new Set(members.map((member) => read(member, inner)))].sort();
    let text: string;
    if (isUnionType(type)) text = sorted(type.getTypes()).join(" | ");
    else if (isIntersectionType(type)) {
      const primitives = type.getTypes().filter((member) => !(member.flags & TypeFlags.Object));
      text = primitives.length ? sorted(primitives).join(" & ") : objectText(type, inner);
    } else if (isLiteralType(type))
      text = typeof type.value === "string" ? JSON.stringify(type.value) : String(type.value);
    else if (isTypeReference(type) && checker.isArrayType(type))
      text = `Array<${read(checker.getTypeArguments(type)[0]!, inner)}>`;
    else if (isTypeReference(type) && checker.isTupleType(type))
      text = `[${checker
        .getTypeArguments(type)
        .map((argument) => read(argument, inner))
        .join(", ")}]`;
    else if (type.flags & TypeFlags.Object) text = objectText(type, inner);
    else text = isIntrinsicType(type) ? type.intrinsicName : checker.typeToString(type);
    // A text that names an ancestor depends on the path that reached it.
    if (!text.includes("<recursive ")) memo.set(type.id, text);
    return text;
  };
  const objectText = (type: Type, inner: ReadonlyArray<number>): string => {
    const properties = checker.getPropertiesOfType(type);
    const types = properties.length ? checker.getTypeOfSymbol(properties) : [];
    const fields = properties.map(
      (property, index) =>
        `${property.name}${property.flags & SymbolFlags.Optional ? "?" : ""}: ${
          types[index] ? read(types[index], inner) : "?"
        }`,
    );
    for (const info of checker.getIndexInfosOfType(type))
      fields.push(`[${read(info.keyType, inner)}]: ${read(info.valueType, inner)}`);
    return `{ ${fields.sort().join("; ")} }`;
  };
  return (type: Type) => read(type, []);
}

/** Each owner's version and shape, from the server's own TypeScript project. */
function readStateShapes(
  root: string,
): ReadonlyArray<{ readonly owner: string; readonly version: number; readonly shape: string }> {
  const api = new API({ cwd: root });
  try {
    const project = api
      .updateSnapshot({ openProjects: [NodePath.join(root, "apps/server/tsconfig.json")] })
      .getProjects()[0];
    if (!project) throw new Error("apps/server/tsconfig.json opened no project");
    const checker = project.checker;
    const shapeOf = shapeReader(checker);
    return stateShapeOwners.map(({ owner, module, state, version }) => {
      const file = project.program.getSourceFile(NodePath.join(root, module));
      const exports = file && checker.getSymbolAtLocation(file);
      if (!exports) throw new Error(`${module} is not in the server project`);
      const export_ = (name: string) => {
        const symbol = checker.getMemberInModuleExports(exports, name);
        if (!symbol) throw new Error(`${module} exports no ${name}`);
        return symbol;
      };
      const versionType = checker.getTypeOfSymbol(export_(version));
      if (!versionType || !isLiteralType(versionType) || typeof versionType.value !== "number")
        throw new Error(`${module}: ${version} must be a number literal constant`);
      return {
        owner,
        version: versionType.value,
        shape: shapeOf(checker.getDeclaredTypeOfSymbol(export_(state))),
      };
    });
  } finally {
    api.close();
  }
}

const shapeHash = (shape: string): string =>
  NodeCrypto.createHash("sha256").update(shape).digest("hex").slice(0, 16);

function decodeLedger(raw: string, where: string): Ledger {
  const value: unknown = JSON.parse(raw);
  const isEntries = (entries: unknown) =>
    typeof entries === "object" &&
    entries !== null &&
    Object.entries(entries).every(
      ([version, hash]) =>
        /^[1-9]\d*$/u.test(version) && typeof hash === "string" && /^[0-9a-f]{16}$/u.test(hash),
    );
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value) ||
    !Object.values(value).every(isEntries)
  )
    throw new Error(`${where}: expected { "<owner>": { "<version>": "<16 hex digits>" } }`);
  return value as Ledger;
}

/** What breaks the rule, one sentence each; empty when the ledger and the types agree. */
function stateShapeFailures(
  current: ReadonlyArray<{
    readonly owner: string;
    readonly version: number;
    readonly hash: string;
  }>,
  ledger: Ledger,
  base: Ledger | undefined,
): string[] {
  const failures: string[] = [];
  const owners = new Set(current.map(({ owner }) => owner));
  for (const owner of Object.keys(ledger))
    if (!owners.has(owner)) failures.push(`${STATE_SHAPES_LEDGER} names an unknown owner ${owner}`);
  for (const { owner, version, hash } of current) {
    const entries = ledger[owner] ?? {};
    const versions = Object.keys(entries)
      .map(Number)
      .sort((a, b) => a - b);
    const latest = versions.at(-1);
    versions.forEach((entry, index) => {
      if (index > 0 && entry !== versions[index - 1]! + 1)
        failures.push(
          `${owner}: the ledger skips from ${versions[index - 1]} to ${entry}; a version moves by exactly one`,
        );
    });
    const line = (at: number) => `"${owner}": { …, "${at}": "${hash}" }`;
    if (latest === undefined)
      failures.push(`${owner}: no ledger entry; add ${line(version)} to ${STATE_SHAPES_LEDGER}`);
    else if (version < latest)
      failures.push(`${owner}: the state version ${version} is below the ledger's ${latest}`);
    else if (version > latest + 1)
      failures.push(
        `${owner}: the state version moved from ${latest} to ${version}; it moves by exactly one, to ${latest + 1}`,
      );
    else if (version === latest + 1)
      failures.push(`${owner}: version ${version} has no ledger entry; add ${line(version)}`);
    else if (entries[String(version)] !== hash)
      failures.push(
        `${owner}: the state changed shape under version ${version}; move the version to ${version + 1} and add ${line(version + 1)} to ${STATE_SHAPES_LEDGER}`,
      );
    for (const [entry, recorded] of Object.entries(base?.[owner] ?? {}))
      if (entries[entry] !== recorded)
        failures.push(
          `${owner}: ledger entry ${entry} was ${recorded} on the comparison commit; entries only grow`,
        );
  }
  return failures;
}

/** Every production owner kind sets its version from a constant this check reads. */
function unlistedVersions(root: string): string[] {
  const listed = new Set<string>(stateShapeOwners.map(({ version }) => version));
  const files = NodeChildProcess.execFileSync("git", ["ls-files", "--", SERVER_SOURCES], {
    cwd: root,
    encoding: "utf8",
  })
    .split("\n")
    .filter((file) => /\.ts$/u.test(file) && !/\.test\.ts$|\/testing\//u.test(file));
  return files.flatMap((file) => {
    const absolute = NodePath.join(root, file);
    if (!NodeFS.existsSync(absolute)) return [];
    return [...NodeFS.readFileSync(absolute, "utf8").matchAll(/^\s*stateVersion:\s*(.+?),?$/gmu)]
      .filter((match) => !listed.has(match[1]!))
      .map(
        (match) =>
          `${file}: stateVersion ${match[1]} is not a version constant that stateShapeOwners (scripts/gate-input-scopes.ts) lists`,
      );
  });
}

function baseLedger(root: string, base: string): Ledger | undefined {
  const revision = ratchetBase(root, base);
  const shown = NodeChildProcess.spawnSync("git", ["show", `${revision}:${STATE_SHAPES_LEDGER}`], {
    cwd: root,
    encoding: "utf8",
  });
  // The ledger's first landing has nothing to keep.
  return shown.status === 0
    ? decodeLedger(shown.stdout, `${revision}:${STATE_SHAPES_LEDGER}`)
    : undefined;
}

/** The hashed text with one key per line, for reading what changed. */
const indented = (shape: string): string => {
  let depth = 0;
  return shape
    .replace(/\{ | \}|; /gu, (token) => {
      if (token === "{ ") depth++;
      else if (token === " }") depth--;
      const pad = `\n${"  ".repeat(depth)}`;
      return token === "{ " ? `{${pad}` : token === " }" ? `${pad}}` : `;${pad}`;
    })
    .replace(/\{\n\s*\}/gu, "{}");
};

if (
  process.argv[1] &&
  NodePath.resolve(process.argv[1]) === NodeURL.fileURLToPath(import.meta.url)
) {
  const args = process.argv.slice(2);
  const shapes = readStateShapes(ROOT);
  if (args[0] === "--print" && args.length === 2) {
    const found = shapes.find(({ owner }) => owner === args[1]);
    if (!found)
      throw new Error(`No owner ${args[1]}: ${shapes.map(({ owner }) => owner).join(", ")}`);
    console.log(indented(found.shape));
  } else {
    if (args.length !== 0 && !(args.length === 2 && args[0] === "--base"))
      throw new Error("Usage: node scripts/check-state-shapes.ts [--base <ref>] | --print <owner>");
    const ledger = decodeLedger(
      NodeFS.readFileSync(NodePath.join(ROOT, STATE_SHAPES_LEDGER), "utf8"),
      STATE_SHAPES_LEDGER,
    );
    const current = shapes.map(({ owner, version, shape }) => ({
      owner,
      version,
      hash: shapeHash(shape),
    }));
    const failures = [
      ...stateShapeFailures(current, ledger, baseLedger(ROOT, args[1] ?? "origin/main")),
      ...unlistedVersions(ROOT),
    ];
    for (const { owner, version, hash } of current)
      console.log(`State shape: ${owner} ${version} ${hash}`);
    if (failures.length) {
      for (const failure of failures) console.error(failure);
      process.exit(1);
    }
  }
}
