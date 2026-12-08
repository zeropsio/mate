#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalConsole:off -- Repository gate over source and Git.
import { OWNER_MAP, type OwnerRow } from "@t3tools/oxlint-plugin-t3code/ownerMap";
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import { parseSync, Visitor, type Node, type Program } from "oxc-parser";
import { LanguageVariant, SyntaxKind } from "typescript/unstable/ast";
import { createScanner } from "typescript/unstable/ast/scanner";
import { ownerMapBaseline } from "./gate-input-scopes.ts";
import { ratchetBase } from "./lib/github-ratchet.ts";

const sourcePath = /^(?:apps\/web\/src|packages\/[^/]+\/src)\/.+\.[cm]?[jt]sx?$/u;
// TanStack's file router requires every route module to export its route as `Route`; files
// starting with `-` beside them are ordinary modules the router ignores.
const fileRoutePath = /^apps\/web\/src\/routes\/(?!-)[^/]+\.tsx?$/u;
const cloneTokens = 150;
const rollingBase = 16_777_619;

const findingKinds = ["exports", "clones"] as const;
type FindingKind = (typeof findingKinds)[number];
type Baseline = Readonly<Record<FindingKind, Readonly<Record<string, number>>>>;

interface Finding {
  readonly count: number;
  readonly location: string;
  readonly detail: string;
}

interface Inspection {
  readonly mapProblems: ReadonlyArray<string>;
  readonly exports: ReadonlyMap<string, Finding>;
  readonly clones: ReadonlyMap<string, Finding>;
}

function moduleNames(parsed: ReturnType<typeof parseSync>) {
  const declarations = parsed.program.body.map((statement) =>
    statement.type === "ExportNamedDeclaration" ? statement.declaration : statement,
  );
  const overloads = new Set(
    declarations.flatMap((declaration) =>
      declaration?.type === "TSDeclareFunction" && !declaration.declare && declaration.id
        ? [declaration.id.start]
        : [],
    ),
  );
  const names = new Set<string>();
  for (const { entries } of parsed.module.staticExports)
    for (const entry of entries)
      if (
        entry.moduleRequest === null &&
        entry.exportName.name !== null &&
        entry.exportName.name !== "default" &&
        !overloads.has(entry.localName.start ?? -1)
      )
        names.add(entry.exportName.name);

  const answers = new Set(names);
  for (const declaration of declarations) {
    if (declaration?.type !== "TSInterfaceDeclaration" || !names.has(declaration.id.name)) continue;
    for (const member of declaration.body.body)
      if (
        (member.type === "TSPropertySignature" || member.type === "TSMethodSignature") &&
        !member.computed &&
        member.key.type === "Identifier"
      )
        answers.add(`${declaration.id.name}.${member.key.name}`);
  }
  return { names, answers };
}

type Token = string | number;

interface TokenFile {
  readonly path: string;
  readonly source: string;
  readonly values: ReadonlyArray<number>;
  readonly offsets: ReadonlyArray<number>;
}

function tokenize(
  path: string,
  source: string,
  program: Program,
  imports: ReadonlyArray<{ start: number; end: number }>,
  intern: (token: Token) => number,
): TokenFile {
  const ranges: Array<{ start: number; end: number; token?: Token }> = [...imports];
  const propertyNames = new Map<number, string>();
  const isDesignStates = /^apps\/web\/src\/design\/[^/]+\.states\.ts$/u.test(path);
  const preserve = (key: Node) => {
    if (key.type === "Identifier" || key.type === "PrivateIdentifier")
      propertyNames.set(key.start, key.name);
    if (key.type === "Literal" && (typeof key.value === "string" || typeof key.value === "number"))
      propertyNames.set(key.start, String(key.value));
  };
  const preserveKey = ({ computed, key }: { computed: boolean; key: Node }) => {
    if (!computed) preserve(key);
  };
  new Visitor({
    Property(node) {
      preserveKey(node);
      const { key, value } = node;
      // The design harness requires literal rows with the same shape. Their ids name distinct states.
      if (
        isDesignStates &&
        !node.computed &&
        key.type === "Identifier" &&
        key.name === "id" &&
        value.type === "Literal" &&
        typeof value.value === "string"
      ) {
        ranges.push({ start: value.start, end: value.end, token: `state id ${value.value}` });
      }
    },
    PropertyDefinition: preserveKey,
    MethodDefinition: preserveKey,
    TSPropertySignature: preserveKey,
    TSMethodSignature: preserveKey,
    MemberExpression(node) {
      if (!node.computed || node.property.type === "Literal") preserve(node.property);
    },
    // These spans need their parser's lexical context, even when they contain apparent comments.
    TemplateElement({ start, end, tail }) {
      ranges.push({ start, end, token: tail ? "template end" : "template interpolation" });
    },
    JSXText({ start, end }) {
      ranges.push({ start, end, token: "JSX text" });
    },
    JSXAttribute({ value }) {
      if (value?.type === "Literal")
        ranges.push({ start: value.start, end: value.end, token: SyntaxKind.StringLiteral });
    },
    Literal(node) {
      if ("regex" in node)
        ranges.push({ start: node.start, end: node.end, token: "regular expression" });
    },
  }).visit(program);

  const scanner = createScanner(
    true,
    path.endsWith("x") ? LanguageVariant.JSX : LanguageVariant.Standard,
  );
  const values: number[] = [];
  const offsets: number[] = [];
  const append = (token: Token, offset: number) => {
    values.push(intern(token));
    offsets.push(offset);
  };
  let start = 0;
  const scanTo = (end: number) => {
    scanner.setText(source, start, end - start);
    for (let kind = scanner.scan(); kind !== SyntaxKind.EndOfFile; kind = scanner.scan()) {
      const offset = scanner.getTokenStart();
      const property = propertyNames.get(offset);
      append(property === undefined ? kind : `property ${property}`, offset);
    }
  };
  for (const range of ranges.sort((left, right) => left.start - right.start)) {
    scanTo(range.start);
    if (range.token !== undefined) append(range.token, range.start);
    start = range.end;
  }
  scanTo(source.length);
  return { path, source, values, offsets };
}

interface Window {
  readonly file: TokenFile;
  readonly start: number;
}

interface Match extends Window {
  count: number;
  other?: Window;
  collision?: Match;
}

function sameWindow(match: Window, file: TokenFile, start: number): boolean {
  for (let offset = 0; offset < cloneTokens; offset += 1)
    if (match.file.values[match.start + offset] !== file.values[start + offset]) return false;
  return true;
}

function cloneFindings(files: ReadonlyArray<TokenFile>, alphabet: ReadonlyArray<Token>) {
  const index = new Map<number, Match>();
  let leadingFactor = 1;
  for (let position = 1; position < cloneTokens; position += 1)
    leadingFactor = Math.imul(leadingFactor, rollingBase);
  const repeated: Match[] = [];
  for (const file of files) {
    let hash = 0;
    for (let end = 0; end < file.values.length; end += 1) {
      const start = end + 1 - cloneTokens;
      const leading = file.values[start - 1] ?? 0;
      hash =
        (Math.imul(hash - Math.imul(leading, leadingFactor), rollingBase) + file.values[end]!) | 0;
      if (start < 0) continue;

      const first = index.get(hash);
      let match = first;
      while (match !== undefined && !sameWindow(match, file, start)) match = match.collision;
      if (match === undefined) {
        index.set(hash, { file, start, count: 1, ...(first && { collision: first }) });
      } else {
        match.count += 1;
        if (match.file !== file) {
          if (match.other === undefined) repeated.push(match);
          match.other = { file, start };
        }
      }
    }
  }

  const location = ({ file, start }: Window) =>
    `${file.path}:${file.source.slice(0, file.offsets[start]).split("\n").length}`;
  const findings = new Map<string, Finding>();
  for (const match of repeated) {
    if (match.other === undefined) continue;
    const tokens = match.file.values.slice(match.start, match.start + cloneTokens).map((id) => {
      const token = alphabet[id]!;
      return typeof token === "number" ? SyntaxKind[token] : token;
    });
    // The rolling index only finds candidates. Exact comparison establishes a match, and the
    // normalized tokens, independent of paths and the scan order, identify its allowance.
    const key = NodeCrypto.createHash("sha256").update(JSON.stringify(tokens)).digest("base64url");
    const detail = `Cross-file clone of at least ${cloneTokens} tokens at ${location(match)} and ${location(match.other)}`;
    findings.set(key, {
      count: match.count,
      location: `${match.file.path} ↔ ${match.other.file.path}`,
      detail,
    });
  }
  return findings;
}

export function inspectOwnerMap(
  rows: ReadonlyArray<OwnerRow>,
  sources: ReadonlyMap<string, string>,
  imported: ReadonlyArray<string>,
): Inspection {
  const owners = new Set(rows.flatMap((row) => row.owner));
  const answersByPath = new Map<string, ReadonlySet<string>>();
  const pathsByName = new Map<string, string[]>();
  const mapProblems: string[] = [];
  const tokenFiles: TokenFile[] = [];
  const alphabet: Token[] = [];
  const tokenIds = new Map<Token, number>();
  const intern = (token: Token) => {
    const id = tokenIds.get(token) ?? alphabet.length;
    if (id === alphabet.length) {
      alphabet.push(token);
      tokenIds.set(token, id);
    }
    return id;
  };
  for (const [path, source] of sources) {
    const scanned = sourcePath.test(path) && !imported.some((zone) => path.startsWith(`${zone}/`));
    if (!scanned && !owners.has(path)) continue;
    const parsed = parseSync(path, source);
    if (parsed.errors.length) {
      mapProblems.push(`${path}: ${parsed.errors[0]!.message}`);
      continue;
    }
    const { names, answers } = moduleNames(parsed);
    if (owners.has(path)) answersByPath.set(path, answers);
    if (!scanned) continue;
    for (const name of names) {
      if (name === "Route" && fileRoutePath.test(path)) continue;
      const paths = pathsByName.get(name);
      if (paths) paths.push(path);
      else pathsByName.set(name, [path]);
    }
    tokenFiles.push(tokenize(path, source, parsed.program, parsed.module.staticImports, intern));
  }

  const sharedOwners = new Map<string, ReadonlyArray<string>>();
  // The lint rule finds an input by its field or family name: one row and one reader per name.
  const inputRows = new Map<string, string>();
  for (const row of rows) {
    const { reader, families = [], fields = [] } = row.inputs ?? { reader: row.owner[0] };
    if (!row.owner.includes(reader))
      mapProblems.push(`${row.concept}: input reader ${reader} is not one of its owners`);
    for (const input of [...families, ...fields]) {
      const name = input.slice(input.lastIndexOf(".") + 1);
      const claimed = inputRows.get(name);
      if (claimed !== undefined)
        mapProblems.push(`${row.concept}: input ${input} is already read by ${claimed}`);
      else inputRows.set(name, row.concept);
    }
    const provided = new Set<string>();
    let missingOwner = false;
    for (const path of row.owner) {
      const exports = answersByPath.get(path);
      if (exports === undefined) {
        if (!sources.has(path)) mapProblems.push(`${row.concept}: missing owner ${path}`);
        missingOwner = true;
      }
      for (const name of exports ?? []) provided.add(name);
    }
    for (const name of [...row.answer, ...row.derive]) {
      if (!missingOwner && !provided.has(name))
        mapProblems.push(
          `${row.concept}: ${name} is missing from exports of ${row.owner.join(", ")}`,
        );
      if (row.owner.length > 1) sharedOwners.set(name, row.owner);
    }
  }

  const exports = new Map<string, Finding>();
  for (const [name, paths] of pathsByName) {
    const shared = sharedOwners.get(name);
    const firstOwner = paths.find((path) => shared?.includes(path));
    const definitions = paths.filter((path) => path === firstOwner || !shared?.includes(path));
    if (definitions.length > 1)
      exports.set(name, {
        count: definitions.length,
        location: name,
        detail: `Duplicate export ${name} in ${definitions.join(", ")}`,
      });
  }
  return { mapProblems, exports, clones: cloneFindings(tokenFiles, alphabet) };
}

export function baselineOf(inspection: Inspection): Baseline {
  const counts = (kind: FindingKind) =>
    Object.fromEntries(
      [...inspection[kind].keys()].sort().map((key) => [key, inspection[kind].get(key)!.count]),
    );
  return { exports: counts("exports"), clones: counts("clones") };
}

function countFor(entries: Baseline[FindingKind], key: string): number {
  return Object.hasOwn(entries, key) ? entries[key]! : 0;
}

export function checkOwnerMap(
  inspection: Inspection,
  baseline: Baseline,
  previous: Baseline,
): ReadonlyArray<string> {
  const problems = [...inspection.mapProblems];
  for (const kind of findingKinds) {
    const additions: string[] = [];
    let stale = 0;
    for (const [key, limit] of Object.entries(baseline[kind])) {
      if (limit > countFor(previous[kind], key)) additions.push(key);
      if (limit > (inspection[kind].get(key)?.count ?? 0)) stale += 1;
    }
    if (additions.length)
      problems.push(
        `Owner map ${kind} baseline grew by ${additions.length} entries, including ${additions[0]}.`,
      );
    if (stale)
      problems.push(
        `Remove ${stale} unused allowances from the owner map ${kind} baseline. List current findings with --print-baseline.`,
      );

    const newLocations = new Map<string, string>();
    for (const [key, finding] of inspection[kind]) {
      if (finding.count > countFor(baseline[kind], key))
        newLocations.set(finding.location, finding.detail);
    }
    problems.push(...newLocations.values());
  }
  return problems;
}

function decodeBaseline(raw: string): Baseline {
  const value = JSON.parse(raw) as Partial<Baseline> | null;
  for (const kind of findingKinds) {
    const counts = value?.[kind];
    if (
      typeof counts !== "object" ||
      counts === null ||
      Array.isArray(counts) ||
      Object.values(counts).some((count) => !Number.isSafeInteger(count) || count < 2)
    )
      throw new Error(`Invalid owner map ${kind} baseline`);
  }
  return value as Baseline;
}

function run(root: string, args: ReadonlyArray<string>): number {
  const print = args.length === 1 && args[0] === "--print-baseline";
  if (!print && args.length !== 0 && !(args.length === 2 && args[0] === "--base"))
    throw new Error("Usage: node scripts/check-owner-map.ts [--base <ref> | --print-baseline]");
  const git = (...arguments_: string[]) =>
    NodeChildProcess.execFileSync("git", arguments_, {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 8 * 1024 * 1024,
    });
  const read = (path: string) => NodeFS.readFileSync(NodePath.join(root, path), "utf8");
  const imported = Object.keys((JSON.parse(read("imported.lock")) as { paths: object }).paths);
  const paths = new Set(
    git(
      "ls-files",
      "-z",
      "--cached",
      "--others",
      "--exclude-standard",
      "--",
      "apps/web/src",
      "packages",
    )
      .split("\0")
      .filter(
        (path) => sourcePath.test(path) && !imported.some((zone) => path.startsWith(`${zone}/`)),
      ),
  );
  for (const row of OWNER_MAP) for (const path of row.owner) paths.add(path);
  const sources = new Map<string, string>();
  for (const path of [...paths].sort())
    if (NodeFS.existsSync(NodePath.join(root, path))) sources.set(path, read(path));
  const inspection = inspectOwnerMap(OWNER_MAP, sources, imported);
  if (print) {
    if (inspection.mapProblems.length) {
      console.error(inspection.mapProblems.join("\n"));
      return 1;
    }
    console.log(JSON.stringify(baselineOf(inspection), null, 2));
    return 0;
  }

  let revision = ratchetBase(root, args[1] ?? "origin/main");
  if (!git("ls-tree", "--name-only", revision, "--", ownerMapBaseline).trim()) {
    // A branch introducing the guard compares with its first committed seed until it lands.
    revision = git(
      "log",
      "--reverse",
      "--format=%H",
      "--diff-filter=A",
      `${revision}..HEAD`,
      "--",
      ownerMapBaseline,
    )
      .trim()
      .split("\n")[0]!;
    if (!revision) throw new Error("Owner map has no committed baseline");
  }
  const problems = checkOwnerMap(
    inspection,
    decodeBaseline(read(ownerMapBaseline)),
    decodeBaseline(git("show", `${revision}:${ownerMapBaseline}`)),
  );
  if (problems.length) {
    console.error(problems.join("\n"));
    return 1;
  }
  console.log(
    `Owner map: ${OWNER_MAP.length} concepts, ${inspection.exports.size} duplicate names, ${inspection.clones.size} repeated token windows.`,
  );
  return 0;
}

if (import.meta.main) {
  const root = NodePath.resolve(NodePath.dirname(NodeURL.fileURLToPath(import.meta.url)), "..");
  process.exitCode = run(root, process.argv.slice(2));
}
