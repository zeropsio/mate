#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalConsole:off -- static tree check CLI.
/**
 * A unit is a directory holding `*.unit.test.ts` files; its sentence list is its cases' titles,
 * `"<ID>: <sentence>"`, and no file holds it. This check owns the title's form, one case per id,
 * each case's witness line and the unit's admission (no mocks, processes, network, DOM, timers or
 * wall clock), and prints each list's delta against `--base`, read from the base's cases: the
 * diff of the cases is the record of a sentence. `list` prints the lists.
 *
 * The title's form and the branch rule on the ids a branch adds live in `sentence-list.ts`.
 */
import { baseFiles } from "./lib/base-files.ts";
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import { parseSync } from "oxc-parser";
import { parseWitness } from "./gate-input-scopes.ts";
import {
  branchRule,
  delta,
  listOf,
  printList,
  type Problem,
  type SentenceList,
  type Titled,
} from "./sentence-list.ts";

const UNIT_FILE = ".unit.test.ts";
const witnessLine = /^\s*\/\/ witness: (.*)$/u;

const bannedModules = new Set([
  "child_process",
  "net",
  "http",
  "https",
  "dgram",
  "worker_threads",
  "react-dom",
  "jsdom",
  "happy-dom",
  "playwright",
  "puppeteer",
]);
const bannedText: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bfetch\(/u, "fetch("],
  [/\bnew WebSocket\b/u, "new WebSocket"],
  [/\bsetTimeout\(/u, "setTimeout("],
  [/\bsetInterval\(/u, "setInterval("],
  [/\bDate\.now\(/u, "Date.now("],
  [/\bperformance\.now\(/u, "performance.now("],
  [/\bnew Date\(\s*\)/u, "new Date()"],
];
const bannedModifiers: Readonly<Record<string, ReadonlyArray<string>>> = {
  it: ["each", "skip", "only", "todo"],
  describe: ["skip", "only", "each"],
};

function git(root: string, args: ReadonlyArray<string>): string {
  const result = NodeChildProcess.spawnSync("git", args, {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
  });
  if (result.status !== 0)
    throw new Error(result.stderr || result.error?.message || `git ${args.join(" ")} failed`);
  return result.stdout;
}

/** Tracked files matching a pathspec that exist in the working tree. */
function listFiles(root: string, pattern: string, name: (path: string) => boolean): string[] {
  const paths = git(root, ["ls-files", "-z", "--", pattern])
    .split("\0")
    .filter((path) => path && name(path) && NodeFS.existsSync(NodePath.join(root, path)));
  return [...new Set(paths)].toSorted();
}

const listUnitFiles = (root: string): string[] =>
  listFiles(root, `*${UNIT_FILE}`, (path) => path.endsWith(UNIT_FILE));

function unitsOf(files: ReadonlyArray<string>): Map<string, string[]> {
  const units = new Map<string, string[]>();
  for (const path of files) {
    const dir = NodePath.posix.dirname(path);
    if (!units.get(dir)?.push(path)) units.set(dir, [path]);
  }
  return units;
}

export interface Unit {
  readonly dir: string;
  /** The unit's cases: its `*.unit.test.ts` files directly in `dir`, repository-relative. */
  readonly files: ReadonlyArray<string>;
}

/** The units and their case files; T1 and the gate's replay selection read the list from here. */
export function readUnits(root: string): Unit[] {
  return [...unitsOf(listUnitFiles(root))]
    .map(([dir, files]) => ({ dir, files }))
    .toSorted((a, b) => (a.dir < b.dir ? -1 : 1));
}

const record = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;

function memberName(value: unknown): string | undefined {
  const node = record(value);
  if (node?.type !== "MemberExpression") return undefined;
  const property = record(node.property);
  const name = node.computed ? property?.value : property?.name;
  return typeof name === "string" ? name : undefined;
}

const testFunctions = ["it", "test", "describe"];
const testModules = new Set(["vitest", "@effect/vitest", "vite-plus/test"]);

/**
 * The test function each local name stands for: the file's named imports of `it`, `test` and
 * `describe` from a test module (`it as itEffect`), plus the bare names, which stay test functions
 * as globals and callback parameters (`(it) => it.effect(…)`).
 */
function testNames(program: unknown): ReadonlyMap<string, string> {
  const names = new Map(testFunctions.map((name) => [name, name]));
  const body = record(program)?.body;
  for (const declaration of (Array.isArray(body) ? body : []).map(record)) {
    if (
      declaration?.type !== "ImportDeclaration" ||
      !testModules.has(String(record(declaration.source)?.value)) ||
      !Array.isArray(declaration.specifiers)
    )
      continue;
    for (const specifier of declaration.specifiers.map(record)) {
      const imported = record(specifier?.imported);
      const name = String(imported?.name ?? imported?.value);
      const local = record(specifier?.local)?.name;
      if (specifier?.type === "ImportSpecifier" && testFunctions.includes(name) && local)
        names.set(String(local), name);
    }
  }
  return names;
}

// Curried modifiers wrap the declaration; the title is the outer call's first argument.
function testCallee(value: unknown, names: ReadonlyMap<string, string>): boolean {
  const node = record(value);
  if (!node) return false;
  if (node.type === "Identifier") return names.has(String(node.name));
  if (memberName(node) !== undefined) return testCallee(node.object, names);
  if (node.type === "CallExpression" || node.type === "TaggedTemplateExpression")
    return curriedModifier(node.callee ?? node.tag, names);
  return false;
}

function curriedModifier(value: unknown, names: ReadonlyMap<string, string>): boolean {
  const node = record(value);
  return (
    node?.type === "MemberExpression" &&
    ["each", "for", "skipIf", "runIf", "layer"].includes(String(memberName(node))) &&
    testCallee(node.object, names)
  );
}

// Type assertions and parentheses do not change a table's literal rows.
function unwrap(value: unknown): Record<string, unknown> | undefined {
  const node = record(value);
  return node &&
    [
      "TSAsExpression",
      "TSSatisfiesExpression",
      "TSNonNullExpression",
      "ParenthesizedExpression",
    ].includes(String(node.type))
    ? unwrap(node.expression)
    : node;
}

function stringValue(value: unknown): string | undefined {
  const node = unwrap(value);
  if (node?.type === "Literal" && typeof node.value === "string") return node.value;
  if (
    node?.type !== "TemplateLiteral" ||
    !Array.isArray(node.expressions) ||
    node.expressions.length ||
    !Array.isArray(node.quasis)
  )
    return undefined;
  const text = record(record(node.quasis[0])?.value)?.cooked;
  return typeof text === "string" ? text : undefined;
}

const unresolved = Symbol("unresolved");

/** A row cell's source value, or `unresolved` when it is not written as a literal. */
function literalValue(value: unknown): unknown {
  const node = unwrap(value);
  const text = stringValue(node);
  if (text !== undefined) return text;
  if (node?.type === "Literal" && node.regex === undefined) return node.value;
  if (node?.type === "UnaryExpression" && node.operator === "-") {
    const number = literalValue(node.argument);
    return typeof number === "number" ? -number : unresolved;
  }
  if (node?.type === "ArrayExpression" && Array.isArray(node.elements)) {
    const items = node.elements.map(literalValue);
    return items.includes(unresolved) ? unresolved : items;
  }
  const fields = objectFields(node);
  if (!fields) return unresolved;
  const entries = [...fields].map(([key, field]) => [key, literalValue(field)] as const);
  return entries.some(([, field]) => field === unresolved)
    ? unresolved
    : Object.fromEntries(entries);
}

function objectFields(node: Record<string, unknown> | undefined) {
  if (node?.type !== "ObjectExpression" || !Array.isArray(node.properties)) return undefined;
  const fields = new Map<string, unknown>();
  for (const property of node.properties.map(record)) {
    const key = record(property?.key);
    const name = key?.type === "Identifier" ? key.name : key?.value;
    if (property?.type !== "Property" || property.computed || typeof name !== "string")
      return undefined;
    fields.set(name, property.value);
  }
  return fields;
}

function display(value: unknown, json: boolean): string | typeof unresolved {
  if (value === unresolved) return unresolved;
  if (!json && (typeof value !== "object" || value === null)) return String(value);
  return JSON.stringify(value);
}

/**
 * The title one literal table row gives a parameterized test, following Vitest's `%` and `$`
 * placeholders; rows that put no string into the title (indices, numbers) name no new sentence.
 */
function rowTitle(template: string, row: unknown, spread: boolean): string | undefined {
  const node = unwrap(row);
  const items =
    spread && node?.type === "ArrayExpression" && Array.isArray(node.elements)
      ? node.elements
      : [row];
  let sentence = false;
  let failed = false;
  const show = (value: unknown, json = false): string => {
    if (typeof value === "string") sentence = true;
    const text = display(value, json);
    if (text === unresolved) failed = true;
    return text === unresolved ? "" : text;
  };
  let next = 0;
  let title = template.replace(/%[sdifjoO#$%]/g, (token) => {
    if (token === "%%") return "%";
    // Row numbers stay placeholders so deleting one row does not rename every later row.
    if (token === "%#" || token === "%$") return token;
    return show(literalValue(items[next++]), token === "%j");
  });
  const fields = objectFields(unwrap(items[0]));
  if (fields)
    title = title.replace(/\$([$\w]+(?:\.[$\w]+)*)/g, (_, path: string) => {
      const [head, ...rest] = path.split(".");
      let value = literalValue(fields.get(head!));
      for (const key of rest)
        value =
          typeof value === "object" && value !== null && Object.hasOwn(value, key)
            ? (value as Record<string, unknown>)[key]
            : unresolved;
      return show(value);
    });
  return sentence && !failed ? title : undefined;
}

/** One `it`/`test` case or `describe` suite: its retained titles and the witness lines covering it. */
export interface TestCase {
  readonly titles: ReadonlyArray<string>;
  readonly witnesses: ReadonlyArray<string>;
  readonly suite: boolean;
  readonly line: number;
  /** The source offset of the title literal's opening quote. */
  readonly titleStart: number;
  /** The source offset just past the case's call: from the title to here is the case's own text. */
  readonly end: number;
  /** The first titles of the suites it is declared in, outermost first. */
  readonly within: ReadonlyArray<string>;
}

const witnessPrefix = /^\s*witness: /u;

/** The test function a callee's root identifier stands for. */
function rootName(value: unknown, names: ReadonlyMap<string, string>): string | undefined {
  const node = record(value);
  if (node?.type === "Identifier") return names.get(String(node.name));
  if (node?.type === "MemberExpression") return rootName(node.object, names);
  if (node?.type === "CallExpression") return rootName(node.callee, names);
  if (node?.type === "TaggedTemplateExpression") return rootName(node.tag, names);
  return undefined;
}

export function collectTestCases(
  source: string,
  file: string,
  parsed = parseSync(file, source),
): TestCase[] {
  const { program, comments, errors } = parsed;
  if (errors.length) throw new Error(`${file}: ${errors[0]!.message}`);
  const names = testNames(program);
  const lineStarts = [0];
  for (let index = source.indexOf("\n"); index >= 0; index = source.indexOf("\n", index + 1))
    lineStarts.push(index + 1);
  const lineOf = (offset: number): number => {
    let low = 0;
    let high = lineStarts.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (lineStarts[middle]! <= offset) low = middle;
      else high = middle - 1;
    }
    return low;
  };
  // A witness sits in the block of whole-line comments directly above its call.
  const commentLines = new Map<number, string>();
  for (const comment of comments) {
    const line = lineOf(comment.start);
    if (comment.type === "Line" && !source.slice(lineStarts[line], comment.start).trim())
      commentLines.set(line, comment.value);
  }
  const witnessesAbove = (offset: number): string[] => {
    const found: string[] = [];
    for (let line = lineOf(offset) - 1; commentLines.has(line); line--) {
      const text = commentLines.get(line)!;
      if (witnessPrefix.test(text)) found.unshift(text.replace(witnessPrefix, "").trimEnd());
    }
    return found;
  };
  const walk = (value: unknown, enter: (node: Record<string, unknown>) => void): void => {
    if (Array.isArray(value)) {
      for (const child of value) walk(child, enter);
      return;
    }
    const node = record(value);
    if (!node) return;
    enter(node);
    for (const child of Object.values(node)) walk(child, enter);
  };
  // Tables named once in the file resolve to their literal rows; a reused name stays ambiguous.
  const tables = new Map<string, unknown>();
  walk(program, (node) => {
    const id = record(node.id);
    if (node.type !== "VariableDeclarator" || id?.type !== "Identifier") return;
    const name = String(id.name);
    tables.set(name, tables.has(name) ? undefined : unwrap(node.init));
  });
  const rows = (table: unknown): unknown[] => {
    let node = unwrap(table);
    if (node?.type === "Identifier") node = record(tables.get(String(node.name)));
    return node?.type === "ArrayExpression" && Array.isArray(node.elements) ? node.elements : [];
  };
  const cases: TestCase[] = [];
  // A describe table's witness covers every case declared inside it.
  const visit = (
    value: unknown,
    inherited: ReadonlyArray<string>,
    within: ReadonlyArray<string>,
  ): void => {
    if (Array.isArray(value)) {
      for (const child of value) visit(child, inherited, within);
      return;
    }
    const node = record(value);
    if (!node) return;
    let scope = inherited;
    let suites = within;
    const titleNode =
      node.type === "CallExpression" &&
      testCallee(node.callee, names) &&
      !curriedModifier(node.callee, names) &&
      Array.isArray(node.arguments)
        ? unwrap(node.arguments[0])
        : undefined;
    const title = stringValue(titleNode);
    if (title !== undefined) {
      const titles = [title];
      const table = record(node.callee);
      const kind = memberName(table?.callee);
      const parameterized = table?.type === "CallExpression" && (kind === "each" || kind === "for");
      if (parameterized)
        for (const row of rows(Array.isArray(table.arguments) ? table.arguments[0] : undefined)) {
          const text = rowTitle(title, row, kind === "each");
          if (text !== undefined) titles.push(text);
        }
      const own = witnessesAbove(Number(node.start));
      // `it.layer(L)("title", (it) => …)` groups its cases like a `describe`.
      const suite = rootName(node.callee, names) === "describe" || kind === "layer";
      cases.push({
        titles,
        witnesses: [...own, ...inherited],
        suite,
        line: lineOf(Number(node.start)) + 1,
        titleStart: Number(titleNode?.start),
        end: Number(node.end),
        within,
      });
      if (suite && parameterized) scope = [...own, ...inherited];
      if (suite) suites = [...within, title];
    }
    for (const child of Object.values(node)) visit(child, scope, suites);
  };
  visit(program, [], []);
  return cases;
}

function walk(value: unknown, enter: (node: Record<string, unknown>) => void): void {
  if (Array.isArray(value)) {
    for (const child of value) walk(child, enter);
    return;
  }
  const node = record(value);
  if (!node) return;
  enter(node);
  for (const child of Object.values(node)) walk(child, enter);
}

function lineOf(source: string): (offset: number) => number {
  const starts = [0];
  for (let index = source.indexOf("\n"); index >= 0; index = source.indexOf("\n", index + 1))
    starts.push(index + 1);
  return (offset) => {
    let low = 0;
    let high = starts.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (starts[middle]! <= offset) low = middle;
      else high = middle - 1;
    }
    return low + 1;
  };
}

function propertyName(node: Record<string, unknown>): string | undefined {
  const property = record(node.property);
  const name = node.computed ? property?.value : property?.name;
  return typeof name === "string" ? name : undefined;
}

function rootIdentifier(value: unknown): string | undefined {
  const node = record(value);
  if (node?.type === "Identifier") return String(node.name);
  if (node?.type === "MemberExpression") return rootIdentifier(node.object);
  if (node?.type === "CallExpression") return rootIdentifier(node.callee);
  return undefined;
}

/** `it` itself or a member chain on it (`it.effect`), never a curried call such as `it.each(t)`. */
function itCallee(value: unknown): boolean {
  const node = record(value);
  if (node?.type === "Identifier") return node.name === "it";
  if (node?.type !== "MemberExpression") return false;
  const name = propertyName(node);
  return !(name && bannedModifiers.it!.includes(name)) && itCallee(node.object);
}

/**
 * `it.each`, `it.skip`, `test(`, `describe.only` and the like: forms a unit file never uses; and
 * every `it(` call the collector found no literal title for (a variable or template title, a call
 * inside a loop), since each such call is a case with no sentence.
 */
function bannedForms(
  program: unknown,
  at: (offset: number) => number,
  file: string,
  caseLines: ReadonlySet<number>,
): Problem[] {
  const problems: Problem[] = [];
  walk(program, (node) => {
    if (node.type === "CallExpression" && rootIdentifier(node.callee) === "test")
      problems.push({ file, line: at(Number(node.start)), what: "uses test(; cases are it(" });
    if (
      node.type === "CallExpression" &&
      itCallee(node.callee) &&
      !caseLines.has(at(Number(node.start)))
    )
      problems.push({
        file,
        line: at(Number(node.start)),
        what: "title is not a literal `<ID>: <sentence>`",
      });
    if (node.type !== "MemberExpression") return;
    const root = rootIdentifier(node.object);
    const name = propertyName(node);
    if (
      root &&
      name &&
      Object.hasOwn(bannedModifiers, root) &&
      bannedModifiers[root]?.includes(name)
    )
      problems.push({ file, line: at(Number(node.start)), what: `uses ${root}.${name}` });
  });
  return problems;
}

const testHelper = (path: string): boolean =>
  /\/(?:__fixtures__|testing|test)\//u.test(`/${path}`) || /\.(?:fixture|testing)\.ts$/u.test(path);

const testFile = (path: string): boolean =>
  /\.(?:test|spec)\.[cm]?[jt]sx?$/u.test(path) || testHelper(path);

function resolveRelative(root: string, from: string, specifier: string): string | undefined {
  const base = NodePath.posix.join(NodePath.posix.dirname(from), specifier);
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`]) {
    const full = NodePath.join(root, candidate);
    if (NodeFS.existsSync(full) && NodeFS.statSync(full).isFile()) return candidate;
  }
  return undefined;
}

/** The modules a file imports, with the line of each import and whether it names `vi`. */
function imports(program: unknown, at: (offset: number) => number) {
  const found: Array<{ readonly source: string; readonly line: number; readonly vi: boolean }> = [];
  walk(program, (node) => {
    const source = record(node.source);
    if (
      ![
        "ImportDeclaration",
        "ExportNamedDeclaration",
        "ExportAllDeclaration",
        "ImportExpression",
      ].includes(String(node.type)) ||
      typeof source?.value !== "string"
    )
      return;
    const specifiers = Array.isArray(node.specifiers) ? node.specifiers.map(record) : [];
    const vi = specifiers.some(
      (specifier) =>
        record(specifier?.local)?.name === "vi" ||
        record(specifier?.imported)?.name === "vi" ||
        record(specifier?.imported)?.value === "vi" ||
        record(specifier?.exported)?.name === "vi",
    );
    found.push({ source: source.value, line: at(Number(node.start)), vi });
  });
  return found;
}

/** Admission of a unit file and the executable test helpers it reaches through relative imports. */
function admission(
  root: string,
  unitFile: string,
  text: string,
  unit: ReturnType<typeof parseSync>,
): Problem[] {
  const problems: Problem[] = [];
  const queue = [unitFile];
  const visited = new Set(queue);
  while (queue.length) {
    const file = queue.shift()!;
    const reached = file === unitFile ? "" : ` (reached from ${unitFile})`;
    const source =
      file === unitFile ? text : NodeFS.readFileSync(NodePath.join(root, file), "utf8");
    const { program, errors } = file === unitFile ? unit : parseSync(file, source);
    if (errors.length) {
      problems.push({ file, line: 1, what: `does not parse: ${errors[0]!.message}${reached}` });
      continue;
    }
    const at = lineOf(source);
    for (const entry of imports(program, at)) {
      if (entry.vi) problems.push({ file, line: entry.line, what: `imports vi${reached}` });
      const module = entry.source.replace(/^node:/u, "");
      if (bannedModules.has(module) || module.startsWith("@testing-library/"))
        problems.push({ file, line: entry.line, what: `imports ${entry.source}${reached}` });
      if (!entry.source.startsWith(".")) continue;
      const helper = resolveRelative(root, file, entry.source);
      // JSON imports carry recording data. The source parser reads executable helpers.
      if (helper && !helper.endsWith(".json") && testHelper(helper) && !visited.has(helper)) {
        visited.add(helper);
        queue.push(helper);
      }
    }
    const lines = source.split("\n");
    lines.forEach((text, index) => {
      for (const [pattern, name] of bannedText)
        if (pattern.test(text))
          problems.push({ file, line: index + 1, what: `uses ${name}${reached}` });
    });
  }
  return problems;
}

/** False for a unit file refused for what it imports or uses. It may start programs, so `t1.ts units` and `t1.ts replay` do not run it. */
export function admittedUnit(root: string, file: string): boolean {
  const source = NodeFS.readFileSync(NodePath.join(root, file), "utf8");
  return admission(root, file, source, parseSync(file, source)).length === 0;
}

function witness(root: string, file: string, line: number, text: string): Problem[] {
  const parsed = parseWitness(text);
  if (!parsed) return [{ file, line, what: "witness is not `<product file> | <old> → <new>`" }];
  const product = parsed.owner;
  const full = NodePath.join(root, product);
  if (!NodeFS.existsSync(full) || !NodeFS.statSync(full).isFile())
    return [{ file, line, what: `witness file ${product} does not exist` }];
  if (testFile(product)) return [{ file, line, what: `witness file ${product} is a test file` }];
  if (!parsed.old) return [{ file, line, what: "witness has an empty <old>" }];
  const count = NodeFS.readFileSync(full, "utf8").split(parsed.old).length - 1;
  return count === 1
    ? []
    : [{ file, line, what: `witness <old> occurs ${count} times in ${product}, not once` }];
}

/** A unit file's cases by title; a file that does not parse has none. */
function titlesOf(source: string, file: string): Titled[] {
  try {
    return collectTestCases(source, file)
      .filter((entry) => !entry.suite)
      .map((entry) => ({ title: entry.titles[0] ?? "", file, line: entry.line }));
  } catch {
    return [];
  }
}

/** A unit's cases: their titles, a witness above each and the file's admission. */
function unitCases(root: string, files: ReadonlyArray<string>, problems: Problem[]) {
  const titled: Titled[] = [];
  const read = new Map<string, { readonly source: string; readonly titled: Titled[] }>();
  for (const file of files) {
    const source = NodeFS.readFileSync(NodePath.join(root, file), "utf8");
    const own: Titled[] = [];
    read.set(file, { source, titled: own });
    let collected;
    let parsed;
    try {
      parsed = parseSync(file, source);
      collected = collectTestCases(source, file, parsed);
    } catch (error) {
      problems.push({ file, line: 1, what: `does not parse: ${String(error)}` });
      continue;
    }
    const at = lineOf(source);
    const caseLines = new Set(collected.filter((entry) => !entry.suite).map((entry) => entry.line));
    problems.push(...bannedForms(parsed.program, at, file, caseLines));
    const lines = source.split("\n");
    for (const testCase of collected) {
      if (testCase.suite) continue;
      own.push({ title: testCase.titles[0] ?? "", file, line: testCase.line });
      const above = witnessLine.exec(lines[testCase.line - 2] ?? "");
      if (!above || testCase.witnesses.length !== 1)
        problems.push({
          file,
          line: testCase.line,
          what: "needs exactly one `// witness:` line, directly above the case",
        });
      else problems.push(...witness(root, file, testCase.line - 1, above[1]!.trimEnd()));
    }
    problems.push(...admission(root, file, source, parsed));
    titled.push(...own);
  }
  return { list: listOf(titled, problems), read };
}

interface UnitDelta {
  readonly unit: string;
  readonly lines: ReadonlyArray<string>;
}

type UnitCases = ReturnType<typeof unitCases>;

/** Each unit's sentence list, read from its cases. */
export const readLists = (root: string): Map<string, SentenceList> =>
  new Map(readUnits(root).map(({ dir, files }) => [dir, unitCases(root, files, []).list]));

/** Every unit's delta against the base's own cases, removed units included, and the branch rule. */
function unitDeltas(
  root: string,
  base: string,
  units: ReadonlyMap<string, UnitCases>,
  problems: Problem[],
): UnitDelta[] {
  const changed = git(root, [
    "diff",
    "--name-only",
    "--no-renames",
    "-z",
    base,
    "--",
    `*${UNIT_FILE}`,
  ])
    .split("\0")
    .filter(Boolean);
  const before = new Map<string, Titled[]>();
  for (const unit of units.values())
    for (const [file, { titled }] of unit.read)
      if (!changed.includes(file)) before.set(file, titled);
  for (const [file, source] of baseFiles(root, base, changed))
    before.set(file, titlesOf(source, file));
  const baseUnits = unitsOf([...before.keys()].toSorted());
  const deltas: UnitDelta[] = [];
  for (const dir of [...new Set([...units.keys(), ...baseUnits.keys()])].toSorted()) {
    const list = units.get(dir)?.list ?? listOf([]);
    const files = baseUnits.get(dir);
    const baseList = files && listOf(files.flatMap((file) => before.get(file)!));
    const lines = delta(baseList, list);
    problems.push(...branchRule(baseList, list));
    if (lines.length) deltas.push({ unit: dir, lines });
  }
  return deltas;
}

function checkSentences(root: string, base?: string) {
  const problems: Problem[] = [];
  let sentences = 0;
  const prefixes = new Map<string, string>();
  const lists = new Map<string, UnitCases>();
  const units = readUnits(root);
  for (const { dir, files } of units) {
    const unit = unitCases(root, files, problems);
    sentences += unit.list.sentences.length;
    const [prefix, first] = [unit.list.prefix, unit.list.sentences[0]];
    const other = prefix === undefined ? undefined : prefixes.get(prefix);
    if (other) problems.push({ ...first!, what: `prefix ${prefix} is also ${other}'s` });
    else if (prefix !== undefined) prefixes.set(prefix, dir);
    lists.set(dir, unit);
  }
  const deltas = base === undefined ? [] : unitDeltas(root, base, lists, problems);
  return { units: units.length, sentences, problems, deltas };
}

if (import.meta.main) {
  try {
    const args = process.argv.slice(2);
    const root = NodePath.resolve(import.meta.dirname, "..");
    let base: string | undefined;
    let command: "units" | "list" | undefined;
    const only: string[] = [];
    const usage = "Usage: node scripts/check-sentences.ts [--base <ref>] [units | list [<unit>…]]";
    for (let index = 0; index < args.length; index++) {
      if (args[index] === "--base" && args[index + 1]) base = args[++index];
      else if (command === undefined && (args[index] === "units" || args[index] === "list"))
        command = args[index] as "units" | "list";
      else if (command === "list") only.push(args[index]!.replace(/\/$/u, ""));
      else throw new Error(usage);
    }
    if (command === "units") {
      for (const { dir } of readUnits(root)) console.log(dir);
      process.exit(0);
    }
    if (command === "list") {
      for (const [dir, list] of readLists(root))
        if (!only.length || only.includes(dir))
          console.log([`${dir}:`, ...printList(list)].join("\n"));
      process.exit(0);
    }
    const result = checkSentences(root, base);
    for (const problem of result.problems)
      console.log(`${problem.file}:${problem.line}: ${problem.what}`);
    for (const change of result.deltas) {
      console.log(`delta ${change.unit}:`);
      for (const line of change.lines) console.log(`  ${line}`);
    }
    console.log(
      `sentences: ${result.units} units, ${result.sentences} sentences, ${result.problems.length} problems`,
    );
    process.exit(result.problems.length ? 1 : 0);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
