#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalConsole:off -- Repository gate over source and Git.
import {
  FREE_NAMES,
  OBJECTS,
  OWNER_MAP,
  type FreeName,
  type ObjectRow,
  type OwnerRow,
} from "@t3tools/oxlint-plugin-t3code/ownerMap";
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import { parseSync, Visitor, type Node, type ParserOptions, type Program } from "oxc-parser";
import { LanguageVariant, SyntaxKind } from "typescript/unstable/ast";
import { createScanner } from "typescript/unstable/ast/scanner";
import { ownerMapBaseline } from "./gate-input-scopes.ts";
import { ratchetBase, ratchetGrowth } from "./lib/github-ratchet.ts";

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

type Parsed = Pick<ReturnType<typeof parseSync>, "program" | "module" | "errors">;
const parses = new Map<string, { readonly source: string; readonly parsed: Parsed }>();
/** One parse per source for both findings, through Oxc's binary transfer, each part read once. */
// Raw transfer saves about a third of the stage's time; oxc-parser reads the option at runtime,
// but its option types do not list it.
const rawTransfer = { experimentalRawTransfer: true } as ParserOptions;
function parse(path: string, source: string): Parsed {
  const known = parses.get(path);
  if (known?.source === source) return known.parsed;
  const result = parseSync(path, source, rawTransfer);
  const parsed = { program: result.program, module: result.module, errors: result.errors };
  parses.set(path, { source, parsed });
  return parsed;
}

function moduleNames(parsed: Parsed) {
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
    const parsed = parse(path, source);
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

// Raw reads. A raw name is an export a surface could derive an answer from: one of a wire module,
// one of the account store's outside the objects' doors and its operations, and one of any module whose imports reach
// either, except a component it renders and the free names the object table lists. Its count is
// its uses in UI files, and the count may only fall.

export const rawReadsLedger = "oxlint-plugin-t3code/exceptions/raw-reads.json";
const rawSourcePath = /^(?:apps\/(?:web|mobile)\/src|packages\/[^/]+\/src)\/.+\.[cm]?[jt]sx?$/u;
const rawFixturePath =
  /(?:^|\/)(?:design|__tests__|__fixtures__|testing)\/|\.(?:test|spec|bench|scenario)\.[cm]?[jt]sx?$|\.d\.ts$/u;
const wirePath = /^packages\/(?:shared|contracts)\/src\//u;
// The operations under the store are verbs: they run a write and return no reading.
const storePath = /^packages\/client-runtime\/src\/data\/(?!operations\/)/u;
const componentName = /^[A-Z][a-z0-9]/u;
const componentWrappers = new Set(["memo", "forwardRef", "lazy"]);

/** A workspace package's public entries: its directory and each subpath's file, `*` matching a path. */
export interface PackageEntries {
  readonly directory: string;
  readonly exports: Readonly<Record<string, string>>;
}

interface ImportBinding {
  readonly target: string | undefined;
  /** The imported name; `null` for a namespace. */
  readonly name: string | null;
  readonly local: string;
}

interface BindingFacts {
  /** A component this module renders: free to render whatever it reads. */
  readonly component: boolean;
  /** The imported locals and top-level names its declaration references. */
  readonly names: ReadonlySet<string>;
  /** The members it reads of namespace imports, as `[namespace, member]`. */
  readonly members: ReadonlyArray<readonly [string, string]>;
}

interface ModuleFacts {
  readonly program: Program;
  readonly imports: ReadonlyMap<string, ImportBinding>;
  /** Each name the module exports from its own declarations, with its local binding. */
  readonly own: ReadonlyMap<string, string>;
  readonly forwards: ReadonlyMap<string, { readonly target: string | undefined; name: string }>;
  readonly stars: ReadonlyArray<string>;
  readonly bindings: ReadonlyMap<string, BindingFacts>;
  readonly jsx: boolean;
  readonly wire: boolean;
}

interface AstNode {
  readonly type: string;
  readonly start: number;
  readonly [key: string]: unknown;
}

const isNode = (value: unknown): value is AstNode =>
  typeof value === "object" && value !== null && typeof (value as AstNode).type === "string";

function walk(
  node: AstNode,
  visit: (node: AstNode, parent: AstNode | null, key: string) => boolean,
) {
  const stack: Array<[AstNode, AstNode | null, string]> = [[node, null, ""]];
  while (stack.length > 0) {
    const [current, parent, key] = stack.pop()!;
    if (!visit(current, parent, key)) continue;
    for (const field of Object.keys(current)) {
      if (field === "type" || field === "start" || field === "end") continue;
      const child = current[field];
      if (Array.isArray(child)) {
        for (const item of child) if (isNode(item)) stack.push([item, current, field]);
      } else if (isNode(child)) stack.push([child, current, field]);
    }
  }
}

/** Every reference under a node: a name read, or a member read of a name (`name.member`). */
function eachReference(
  root: AstNode,
  onName: (name: string, start: number) => void,
  onMember: (object: string, member: string) => void,
) {
  walk(root, (node, parent, key) => {
    if (node.type === "ImportDeclaration") return false;
    if (
      (node.type === "MemberExpression" && node.computed !== true) ||
      node.type === "TSQualifiedName" ||
      node.type === "JSXMemberExpression"
    ) {
      const [object, property] =
        node.type === "TSQualifiedName"
          ? [node.left as AstNode, node.right as AstNode]
          : [node.object as AstNode, node.property as AstNode];
      if (
        (object.type === "Identifier" || object.type === "JSXIdentifier") &&
        (property.type === "Identifier" || property.type === "JSXIdentifier")
      )
        onMember(object.name as string, property.name as string);
      return true;
    }
    if ((node.type !== "Identifier" && node.type !== "JSXIdentifier") || parent === null)
      return true;
    const computed = parent.computed === true;
    const declaration =
      key === "id" ||
      ((parent.type === "MemberExpression" || parent.type === "JSXMemberExpression") &&
        key === "property" &&
        !computed) ||
      (parent.type === "TSQualifiedName" && key === "right") ||
      (key === "key" && !computed && parent.shorthand !== true) ||
      (parent.type === "ExportSpecifier" && key === "exported") ||
      key === "label" ||
      parent.type === "JSXAttribute" ||
      parent.type === "JSXClosingElement";
    if (!declaration) onName(node.name as string, node.start);
    return true;
  });
}

/** Whether a module declares a schema: it imports Effect's `Schema` and exports a value made with it. */
function declaresSchema(parsed: Parsed, source: string): boolean {
  const schema = parsed.module.staticImports.some(({ moduleRequest, entries }) =>
    entries.some(
      ({ importName, isType }) =>
        !isType &&
        ((moduleRequest.value === "effect/Schema" && importName.kind !== "Default") ||
          (moduleRequest.value === "effect" && importName.name === "Schema")),
    ),
  );
  return (
    schema &&
    parsed.program.body.some(
      (statement) =>
        statement.type === "ExportNamedDeclaration" &&
        statement.declaration?.type === "VariableDeclaration" &&
        statement.declaration.declarations.some(
          ({ init }) => init !== null && /\bSchema\./u.test(source.slice(init.start, init.end)),
        ),
    )
  );
}

function bindingNames(pattern: AstNode, names: string[] = []): string[] {
  walk(pattern, (node, parent, key) => {
    // A binding's type annotation names the types it holds, not bindings it declares.
    if (key === "typeAnnotation") return false;
    if (node.type === "Identifier" && !(key === "key" && parent?.shorthand !== true))
      names.push(node.name as string);
    return node.type !== "AssignmentPattern" || key !== "right";
  });
  return names;
}

/** Each top-level declaration's names and what it references. */
function bindingsOf(program: Program, jsx: boolean): ReadonlyMap<string, BindingFacts> {
  const bindings = new Map<
    string,
    { component: boolean; names: Set<string>; members: Array<readonly [string, string]> }
  >();
  const declare = (name: string, node: AstNode, component: boolean) => {
    const facts = bindings.get(name) ?? { component: false, names: new Set(), members: [] };
    facts.component ||= jsx && component && componentName.test(name);
    eachReference(
      node,
      (reference) => {
        if (reference !== name) facts.names.add(reference);
      },
      (object, member) => facts.members.push([object, member]),
    );
    bindings.set(name, facts);
  };
  for (const statement of program.body as unknown as ReadonlyArray<AstNode>) {
    const declaration =
      statement.type === "ExportNamedDeclaration"
        ? (statement.declaration as AstNode | null)
        : statement;
    if (declaration === null) continue;
    const id = declaration.id as AstNode | null | undefined;
    switch (declaration.type) {
      case "FunctionDeclaration":
      case "TSDeclareFunction":
        if (id) declare(id.name as string, declaration, true);
        break;
      case "ClassDeclaration":
      case "TSInterfaceDeclaration":
      case "TSTypeAliasDeclaration":
      case "TSEnumDeclaration":
        if (id) declare(id.name as string, declaration, false);
        break;
      case "VariableDeclaration":
        for (const declarator of declaration.declarations as ReadonlyArray<AstNode>) {
          const init = declarator.init as AstNode | null;
          const callee =
            init?.type === "CallExpression"
              ? (init.callee as AstNode).type === "MemberExpression"
                ? ((init.callee as AstNode).property as AstNode)
                : (init.callee as AstNode)
              : undefined;
          const component =
            init?.type === "ArrowFunctionExpression" ||
            init?.type === "FunctionExpression" ||
            (callee?.type === "Identifier" && componentWrappers.has(callee.name as string));
          for (const name of bindingNames(declarator.id as AstNode))
            declare(name, declarator, component);
        }
        break;
    }
  }
  return bindings;
}

/** Resolves an import request to a source path: relative, the web's `~/`, or a workspace entry. */
export function makeResolver(
  has: (path: string) => boolean,
  packages: ReadonlyMap<string, PackageEntries>,
): (from: string, request: string) => string | undefined {
  const file = (path: string) =>
    [
      path,
      ...[".ts", ".tsx", ".js", ".jsx"].map((extension) => path + extension),
      ...[".ts", ".tsx"].map((extension) => `${path}/index${extension}`),
      path.replace(/\.[cm]?js$/u, ".ts"),
    ].find(has);
  return (from, request) => {
    if (request.startsWith("."))
      return file(
        NodePath.posix.normalize(NodePath.posix.join(NodePath.posix.dirname(from), request)),
      );
    if (request.startsWith("~/") && from.startsWith("apps/web/"))
      return file(`apps/web/src/${request.slice(2)}`);
    for (const [name, entries] of packages) {
      if (request !== name && !request.startsWith(`${name}/`)) continue;
      const subpath = request === name ? "." : `.${request.slice(name.length)}`;
      for (const [pattern, target] of Object.entries(entries.exports)) {
        const star = pattern.indexOf("*");
        const matched =
          star < 0
            ? pattern === subpath
              ? ""
              : undefined
            : subpath.startsWith(pattern.slice(0, star)) &&
                subpath.endsWith(pattern.slice(star + 1))
              ? subpath.slice(star, subpath.length - (pattern.length - star - 1))
              : undefined;
        if (matched === undefined) continue;
        return file(NodePath.posix.join(entries.directory, target.replace("*", matched)));
      }
    }
    return undefined;
  };
}

export interface RawReads {
  readonly problems: ReadonlyArray<string>;
  /** Each raw name's uses in UI files. */
  readonly counts: ReadonlyMap<string, number>;
  /** Where each raw name is used: its uses per UI file. */
  readonly uses: ReadonlyMap<string, ReadonlyMap<string, number>>;
  /**
   * Each object's raw reads: the uses in UI files of each raw name defined in its directory beside
   * its door. A wave is cut when its object's sum is zero: its owner modules live in the directory
   * and a surface reads them only through the door.
   */
  readonly objects: ReadonlyMap<string, ReadonlyMap<string, number>>;
  readonly wireModules: ReadonlyArray<string>;
}

type Origin = { readonly path: string; readonly name: string };

export function inspectRawReads(
  objects: ReadonlyArray<ObjectRow>,
  free: ReadonlyArray<FreeName>,
  sources: ReadonlyMap<string, string>,
  resolve: (from: string, request: string) => string | undefined,
  owners: ReadonlyArray<Pick<OwnerRow, "owner" | "answer">>,
): RawReads {
  const problems: string[] = [];
  const doors = new Set(objects.map(({ directory }) => `${directory}/index.ts`));
  // A declared owner reads its inputs and hands out answers: its answers are no raw names, and
  // its own files are no UI files.
  const ownerAnswers = new Map<string, Set<string>>();
  for (const { owner, answer } of owners)
    for (const path of owner)
      ownerAnswers.set(path, new Set([...(ownerAnswers.get(path) ?? []), ...answer]));
  const freeNames = new Map<string, Set<string>>();
  for (const { module, names } of free)
    freeNames.set(module, new Set([...(freeNames.get(module) ?? []), ...names]));
  const modules = new Map<string, ModuleFacts>();
  for (const [path, source] of sources) {
    if (!rawSourcePath.test(path) || rawFixturePath.test(path)) continue;
    const parsed = parse(path, source);
    if (parsed.errors.length) {
      problems.push(`${path}: ${parsed.errors[0]!.message}`);
      continue;
    }
    const program = parsed.program;
    const imports = new Map<string, ImportBinding>();
    for (const { moduleRequest, entries } of parsed.module.staticImports) {
      const target = resolve(path, moduleRequest.value);
      for (const { importName, localName } of entries)
        if (importName.kind !== "Default")
          imports.set(localName.value, {
            target,
            name: importName.name ?? null,
            local: localName.value,
          });
    }
    const own = new Map<string, string>();
    const forwards = new Map<string, { target: string | undefined; name: string }>();
    const stars: string[] = [];
    for (const { entries } of parsed.module.staticExports)
      for (const { moduleRequest, importName, exportName, localName } of entries) {
        const target = moduleRequest === null ? undefined : resolve(path, moduleRequest.value);
        if (moduleRequest !== null && importName.kind === "AllButDefault") {
          if (target !== undefined) stars.push(target);
        } else if (exportName.name === null || exportName.name === "default") continue;
        else if (moduleRequest !== null && importName.name !== null)
          forwards.set(exportName.name, { target, name: importName.name });
        else if (localName.name !== null) {
          const imported = imports.get(localName.name);
          if (imported?.name != null)
            forwards.set(exportName.name, { target: imported.target, name: imported.name });
          else own.set(exportName.name, localName.name);
        }
      }
    let jsx = false;
    if (/\.[jt]sx$/u.test(path))
      walk(program as unknown as AstNode, (node) => {
        if (node.type === "JSXElement" || node.type === "JSXFragment") jsx = true;
        return !jsx;
      });
    const wire = wirePath.test(path) && declaresSchema(parsed, source);
    const store = storePath.test(path) && !doors.has(path);
    modules.set(path, {
      program,
      imports,
      own,
      forwards,
      stars,
      bindings: wire || store ? new Map() : bindingsOf(program, jsx),
      jsx,
      wire,
    });
  }
  for (const { module, names } of free)
    for (const name of names)
      if (!modules.get(module)?.own.has(name))
        problems.push(`Free name ${name} is not an export of ${module}`);

  const source = (path: string) =>
    !doors.has(path) && (modules.get(path)?.wire === true || storePath.test(path));
  const origins = new Map<string, Origin | null>();
  const originOf = (path: string, name: string, seen = new Set<string>()): Origin | null => {
    const key = `${path}#${name}`;
    const known = origins.get(key);
    if (known !== undefined) return known;
    if (seen.has(key)) return null;
    seen.add(key);
    const facts = modules.get(path);
    let origin: Origin | null = null;
    if (facts?.own.has(name)) origin = { path, name };
    else if (facts?.forwards.has(name)) {
      const { target, name: imported } = facts.forwards.get(name)!;
      origin = target === undefined ? null : originOf(target, imported, seen);
    } else
      for (const star of facts?.stars ?? []) {
        origin = originOf(star, name, seen);
        if (origin !== null) break;
      }
    origins.set(key, origin);
    return origin;
  };
  const rawBindings = new Map<string, boolean>();
  const rawImport = ({ target, name }: ImportBinding): boolean => {
    if (target === undefined) return false;
    if (name === null) return source(target);
    const origin = originOf(target, name);
    return origin !== null && isRaw(origin);
  };
  const rawBinding = (path: string, local: string): boolean => {
    const key = `${path}#${local}`;
    const known = rawBindings.get(key);
    if (known !== undefined) return known;
    rawBindings.set(key, false);
    const facts = modules.get(path)!;
    const binding = facts.bindings.get(local);
    const member = ([object, name]: readonly [string, string]) => {
      const imported = facts.imports.get(object);
      if (imported?.name !== null || imported.target === undefined) return false;
      const origin = originOf(imported.target, name);
      return origin !== null && isRaw(origin);
    };
    const raw =
      binding !== undefined &&
      ([...binding.names].some((name) => {
        const imported = facts.imports.get(name);
        return imported === undefined
          ? facts.bindings.has(name) && rawBinding(path, name)
          : rawImport(imported);
      }) ||
        binding.members.some(member));
    rawBindings.set(key, raw);
    return raw;
  };
  function isRaw({ path, name }: Origin): boolean {
    if (doors.has(path) || freeNames.get(path)?.has(name) === true) return false;
    if (ownerAnswers.get(path)?.has(name) === true) return false;
    const facts = modules.get(path);
    if (facts === undefined) return false;
    if (source(path)) return true;
    const local = facts.own.get(name);
    if (local === undefined || facts.bindings.get(local)?.component === true) return false;
    return rawBinding(path, local);
  }

  const objectsOf = ({ path }: Origin) =>
    objects.filter(({ directory }) => path.startsWith(`${directory}/`)).map(({ object }) => object);
  const objectUses = new Map(objects.map(({ object }) => [object, new Map<string, number>()]));
  const uses = new Map<string, Map<string, number>>();
  const count = (origin: Origin, path: string) => {
    const files = uses.get(origin.name) ?? new Map<string, number>();
    files.set(path, (files.get(path) ?? 0) + 1);
    uses.set(origin.name, files);
    for (const object of objectsOf(origin)) {
      const names = objectUses.get(object)!;
      names.set(origin.name, (names.get(origin.name) ?? 0) + 1);
    }
  };
  for (const [path, facts] of modules) {
    const ui =
      facts.jsx ||
      (path.startsWith("apps/web/src/") && !/^apps\/web\/src\/(?:zerops|state)\//u.test(path)) ||
      path.startsWith("apps/mobile/src/");
    if (!ui || ownerAnswers.has(path)) continue;
    const locals = new Map<string, Origin>();
    const namespaces = new Map<string, string>();
    for (const binding of facts.imports.values()) {
      if (binding.target === undefined) continue;
      if (binding.name === null) namespaces.set(binding.local, binding.target);
      else {
        const origin = originOf(binding.target, binding.name);
        if (origin !== null && isRaw(origin)) locals.set(binding.local, origin);
      }
    }
    if (locals.size === 0 && namespaces.size === 0) continue;
    const counted = new Set<number>();
    eachReference(
      facts.program as unknown as AstNode,
      (name, start) => {
        const raw = locals.get(name);
        if (raw === undefined || counted.has(start)) return;
        counted.add(start);
        count(raw, path);
      },
      (object, member) => {
        const target = namespaces.get(object);
        const origin = target === undefined ? null : originOf(target, member);
        if (origin !== null && isRaw(origin)) count(origin, path);
      },
    );
  }
  const counts = new Map(
    [...uses]
      .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
      .map(([name, files]) => [name, [...files.values()].reduce((sum, each) => sum + each, 0)]),
  );
  const wireModules = [...modules].filter(([, facts]) => facts.wire).map(([path]) => path);
  return { problems, counts, uses, objects: objectUses, wireModules };
}

const typeDeclarations = new Set(["TSInterfaceDeclaration", "TSTypeAliasDeclaration"]);

/** A door exports only projections (a const typed `Projection<…>`) and interfaces and types. */
export function checkDoors(
  objects: ReadonlyArray<ObjectRow>,
  sources: ReadonlyMap<string, string>,
): ReadonlyArray<string> {
  const problems: string[] = [];
  for (const { directory } of objects) {
    const door = `${directory}/index.ts`;
    const source = sources.get(door);
    if (source === undefined) continue;
    const refuse = (name: string) =>
      problems.push(
        `${door} exports ${name}, neither a projection nor an interface: a door exports only those.`,
      );
    for (const statement of parse(door, source).program.body as unknown as ReadonlyArray<AstNode>) {
      if (statement.type === "ExportDefaultDeclaration") refuse("default");
      if (statement.type === "ExportAllDeclaration" && statement.exportKind !== "type") refuse("*");
      if (statement.type !== "ExportNamedDeclaration" || statement.exportKind === "type") continue;
      const declaration = statement.declaration as AstNode | null;
      if (declaration === null) {
        for (const specifier of statement.specifiers as ReadonlyArray<AstNode>)
          if (specifier.exportKind !== "type")
            refuse(((specifier.exported as AstNode).name as string) ?? "a name");
        continue;
      }
      if (typeDeclarations.has(declaration.type)) continue;
      if (declaration.type !== "VariableDeclaration") {
        refuse(
          ((declaration.id as AstNode | null)?.name as string | undefined) ?? declaration.type,
        );
        continue;
      }
      for (const declarator of declaration.declarations as ReadonlyArray<AstNode>) {
        const id = declarator.id as AstNode;
        const annotation = (id.typeAnnotation as AstNode | null)?.typeAnnotation as
          | AstNode
          | undefined;
        const typeName =
          annotation?.type === "TSTypeReference" ? (annotation.typeName as AstNode) : undefined;
        if (typeName?.type !== "Identifier" || typeName.name !== "Projection")
          refuse((id.name as string | undefined) ?? "a binding");
      }
    }
  }
  return problems;
}

/** The refusals: a count above the base's, a name the base does not hold, a ledger out of date. */
export function checkRawReads(
  reads: RawReads,
  base: Readonly<Record<string, number>>,
  ledger: Readonly<Record<string, number>>,
): ReadonlyArray<string> {
  const problems = [...reads.problems];
  for (const [name, total] of reads.counts) {
    const allowed = Object.hasOwn(base, name) ? base[name]! : undefined;
    if (allowed !== undefined && total <= allowed) continue;
    const where = [...reads.uses.get(name)!]
      .map(([path, uses]) => `${path} ${String(uses)}`)
      .join(", ");
    problems.push(
      allowed === undefined
        ? `Raw name ${name} is new in UI files (${where}): read its answer from its object's door.`
        : `Raw name ${name} has ${String(total)} uses in UI files, the base ${String(allowed)} (${where}): read its answer from its object's door.`,
    );
  }
  const exact =
    Object.keys(ledger).length === reads.counts.size &&
    [...reads.counts].every(([name, total]) => ledger[name] === total);
  if (!exact)
    problems.push(`${rawReadsLedger} does not hold the current counts; rewritten, commit it.`);
  return problems;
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

/**
 * The baseline without the allowances the tree no longer uses, the gate's autofix: each limit falls
 * to the tree's count (`current`), one under 2 goes, and none is added or raised.
 */
export function prunedBaseline(baseline: Baseline, current: Baseline): Baseline {
  const prune = (kind: FindingKind) =>
    Object.fromEntries(
      Object.entries(baseline[kind]).flatMap(([key, limit]) => {
        const count = Math.min(limit, countFor(current[kind], key));
        return count < 2 ? [] : [[key, count] as const];
      }),
    );
  return { exports: prune("exports"), clones: prune("clones") };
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

/** The workspace packages' public entries, from their manifests' `exports`. */
function packageEntries(root: string): ReadonlyMap<string, PackageEntries> {
  const packages = new Map<string, PackageEntries>();
  for (const parent of ["apps", "packages"])
    for (const entry of NodeFS.readdirSync(NodePath.join(root, parent), { withFileTypes: true })) {
      const manifestPath = NodePath.join(root, parent, entry.name, "package.json");
      if (!entry.isDirectory() || !NodeFS.existsSync(manifestPath)) continue;
      const manifest = JSON.parse(NodeFS.readFileSync(manifestPath, "utf8")) as {
        name?: string;
        exports?: Record<string, string | Record<string, string>>;
      };
      if (manifest.name === undefined || manifest.exports === undefined) continue;
      const exports: Record<string, string> = {};
      for (const [subpath, target] of Object.entries(manifest.exports)) {
        const file =
          typeof target === "string" ? target : (target.types ?? target.import ?? target.default);
        if (file !== undefined) exports[subpath] = file;
      }
      packages.set(manifest.name, { directory: `${parent}/${entry.name}`, exports });
    }
  return packages;
}

function decodeRawReads(raw: string): Readonly<Record<string, number>> {
  const value = JSON.parse(raw) as unknown;
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value) ||
    Object.values(value).some((count) => !Number.isSafeInteger(count) || (count as number) < 1)
  )
    throw new Error(`Invalid ${rawReadsLedger}`);
  return value as Record<string, number>;
}

const encodeRawReads = (counts: ReadonlyMap<string, number>) =>
  `${JSON.stringify(Object.fromEntries(counts), null, 2)}\n`;

function run(root: string, args: ReadonlyArray<string>): number {
  const print = args.length === 1 && args[0] === "--print-baseline";
  const fix = args.length === 1 && args[0] === "--fix";
  const printWire = args.length === 1 && args[0] === "--print-wire-modules";
  const printObject = args.length === 2 && args[0] === "--print-object" ? args[1] : undefined;
  if (
    !print &&
    !fix &&
    !printWire &&
    printObject === undefined &&
    args.length !== 0 &&
    !(args.length === 2 && args[0] === "--base")
  )
    throw new Error(
      "Usage: node scripts/check-owner-map.ts [--base <ref> | --fix | --print-baseline | --print-wire-modules | --print-object <object>]",
    );
  const git = (...arguments_: string[]) =>
    NodeChildProcess.execFileSync("git", arguments_, {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 8 * 1024 * 1024,
    });
  const read = (path: string) => NodeFS.readFileSync(NodePath.join(root, path), "utf8");
  const imported = Object.keys((JSON.parse(read("imported.lock")) as { paths: object }).paths);
  const listed = git(
    "ls-files",
    "-z",
    "--cached",
    "--others",
    "--exclude-standard",
    "--",
    "apps/web/src",
    "apps/mobile/src",
    "packages",
  )
    .split("\0")
    .filter(
      (path) => rawSourcePath.test(path) && !imported.some((zone) => path.startsWith(`${zone}/`)),
    );
  const paths = new Set(listed);
  for (const row of OWNER_MAP) for (const path of row.owner) paths.add(path);
  const sources = new Map<string, string>();
  for (const path of [...paths].sort())
    if (NodeFS.existsSync(NodePath.join(root, path))) sources.set(path, read(path));
  const ownerSources = new Map([...sources].filter(([path]) => !path.startsWith("apps/mobile/")));
  const inspection = inspectOwnerMap(OWNER_MAP, ownerSources, imported);
  if (print) {
    if (inspection.mapProblems.length) {
      console.error(inspection.mapProblems.join("\n"));
      return 1;
    }
    console.log(JSON.stringify(baselineOf(inspection), null, 2));
    return 0;
  }
  const rawReads = inspectRawReads(
    OBJECTS,
    FREE_NAMES,
    sources,
    makeResolver((path) => sources.has(path), packageEntries(root)),
    OWNER_MAP,
  );
  // --fix writes what follows from the tree: the raw-reads ledger and the pruned baseline.
  if (fix) {
    const written = (
      [
        [rawReadsLedger, encodeRawReads(rawReads.counts)],
        [
          ownerMapBaseline,
          `${JSON.stringify(prunedBaseline(decodeBaseline(read(ownerMapBaseline)), baselineOf(inspection)), null, 2)}\n`,
        ],
      ] as const
    ).filter(
      ([path, text]) => !NodeFS.existsSync(NodePath.join(root, path)) || read(path) !== text,
    );
    for (const [path, text] of written) {
      NodeFS.writeFileSync(NodePath.join(root, path), text);
      console.log(`fixed owner map: ${path}`);
    }
    return 0;
  }
  if (printWire) {
    console.log(rawReads.wireModules.join("\n"));
    return 0;
  }
  if (printObject !== undefined) {
    const names = rawReads.objects.get(printObject);
    if (names === undefined) throw new Error(`No object ${printObject} in the object table`);
    for (const [name, each] of [...names].sort(([, left], [, right]) => right - left))
      console.log(`${name} ${String(each)}`);
    return 0;
  }

  const base = ratchetBase(root, args[1] ?? "origin/main");
  const grown = ratchetGrowth(root, base, "HEAD");
  // A branch introducing a ledger compares with its first committed seed until it lands; a ledger
  // a Ratchet-grows trailer names compares with the commit that carries it.
  const committedAt = (ledger: string) => {
    const growth = grown.get(ledger);
    if (growth !== undefined) return growth;
    if (git("ls-tree", "--name-only", base, "--", ledger).trim()) return base;
    return git("log", "--reverse", "--format=%H", "--diff-filter=A", `${base}..HEAD`, "--", ledger)
      .trim()
      .split("\n")[0]!;
  };
  const ownerRevision = committedAt(ownerMapBaseline);
  if (!ownerRevision) throw new Error("Owner map has no committed baseline");
  const problems = [
    ...checkOwnerMap(
      inspection,
      decodeBaseline(read(ownerMapBaseline)),
      decodeBaseline(git("show", `${ownerRevision}:${ownerMapBaseline}`)),
    ),
  ];
  const ledgerPath = NodePath.join(root, rawReadsLedger);
  const current = encodeRawReads(rawReads.counts);
  // The ledger's first generation is its own seed.
  const ledger = NodeFS.existsSync(ledgerPath) ? read(rawReadsLedger) : current;
  const rawRevision = committedAt(rawReadsLedger);
  problems.push(...checkDoors(OBJECTS, sources));
  problems.push(
    ...checkRawReads(
      rawReads,
      decodeRawReads(rawRevision ? git("show", `${rawRevision}:${rawReadsLedger}`) : ledger),
      decodeRawReads(ledger),
    ),
  );
  if (
    (!NodeFS.existsSync(ledgerPath) || ledger !== current) &&
    process.env.GITHUB_ACTIONS !== "true"
  )
    NodeFS.writeFileSync(ledgerPath, current);
  if (problems.length) {
    console.error(problems.join("\n"));
    return 1;
  }
  const uses = [...rawReads.counts.values()].reduce((sum, each) => sum + each, 0);
  const objectReads = [...rawReads.objects].map(
    ([object, names]) =>
      `${object} ${String([...names.values()].reduce((sum, each) => sum + each, 0))}`,
  );
  console.log(
    `Owner map: ${OWNER_MAP.length} concepts, ${inspection.exports.size} duplicate names, ${inspection.clones.size} repeated token windows; ${rawReads.counts.size} raw names with ${uses} uses in UI files; raw reads by object: ${objectReads.join(", ")}.`,
  );
  return 0;
}

if (import.meta.main) {
  const root = NodePath.resolve(NodePath.dirname(NodeURL.fileURLToPath(import.meta.url)), "..");
  process.exitCode = run(root, process.argv.slice(2));
}
