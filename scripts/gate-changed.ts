#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalConsole:off globalDate:off globalJsonInEffect:off -- host gate runner.
import { baseFiles } from "./lib/base-files.ts";
import { Jsonc } from "effect/encoding";
import { getOrThrow } from "effect/Result";
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeUtil from "node:util";
import { fileReadInputs, hasFileReads } from "./gate-file-inputs.ts";
import { staleDependencies } from "./gate-installed-dependencies.ts";
import type { TimeoutRisk } from "./gate-timing-reporter.ts";
import {
  caseCount,
  failureSummary,
  gateLogDirectory,
  removeGateLogs,
  runLoggedAsync,
  stageSummary,
  type StageRun,
} from "./gate-log.ts";
import { readUnits } from "./check-sentences.ts";
import { checkJobIds } from "./ci-blame.ts";
import { kitShardOpensApp } from "./kit-render.ts";
import { unitReplaySelection } from "./t1.ts";
import { laptopRunWorkers } from "./lib/test-worker-budget.ts";
import { measuredCommand, stageCpuSeconds } from "./lib/worker-cpu.ts";
import { parseSync, Visitor } from "oxc-parser";
import { transform as parseCss } from "lightningcss";
import { parse as parseHtml, type DefaultTreeAdapterMap } from "parse5";
import { parse as parseYaml } from "yaml";

const webTestRoot = "apps/web/test";
const gateDefinition = "scripts/gate-changed.ts";
const webBuildName = "build web client";
const kitRenderName = "kit render";
const kitRenderScript = "scripts/kit-render.ts";
const sourceFile = /\.[cm]?[jt]sx?$/u;
const packageManifest = (path: string) =>
  /(?:^|\/)(?:package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml)$/u.test(path);
/** The root files every workspace package reads: a change to one changes every package. */
const rootManifests = [
  "package.json",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  "tsconfig.base.json",
];
const documentation = (path: string) => /^(?:docs|\.plans)\//u.test(path) || /\.md$/iu.test(path);
const testFile = (path: string) => /\.(?:test|spec)\.[^/]*$/u.test(path);

function sourceShape(path: string, text: string): string | undefined {
  if (path === "apps/web/index.html") {
    let invalid = false;
    const document = parseHtml(text, {
      sourceCodeLocationInfo: true,
      onParseError: () => {
        invalid = true;
      },
    });
    if (invalid) return undefined;
    const edits: { startOffset: number; endOffset: number; replacement: string }[] = [];
    const visit = (node: DefaultTreeAdapterMap["node"]): void => {
      if (node.nodeName === "#comment" && node.sourceCodeLocation)
        edits.push({ ...node.sourceCodeLocation, replacement: "" });
      if ("tagName" in node) {
        const type = node.attrs.find((attribute) => attribute.name === "type")?.value;
        const inline =
          node.tagName === "style" && !type
            ? "inline.css"
            : node.tagName === "script" && (!type || type === "module")
              ? "inline.js"
              : undefined;
        if (inline)
          for (const child of node.childNodes) {
            if (!("value" in child) || !child.sourceCodeLocation) continue;
            const shape = sourceShape(inline, child.value);
            if (shape === undefined) invalid = true;
            else edits.push({ ...child.sourceCodeLocation, replacement: shape });
          }
      }
      if ("childNodes" in node) node.childNodes.forEach(visit);
      if ("content" in node) visit(node.content);
    };
    visit(document);
    if (invalid) return undefined;
    for (const { startOffset, endOffset, replacement } of edits.sort(
      (left, right) => right.startOffset - left.startOffset,
    ))
      text = text.slice(0, startOffset) + replacement + text.slice(endOffset);
    return text.trim();
  }
  if (path.endsWith(".css")) {
    let shape: string | undefined;
    try {
      parseCss({
        filename: path,
        code: Buffer.from(text),
        visitor: {
          StyleSheet(stylesheet) {
            shape = JSON.stringify(stylesheet, (key, value: unknown) =>
              ["loc", "sources", "sourceMapUrls", "licenseComments"].includes(key)
                ? undefined
                : value,
            );
          },
        },
      });
    } catch {
      // Invalid syntax must remain meaningful rather than silently dropping coverage.
      return undefined;
    }
    return shape;
  }
  const parsed = parseSync(path, text);
  if (parsed.errors.length) return undefined;
  return JSON.stringify(parsed.program, (key, value: unknown) =>
    key === "start" || key === "end"
      ? undefined
      : typeof value === "bigint"
        ? value.toString()
        : value,
  );
}

/** Compare parsed source, preserving syntax and literal content while ignoring comments. */
export function meaningfulChanges(
  root: string,
  base: string,
  paths: ReadonlyArray<string>,
  entries = baseEntries(
    NodeChildProcess.execFileSync("git", baseTreeArgs(base), {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    }),
  ),
) {
  const oldFiles = new Set(
    [...entries].filter(([, entry]) => !entry.startsWith("040000 ")).map(([path]) => path),
  );
  // The web project declares which standalone test directories it excludes and which helpers it owns.
  const webTestSource = (path: string) =>
    path.startsWith(`${webTestRoot}/`) && sourceFile.test(path);
  const webConfig = paths.some(webTestSource)
    ? (getOrThrow(
        Jsonc.parse(NodeFS.readFileSync(NodePath.join(root, "apps/web/tsconfig.json"), "utf8")),
      ) as {
        exclude?: string[];
        files?: string[];
      })
    : undefined;
  const previous = baseFiles(
    root,
    base,
    paths.filter((path) => oldFiles.has(path) && !documentation(path)),
  );
  const meaningful = paths.filter((path) => {
    if (webConfig && webTestSource(path)) {
      const relative = NodePath.posix.relative("apps/web", path);
      if (
        !webConfig.files?.includes(relative) &&
        webConfig.exclude?.some((dir) => relative.startsWith(`${dir}/`))
      )
        return false;
    }
    if (documentation(path)) return false;
    if (
      path === gateDefinition ||
      !oldFiles.has(path) ||
      (!sourceFile.test(path) && !path.endsWith(".css") && path !== "apps/web/index.html") ||
      !NodeFS.existsSync(NodePath.join(root, path))
    )
      return true;
    const current = sourceShape(path, NodeFS.readFileSync(NodePath.join(root, path), "utf8"));
    const before = previous.get(path);
    return current === undefined || current !== sourceShape(path, before ?? "");
  });
  return { paths: meaningful, previous };
}

/** Follow each test's imports and harness inputs, excluding the shared app bundle. */
export function relatedFiles(
  root: string,
  paths: ReadonlyArray<string>,
  candidates: ReadonlyArray<string>,
  previous: ReadonlyMap<string, string> = new Map(),
  maxDepth = Infinity,
): string[] {
  if (!paths.some((path) => !documentation(path))) return [];
  return buildRelatedFileGraph(root, candidates, previous, maxDepth, paths).select(paths);
}

/** A source snapshot; selections below never read or mutate its graph. */
export function buildRelatedFileGraph(
  root: string,
  candidates: ReadonlyArray<string>,
  previous: ReadonlyMap<string, string> = new Map(),
  maxDepth = Infinity,
  stoppedAt: ReadonlyArray<string> = [],
  landed = false,
) {
  const stopped = new Set(stoppedAt.filter((path) => !documentation(path)));
  candidates = [...candidates];
  // Node 24 on our 64-bit hosts supports Oxc's binary transfer, avoiding AST JSON serialization.
  const parserOptions = { experimentalRawTransfer: true, preserveParens: true };
  const sourceTexts = new Map<string, string[]>();
  const sources = (file: string): string[] => {
    const cached = sourceTexts.get(file);
    if (cached) return cached;
    const texts = [
      ...new Set([
        previous.get(file),
        NodeFS.existsSync(NodePath.join(root, file))
          ? NodeFS.readFileSync(NodePath.join(root, file), "utf8")
          : undefined,
      ]),
    ].filter((source) => source !== undefined);
    sourceTexts.set(file, texts);
    return texts;
  };
  const resolvedFiles = new Map<string, string | undefined>();
  const exists = (path: string) =>
    previous.has(path) ||
    (NodeFS.existsSync(NodePath.join(root, path)) &&
      NodeFS.statSync(NodePath.join(root, path)).isFile());
  const resolveFile = (path: string): string | undefined => {
    if (resolvedFiles.has(path)) return resolvedFiles.get(path);
    const variants = [
      path,
      ...[".ts", ".tsx", ".js", ".jsx", ".json"].map((extension) => path + extension),
      ...[".ts", ".tsx", ".js"].map((extension) => `${path}/index${extension}`),
    ];
    if (/\.[cm]?js$/u.test(path)) variants.push(path.replace(/\.[cm]?js$/u, ".ts"));
    const resolved = variants.find(exists);
    resolvedFiles.set(path, resolved);
    return resolved;
  };
  const publicEntries = new Set<string>();
  const manifests = new Map<
    string,
    {
      path: string;
      exports: Record<string, string | { types?: string; import?: string; default?: string }>;
    }
  >();
  for (const parent of ["apps", "packages", "infra"]) {
    if (!NodeFS.existsSync(NodePath.join(root, parent))) continue;
    for (const entry of NodeFS.readdirSync(NodePath.join(root, parent), { withFileTypes: true })) {
      const path = `${parent}/${entry.name}/package.json`;
      if (!entry.isDirectory() || !exists(path)) continue;
      const manifest = JSON.parse(
        NodeFS.existsSync(NodePath.join(root, path))
          ? NodeFS.readFileSync(NodePath.join(root, path), "utf8")
          : previous.get(path)!,
      ) as {
        name?: string;
        exports?: Record<string, string | { types?: string; import?: string; default?: string }>;
      };
      if (manifest.name && manifest.exports)
        manifests.set(manifest.name, { path, exports: manifest.exports });
    }
  }
  const resolveImport = (file: string, request: string): string[] => {
    const specifier = request.split("?")[0]!;
    if (specifier.startsWith(".")) {
      const resolved = resolveFile(
        NodePath.posix.normalize(NodePath.posix.join(NodePath.posix.dirname(file), specifier)),
      );
      return resolved ? [resolved] : [];
    }
    if (specifier.startsWith("~/") && file.startsWith("apps/web/")) {
      const resolved = resolveFile(`apps/web/src/${specifier.slice(2)}`);
      return resolved ? [resolved] : [];
    }
    const pkg = [...manifests].find(
      ([name]) => specifier === name || specifier.startsWith(`${name}/`),
    );
    if (!pkg) return [];
    const [name, manifest] = pkg;
    const exported =
      manifest.exports[specifier === name ? "." : `.${specifier.slice(name.length)}`];
    const target =
      typeof exported === "string"
        ? exported
        : (exported?.types ?? exported?.import ?? exported?.default);
    const resolved =
      target && resolveFile(NodePath.posix.join(NodePath.posix.dirname(manifest.path), target));
    if (resolved) publicEntries.add(resolved);
    return [manifest.path, ...(resolved ? [resolved] : [])];
  };
  const record = (value: unknown): Record<string, unknown> | undefined =>
    typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : undefined;
  const field = (node: Record<string, unknown>, name: string): unknown => {
    if (!Array.isArray(node.properties)) return undefined;
    for (const property of node.properties) {
      const item = record(property);
      const key = record(item?.key);
      if ((key?.name ?? key?.value) === name) return item?.value;
    }
    return undefined;
  };
  // A pure re-export barrel is an ownership map, not a dependency on every exported domain.
  // Cache that map for this graph walk, preserving both old and current export owners.
  const exportOwners = new Map<
    string,
    { barrel: boolean; names: Map<string, string[]>; barrels: Map<string, string[]> }
  >();
  const symbolName = (value: unknown): string | undefined => {
    const node = record(value);
    return typeof node?.name === "string"
      ? node.name
      : typeof node?.value === "string"
        ? node.value
        : undefined;
  };
  const owners = (
    file: string,
  ): { barrel: boolean; names: Map<string, string[]>; barrels: Map<string, string[]> } => {
    const cached = exportOwners.get(file);
    if (cached) return cached;
    const result = {
      barrel: false,
      names: new Map<string, string[]>(),
      barrels: new Map<string, string[]>(),
    };
    exportOwners.set(file, result);
    const bodies = sources(file).map((source) => {
      const parsed = parseSync(file, source, parserOptions);
      if (parsed.errors.length) throw new Error(`${file}: ${parsed.errors[0]!.message}`);
      return parsed.program.body;
    });
    result.barrel =
      bodies.length > 0 &&
      bodies.every(
        (body) =>
          body.length > 0 &&
          body.every((item) => {
            const node = record(item)!;
            return (
              (node.type === "ExportAllDeclaration" || node.type === "ExportNamedDeclaration") &&
              record(node.source)?.value !== undefined
            );
          }),
      );
    const add = (name: string | undefined, files: string[], barrels: string[] = []) => {
      if (!name) return;
      result.names.set(name, [...new Set([...(result.names.get(name) ?? []), ...files])]);
      result.barrels.set(name, [...new Set([...(result.barrels.get(name) ?? []), ...barrels])]);
    };
    for (const item of bodies.flat()) {
      const node = record(item)!;
      const request = record(node.source)?.value;
      const targets =
        typeof request === "string"
          ? resolveImport(file, request).filter((target) => sourceFile.test(target))
          : [];
      if (node.type === "ExportAllDeclaration") {
        const namespace = symbolName(node.exported);
        if (namespace) add(namespace, targets);
        else
          for (const target of targets)
            for (const [name, files] of owners(target).names)
              add(name, files, [target, ...(owners(target).barrels.get(name) ?? [])]);
      }
      if (node.type !== "ExportNamedDeclaration") continue;
      const declaration = record(node.declaration);
      if (declaration) {
        add(symbolName(declaration.id), [file]);
        if (Array.isArray(declaration.declarations))
          for (const binding of declaration.declarations)
            add(symbolName(record(binding)?.id), [file]);
      }
      if (Array.isArray(node.specifiers))
        for (const value of node.specifiers) {
          const specifier = record(value)!;
          const local = symbolName(specifier.local);
          add(
            symbolName(specifier.exported),
            targets.length
              ? targets.flatMap((target) => [
                  ...(local ? (owners(target).names.get(local) ?? [target]) : [target]),
                ])
              : [file],
            targets.flatMap((target) => [
              target,
              ...(local ? (owners(target).barrels.get(local) ?? []) : []),
            ]),
          );
        }
    }
    return result;
  };
  const importOwners = (
    target: string,
    conditional: string[],
    names?: ReadonlyArray<string>,
  ): string[] => {
    if (
      (!publicEntries.has(target) &&
        !/^index\.[cm]?[jt]sx?$/u.test(NodePath.posix.basename(target))) ||
      !sourceFile.test(target)
    )
      return [target];
    const exports = owners(target);
    if (!exports.barrel) return [target];
    if (!names?.length) {
      if (maxDepth === 1) conditional.push(...[...exports.barrels.values()].flat());
      return maxDepth === 1 ? [target, ...new Set([...exports.names.values()].flat())] : [target];
    }
    if (names.some((name) => !exports.names.has(name))) return [target];
    // Named imports observe a barrel edit without traversing its unrelated exports.
    conditional.push(target, ...names.flatMap((name) => exports.barrels.get(name) ?? []));
    return [...new Set(names.flatMap((name) => exports.names.get(name)!))];
  };

  const edges = new Map<string, string[]>();
  const changedEdges = new Map<string, string[]>();
  const imports = (file: string): string[] => {
    const cached = edges.get(file);
    if (cached) return cached;
    const dependencies: string[] = [];
    const conditional: string[] = [];
    changedEdges.set(file, conditional);
    // Data assets are terminal graph nodes: matching their path is enough, not reading their bytes.
    if (!sourceFile.test(file) && !file.endsWith(".css") && file !== "apps/web/index.html") {
      edges.set(file, dependencies);
      return dependencies;
    }
    for (const source of sources(file)) {
      if (file === "apps/web/index.html") {
        for (const match of source.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gu)) {
          const path = match[1]!;
          const resolved = path.startsWith("/")
            ? resolveFile(`apps/web${path}`)
            : resolveFile(NodePath.posix.join("apps/web", path));
          if (resolved) dependencies.push(resolved);
        }
      }
      if (file.endsWith(".css")) {
        const parsed = parseCss({
          filename: file,
          code: Buffer.from(source),
          analyzeDependencies: true,
        });
        for (const dependency of parsed.dependencies ?? []) {
          if (dependency.type === "import")
            dependencies.push(...resolveImport(file, dependency.url));
        }
      }
      if (!sourceFile.test(file)) continue;
      const parsed = parseSync(file, source, parserOptions);
      if (parsed.errors.length) throw new Error(`${file}: ${parsed.errors[0]!.message}`);
      // Only the text that runs here needs a declaration: a base text, or a landed commit's tree, was
      // checked against its own declarations and is read for its edges.
      if (
        /\.(?:test|spec)\.[cm]?[jt]sx?$/u.test(file) &&
        NodeFS.existsSync(NodePath.join(root, file)) &&
        source === sources(file).at(-1) &&
        !landed &&
        hasFileReads(parsed.program) &&
        !Object.hasOwn(fileReadInputs, file)
      )
        throw new Error(
          `${file}: filesystem reads need a declaration in scripts/gate-file-inputs.ts (use [] only for disposable files)`,
        );
      const add = (request: string, names?: ReadonlyArray<string>) =>
        dependencies.push(
          ...resolveImport(file, request).flatMap((target) =>
            importOwners(target, conditional, names),
          ),
        );
      const visit = (value: unknown): void => {
        const node = record(value)!;
        const callee = record(node.callee);
        const mock =
          node.type === "CallExpression" &&
          callee?.type === "MemberExpression" &&
          ["vi", "vitest"].includes(symbolName(callee.object) ?? "") &&
          ["mock", "doMock", "unmock", "doUnmock"].includes(symbolName(callee.property) ?? "");
        const literal =
          node.source ??
          (node.type === "TSImportType" ? node.argument : undefined) ??
          (node.type === "CallExpression" && (callee?.name === "require" || mock)
            ? (node.arguments as unknown[])[0]
            : undefined);
        if (
          typeof literal === "object" &&
          literal !== null &&
          "value" in literal &&
          typeof literal.value === "string"
        )
          add(
            literal.value,
            node.type === "ImportDeclaration" &&
              Array.isArray(node.specifiers) &&
              node.specifiers.every((specifier) => record(specifier)?.type === "ImportSpecifier")
              ? node.specifiers.map((specifier) => symbolName(record(specifier)?.imported)!)
              : undefined,
          );
      };
      new Visitor({
        ImportDeclaration: visit,
        ExportNamedDeclaration: visit,
        ExportAllDeclaration: visit,
        ImportExpression: visit,
        TSImportType: visit,
        CallExpression: visit,
      }).visit(parsed.program);
    }
    edges.set(file, dependencies);
    return dependencies;
  };
  const readers = new Map<string, Set<string>>();
  const changedReaders = new Map<string, Set<string>>();
  const edge = (graph: Map<string, Set<string>>, dependency: string, reader: string) => {
    const entries = graph.get(dependency) ?? new Set<string>();
    entries.add(reader);
    graph.set(dependency, entries);
  };
  const pending = candidates.map((file) => ({ file, depth: 0 }));
  const visited = new Map<string, number>();
  while (pending.length) {
    const { file, depth } = pending.pop()!;
    const priorDepth = visited.get(file);
    if (priorDepth !== undefined && (maxDepth === Infinity || priorDepth <= depth)) continue;
    visited.set(file, depth);
    if (stopped.has(file)) {
      // A changed test is still checked for undeclared reads, even when traversal stops here.
      if (/\.(?:test|spec)\.[cm]?[jt]sx?$/u.test(file)) imports(file);
      continue;
    }
    if (depth >= maxDepth) continue;
    for (const dependency of imports(file)) {
      edge(readers, dependency, file);
      pending.push({ file: dependency, depth: depth + 1 });
    }
    for (const dependency of changedEdges.get(file) ?? []) edge(changedReaders, dependency, file);
  }
  const rank = (paths: ReadonlyArray<string>) => {
    const changed = new Set(paths.filter((path) => !documentation(path)));
    const distances = new Map([...changed].map((file) => [file, 0]));
    const offer = (file: string, distance: number) => {
      if (distance < (distances.get(file) ?? Infinity)) distances.set(file, distance);
    };
    for (const file of changed)
      for (const reader of changedReaders.get(file) ?? []) offer(reader, 1);
    // Declared reads are terminal edges: reading a source's bytes does not read its imports.
    for (const file of visited.keys())
      if (
        fileReadInputs[file]?.some((pattern) =>
          [...changed].some((path) => NodePath.matchesGlob(path, pattern)),
        )
      )
        offer(file, 1);
    const queue = [...distances.keys()];
    for (let i = 0; i < queue.length; i++) {
      const file = queue[i]!;
      const distance = distances.get(file)! + 1;
      for (const reader of readers.get(file) ?? []) {
        if (distance >= (distances.get(reader) ?? Infinity)) continue;
        offer(reader, distance);
        queue.push(reader);
      }
    }
    return candidates
      .filter((file) => distances.has(file))
      .map((file) => ({ file, distance: distances.get(file)! }))
      .sort((left, right) => left.distance - right.distance || left.file.localeCompare(right.file));
  };
  return Object.freeze({
    // Receipt inputs traverse beyond lane edits; selection intentionally stops at them.
    inputFiles(files: ReadonlyArray<string>, inventory: ReadonlyArray<string>): string[] {
      const pending = [...files];
      const visited = new Set<string>();
      const reads = new Set<string>();
      while (pending.length) {
        const file = pending.pop()!;
        if (visited.has(file)) continue;
        visited.add(file);
        pending.push(...imports(file), ...(changedEdges.get(file) ?? []));
        if (/^vite(?:st)?\.config\.[cm]?[jt]s$/u.test(NodePath.posix.basename(file))) {
          const setupPaths = (value: unknown): string[] => {
            const node = record(value);
            if (typeof node?.value === "string")
              return [NodePath.posix.join(NodePath.posix.dirname(file), node.value)];
            if (Array.isArray(node?.elements)) return node.elements.flatMap(setupPaths);
            if (
              (node?.type === "NewExpression" || node?.type === "CallExpression") &&
              Array.isArray(node.arguments)
            )
              return setupPaths(node.arguments[0]);
            throw new Error(`${file}: execution setup paths must be statically readable`);
          };
          const visit = (value: unknown): void => {
            if (Array.isArray(value)) {
              value.forEach(visit);
              return;
            }
            const node = record(value);
            if (!node) return;
            for (const key of ["setupFiles", "globalSetup"]) {
              const setups = field(node, key);
              if (setups !== undefined) pending.push(...setupPaths(setups));
            }
            Object.values(node).forEach(visit);
          };
          for (const source of sources(file)) visit(parseSync(file, source, parserOptions).program);
        }
        for (const pattern of fileReadInputs[file] ?? [])
          for (const input of inventory) if (NodePath.matchesGlob(input, pattern)) reads.add(input);
      }
      return [...new Set([...visited, ...reads])].sort();
    },
    select(paths: ReadonlyArray<string>): string[] {
      const changed = new Set(paths.filter((path) => !documentation(path)));
      if (!changed.size) return [];
      if (maxDepth === Infinity)
        return rank(paths)
          .map(({ file }) => file)
          .sort();
      return candidates
        .filter((test) => {
          const pending = [{ file: test, depth: 0 }];
          const visited = new Set<string>();
          while (pending.length) {
            const { file, depth } = pending.pop()!;
            if (visited.has(file)) continue;
            visited.add(file);
            if (changed.has(file)) return true;
            if (depth < maxDepth) {
              if (changedEdges.get(file)?.some((path) => changed.has(path))) return true;
              pending.push(...(edges.get(file) ?? []).map((file) => ({ file, depth: depth + 1 })));
            }
          }
          return false;
        })
        .sort();
    },
  });
}

export interface GatePackage {
  readonly directory: string;
  readonly name: string;
  readonly typecheck: boolean;
  readonly dependencies?: ReadonlyArray<string>;
  /** Files and directories outside the package that its `tsconfig.json` compiles, from the root. */
  readonly compiles?: ReadonlyArray<string>;
}

export function touchedPackages(
  paths: ReadonlyArray<string>,
  packages: ReadonlyArray<GatePackage>,
) {
  const global = paths.some((path) => rootManifests.includes(path));
  return packages.filter(
    (pkg) => global || paths.some((path) => path.startsWith(`${pkg.directory}/`)),
  );
}

export function comparisonBase(root: string, base: string): string {
  // A new branch has no previous commit: CI conservatively compares its whole tree.
  if (base === "4b825dc642cb6eb9a060e54bf8d69288fbee4904") return base;
  const result = NodeChildProcess.spawnSync("git", ["merge-base", base, "HEAD"], {
    cwd: root,
    encoding: "utf8",
  });
  if (result.status !== 0) throw new Error(result.stderr || `Cannot compare ${base} with HEAD`);
  return result.stdout.trim();
}

// merge-base excludes changes made on main after the lane branched; include index, working tree,
// untracked additions, deletions and both sides of renames (no rename detection).
const laneReads = (ancestor: string) => [
  ["diff", "--name-only", "--no-renames", "-z", ancestor],
  ["ls-files", "--others", "--exclude-standard", "-z"],
];

const lanePaths = (outputs: ReadonlyArray<string>) =>
  [...new Set(outputs.flatMap((output) => output.split("\0").filter(Boolean)))]
    .filter((path) => path !== ".gate-receipt.json" && path !== ".gate-receipt.json.tmp")
    .sort();

export function changedPaths(root: string, base: string): string[] {
  const ancestor = comparisonBase(root, base);
  return lanePaths(
    laneReads(ancestor).map((args) => {
      const result = NodeChildProcess.spawnSync("git", args, {
        cwd: root,
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
      });
      if (result.error) throw result.error;
      if (result.status !== 0) throw new Error(result.stderr || `git ${args.join(" ")} failed`);
      return result.stdout;
    }),
  );
}

const execFile = NodeUtil.promisify(NodeChildProcess.execFile);
const readGit = async (root: string, args: ReadonlyArray<string>) =>
  (await execFile("git", args, { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }))
    .stdout;

/** The lane's changed paths and the worktree's inventory, read concurrently once per run. */
async function laneSnapshot(root: string, comparison: string) {
  const [changes, tracked] = await Promise.all([
    Promise.all(laneReads(comparison).map((args) => readGit(root, args))),
    readGit(root, ["ls-files", "-z"]),
  ]);
  return {
    paths: lanePaths(changes),
    inventory: [...tracked.split("\0"), ...(changes[1]?.split("\0") ?? [])].filter(Boolean),
  };
}

export function workspacePackages(root: string): GatePackage[] {
  const directories = [
    "scripts",
    "oxlint-plugin-t3code",
    ...["apps", "packages", "infra"].flatMap((parent) =>
      NodeFS.readdirSync(NodePath.join(root, parent), { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => `${parent}/${entry.name}`),
    ),
  ];
  return directories.flatMap((directory) => {
    const manifest = NodePath.join(root, directory, "package.json");
    if (!NodeFS.existsSync(manifest)) return [];
    const pkg = JSON.parse(NodeFS.readFileSync(manifest, "utf8")) as {
      name: string;
      scripts?: Record<string, string>;
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
      peerDependencies?: Record<string, string>;
      optionalDependencies?: Record<string, string>;
    };
    const tsconfig = NodePath.join(root, directory, "tsconfig.json");
    const config = NodeFS.existsSync(tsconfig)
      ? (getOrThrow(Jsonc.parse(NodeFS.readFileSync(tsconfig, "utf8"))) as {
          include?: string[];
          files?: string[];
        })
      : {};
    return [
      {
        directory,
        name: pkg.name,
        typecheck: Boolean(pkg.scripts?.typecheck),
        compiles: [...(config.include ?? []), ...(config.files ?? [])]
          .map((entry) => NodePath.posix.normalize(NodePath.posix.join(directory, entry)))
          .filter((entry) => !entry.startsWith(`${directory}/`) && !entry.startsWith("..")),
        dependencies: Object.keys({
          ...pkg.dependencies,
          ...pkg.devDependencies,
          ...pkg.peerDependencies,
          ...pkg.optionalDependencies,
        }),
      },
    ];
  });
}

// Transitive consumers are checked by their package's typecheck, not promoted to unit suites.
function typecheckPackages(paths: ReadonlyArray<string>, packages: ReadonlyArray<GatePackage>) {
  // A package also checks the files its tsconfig compiles from outside it (the web's scripts/lib).
  const affected = new Set(
    [
      ...touchedPackages(paths, packages),
      ...packages.filter((pkg) =>
        pkg.compiles?.some((entry) =>
          paths.some((path) => path === entry || path.startsWith(`${entry}/`)),
        ),
      ),
    ].map((pkg) => pkg.name),
  );
  let expanded = true;
  while (expanded) {
    expanded = false;
    for (const pkg of packages) {
      if (!affected.has(pkg.name) && pkg.dependencies?.some((name) => affected.has(name))) {
        affected.add(pkg.name);
        expanded = true;
      }
    }
  }
  return packages.filter((pkg) => affected.has(pkg.name));
}

const webRoutes = "apps/web/src/routes/";

/**
 * Whether the web build's router plugin reads the path as a route: every file under the routes
 * directory, a test file too, unless its name or a directory starts with `-`.
 */
const webRoute = (path: string) =>
  path.startsWith(webRoutes) &&
  !path
    .slice(webRoutes.length)
    .split("/")
    .some((segment) => segment.startsWith("-"));

/** Files only tests and pictures of the kit read. */
const testsOnly = (path: string) =>
  !webRoute(path) &&
  (testFile(path) || path.endsWith(".look.jsonl") || path.includes("/__fixtures__/"));

/** Whether the paths can change what an opening of the web asks or draws, or how that is counted. */
const changesOpenings = (paths: ReadonlyArray<string>, packages: ReadonlyArray<GatePackage>) =>
  paths.includes(deployFile) ||
  paths.some(
    (path) => !testsOnly(path) && (path.startsWith("scripts/opening") || path === kitRenderScript),
  ) ||
  // A stylesheet, the page's own HTML and a dependency's version change an opening as a source does.
  typecheckPackages(
    paths.filter((path) => !testsOnly(path)),
    packages,
  ).some((pkg) => pkg.name === "@t3tools/web");

// Each application and service owns the configuration used for its selected test files.
export function relatedTestPackages(packages: ReadonlyArray<GatePackage>) {
  return packages.filter((pkg) => /^(?:apps|infra)\//u.test(pkg.directory));
}

export interface GateStage {
  readonly name: string;
  readonly command: string;
  readonly args: string[];
  readonly cwd?: string;
  /** Variables set over the gate's environment (`stageEnvironment`). */
  readonly env?: Readonly<Record<string, string>>;
}

const baseTreeArgs = (comparison: string) => ["ls-tree", "-r", "-t", "-z", comparison];

// Every blob and tree entry of the comparison commit by path; the commit is immutable, so one read
// serves every hash of a gate run.
function baseEntries(listing: string): ReadonlyMap<string, string> {
  return new Map(
    listing
      .split("\0")
      .filter(Boolean)
      .map((entry) => [entry.slice(entry.indexOf("\t") + 1), entry]),
  );
}

// The stages that cost seconds and fail most often: in a ship's gate one ending red stops every
// stage still running, so a ship reports a red already known in seconds, not after the slowest
// stage. A red anywhere else lets the rest run to their end, so one run shows each heavy stage's
// failure. `--item` stops none (`selectGateSteps`): an agent fixes its reds between runs, and a
// rerun to find the next kind of red costs far more than the seconds a stop saves.
const stopsTheRestWhenRed: ReadonlySet<string> = new Set(["sentences", "check touched files"]);
// A stopped stage gets SIGTERM, then SIGKILL after its grace. A signal to the gate gives the
// shorter one so it can stop the stages' separate process groups within its supervisor's grace.
const redStopGraceMs = 2_000;
const signalledStopGraceMs = 1_000;

/**
 * These stages run one after another in list order, once the other checks pass (`--item` and
 * `--join`: once they end):
 * - `t1 units` runs the Vitest of the packages its units live in;
 * - `unit witness replay` and `witness replay` rewrite each witness's owner source file in place
 *   while its tests run;
 * - the `related …` stages run Vitest in the same packages,
 *   and Vitest writes each package's results cache (`node_modules/.vite/vitest`).
 * The first phase runs at once: it reads the tree and writes only its own temporary directory, the
 * count of the openings the web's build output too (ignored, but for `routeTree.gen.ts` when stale).
 */
const t1UnitsName = "t1 units";
const exclusiveStage = (name: string) =>
  name === t1UnitsName ||
  name === "unit witness replay" ||
  name === "witness replay" ||
  name.startsWith("related ");

/**
 * The lockfile policy's pnpm cache: a fresh directory per run, since pnpm records a passed check in
 * the cache's `lockfile-verified.jsonl` and a recorded pass must never skip a later run's check.
 * Registry metadata is only an input of the check, so the run's `v11` (pnpm 11's metadata) links
 * to the host's `shared` directory: a cold run costs about 0.5 GB of downloads and 25 s, a warm one
 * 2.6 s. The check runs in CI only, whose fresh runner starts that directory empty. A host where the
 * link cannot be made, and a pnpm major with another layout, run cold, never skipped.
 */
export function prepareLockPolicyCache(cache: string, shared: string | undefined): void {
  NodeFS.rmSync(cache, { recursive: true, force: true });
  NodeFS.mkdirSync(cache, { recursive: true });
  if (shared === undefined) return;
  try {
    NodeFS.mkdirSync(NodePath.join(shared, "v11"), { recursive: true });
    NodeFS.symlinkSync(NodePath.join(shared, "v11"), NodePath.join(cache, "v11"), "dir");
  } catch {
    // Sharing only saves downloads; the run fetches its own metadata.
  }
}

/** The host's registry metadata the lockfile policy runs share. */
const lockPolicyMetadata = () =>
  NodePath.join(
    process.env.XDG_CACHE_HOME || NodePath.join(NodeOS.homedir(), ".cache"),
    "mate-gate-pnpm-metadata",
  );

/** Unit selection follows transitive imports and Vitest mocks. */
function unitFiles(root: string): string[] {
  const collect = (directory: string): string[] =>
    NodeFS.readdirSync(NodePath.join(root, directory), { withFileTypes: true }).flatMap((entry) => {
      const path = NodePath.posix.join(directory, entry.name);
      if (entry.isDirectory())
        return path === webTestRoot ||
          ["node_modules", "dist", "dist-electron", ".plans", ".git"].includes(entry.name)
          ? []
          : collect(path);
      return /\.(?:test|spec)\.[cm]?[jt]sx?$/u.test(path) ? [path] : [];
    });
  return ["scripts", "oxlint-plugin-t3code", "packages", "apps", "infra"].flatMap((directory) =>
    NodeFS.existsSync(NodePath.join(root, directory)) ? collect(directory) : [],
  );
}

/** Discovery is shared by selector tables; the CLI still builds a fresh snapshot per run. */
export function buildGateGraph(
  root: string,
  previous: ReadonlyMap<string, string> = new Map(),
  stoppedAt?: ReadonlyArray<string>,
  landed = false,
) {
  const workspace = Object.freeze(
    workspacePackages(root).map((pkg) =>
      Object.freeze({
        ...pkg,
        ...(pkg.dependencies ? { dependencies: Object.freeze([...pkg.dependencies]) } : {}),
      }),
    ),
  );
  const units = Object.freeze(unitFiles(root));
  // The CLI did not discover import readers for comments/docs or manifest-only edits.
  const related =
    stoppedAt && !stoppedAt.some((path) => !documentation(path) && !packageManifest(path))
      ? undefined
      : buildRelatedFileGraph(root, units, previous, Infinity, stoppedAt, landed);
  // Stage inputs are read for every diff, a docs- or manifest-only one too: without unit roots the
  // graph parses only the files whose imports are asked for.
  const files = related ?? buildRelatedFileGraph(root, [], previous, Infinity, [], landed);
  return Object.freeze({ root, workspace, units, related, files, previous });
}

/**
 * The two builds of the hosted product, run at once: the web client's and the server's pack (the
 * pack bundles sources, never the web client's output, so neither waits for the other).
 */
const buildStages: ReadonlyArray<{
  readonly packageName: string;
  readonly stage: GateStage;
  /** The build runs with the switches of the setup that deploys it (`deployedBuild`). */
  readonly deployed?: boolean;
}> = [
  {
    packageName: "@t3tools/web",
    stage: { name: webBuildName, command: "vp", args: ["build"], cwd: "apps/web" },
    deployed: true,
  },
  {
    packageName: "t3",
    stage: {
      name: "pack server",
      command: "node",
      args: ["scripts/cli.ts", "build"],
      cwd: "apps/server",
    },
  },
];

/** The file whose `prod` setup builds and deploys the hosted web client (mate.zerops.io). */
const deployFile = "zerops.yml";
const deploySetup = "prod";
/**
 * The variables of the `prod` build that change which entries and plugins are built: the app-shell
 * worker adds the service-worker build and `sw.js`; the design harness adds its pass, which builds
 * every `design*.html` page beside the app. The setup's other `VITE_*` values are constants baked
 * into the output, which the gate's build leaves out.
 */
const deployedBuildSwitches = ["VITE_APP_SHELL_WORKER", "VITE_DESIGN_HARNESS"] as const;

/**
 * The stage built the way the `prod` setup builds it, its switches read from the deploy file; a
 * setup without one becomes a stage that fails with the line that says so.
 */
function deployedBuild(root: string, stage: GateStage): GateStage {
  const fails = (line: string): GateStage => ({
    name: stage.name,
    command: "node",
    args: ["-e", `console.error(${JSON.stringify(line)}); process.exit(1)`],
  });
  const path = NodePath.join(root, deployFile);
  let document:
    | {
        zerops?: ReadonlyArray<{
          setup?: unknown;
          build?: { envVariables?: Readonly<Record<string, unknown>> };
        }>;
      }
    | null
    | undefined;
  try {
    document = NodeFS.existsSync(path) ? parseYaml(NodeFS.readFileSync(path, "utf8")) : undefined;
  } catch (error) {
    return fails(`${deployFile} is no YAML the gate can read: ${(error as Error).message}`);
  }
  const variables = document?.zerops?.find((setup) => setup.setup === deploySetup)?.build
    ?.envVariables;
  const env: Record<string, string> = {};
  for (const name of deployedBuildSwitches) {
    const value = variables?.[name];
    if (typeof value === "string" && value !== "") env[name] = value;
  }
  const missing = deployedBuildSwitches.filter((name) => !(name in env));
  if (!missing.length) return { ...stage, env };
  return fails(
    `${deployFile}'s ${deploySetup} setup sets no ${missing.join(", ")} in build.envVariables: the gate builds the web client the way that setup does.`,
  );
}

/**
 * One pass of the deployed build, its files the same as in the whole build: the app, whose harness
 * pass is a process of its own under `MATE_BUILD_WORKERS=0`, or the design pages.
 */
const buildPass = (build: GateStage, pass: "app" | "design"): GateStage => ({
  ...build,
  env: {
    ...build.env,
    ...(pass === "app" ? { MATE_BUILD_WORKERS: "0" } : { MATE_DESIGN_HARNESS_PASS: "1" }),
  },
});

/**
 * The files the web client's build reads (`release-web.ts` releases the web only when they
 * changed): its package and its workspace dependencies, transitively, the root manifests, the
 * imports of its configs and command, the deploy file whose switches it builds with, and the file
 * server's configuration, which deploys beside it. `files`
 * is the tree's inventory with the diff's paths, so a deleted input still counts.
 */
export function webBuildInputs(
  root: string,
  files: ReadonlyArray<string>,
  graph: ReturnType<typeof buildGateGraph>,
): ReadonlySet<string> {
  const universe = [...new Set(files)];
  const present = new Set(universe);
  const under = (directories: ReadonlyArray<string>) =>
    universe.filter((path) => directories.some((directory) => path.startsWith(`${directory}/`)));
  const manifests = rootManifests.filter((path) => present.has(path));
  // A source that imports a test file names it by its path, so its text holds a specifier ending in
  // `.test` or `.spec` (with or without its extension); only such sources are parsed for it.
  const namesTest = new Map<string, boolean>();
  const readsTest = (path: string) => {
    let names = namesTest.get(path);
    if (names === undefined) {
      const absolute = NodePath.join(root, path);
      names =
        NodeFS.existsSync(absolute) &&
        /\.(?:test|spec)(?:\.[cm]?[jt]sx?)?["'`]/u.test(NodeFS.readFileSync(absolute, "utf8"));
      namesTest.set(path, names);
    }
    return names;
  };
  const { packageName, stage, deployed } = buildStages[0]!;
  // Every kind of workspace dependency, transitively.
  const owners = new Set([packageName]);
  for (const name of owners)
    graph.workspace
      .find((pkg) => pkg.name === name)
      ?.dependencies?.forEach((dependency) => owners.add(dependency));
  const directories = graph.workspace
    .filter((pkg) => owners.has(pkg.name))
    .map((pkg) => pkg.directory);
  const packageFiles = under(directories);
  // A test file is a build input only when a non-test source imports it.
  const testReaders = packageFiles.filter(
    (path) => sourceFile.test(path) && !testFile(path) && readsTest(path),
  );
  const closure = graph.files.inputFiles(
    [
      "vite.config.ts",
      NodePath.posix.join(stage.cwd!, "vite.config.ts"),
      // The stage's own command script, which may import beyond its package.
      ...stage.args
        .filter((arg) => sourceFile.test(arg))
        .map((arg) => NodePath.posix.join(stage.cwd!, arg)),
      kitRenderScript,
      ...testReaders,
    ].filter((path) => present.has(path) || NodeFS.existsSync(NodePath.join(root, path))),
    universe,
  );
  const imported = new Set(closure.filter(testFile));
  return new Set(
    [
      ...packageFiles,
      ...manifests,
      ...closure,
      ...(deployed && present.has(deployFile) ? [deployFile] : []),
      ...(deployed ? under(["infra/web/nginx"]) : []),
    ].filter(
      (path) => !documentation(path) && (!testFile(path) || imported.has(path) || webRoute(path)),
    ),
  );
}

/** A stage is defined once here; CI runs this same definition over the whole tree. */
type StageContext = {
  readonly root: string;
  readonly comparison: string | undefined;
  readonly existing: ReadonlyArray<string>;
  /** The diff's meaningful paths, deleted ones too; CI's whole-tree stages get none. */
  readonly paths: ReadonlyArray<string>;
  /** Every changed path, a comment-only edit too: a compiler directive lives in a comment. */
  readonly changed: ReadonlyArray<string>;
  readonly packages: ReadonlyArray<GatePackage>;
  readonly ci: boolean;
  readonly unitReplays: ReadonlyArray<string>;
};
const nodeCheck = (name: string, script: string, args: string[] = []): GateStage => ({
  name,
  command: "node",
  args: [script, ...args],
});
/**
 * A stage only CI on main runs: T1, the builds, the lockfile policy, the runtime cycles, the
 * data-path ledger and the resource monitor's checks. A ship runs on the laptop only the cheap checks scoped to its diff
 * that catch what CI would otherwise turn red for everyone; the rest runs once, in CI, and is fixed
 * forward by the bench that broke it (owner's testing rules, "What runs where", 2026-12-11).
 */
const ciOnly =
  (make: (context: StageContext) => GateStage[]) =>
  (context: StageContext): GateStage[] =>
    context.ci ? make(context) : [];
/**
 * One typecheck per package that declares one; the Mac app's is its own workflow's
 * (`desktop.yml`), so a red one holds no landing and no release of the web or the Mate.
 */
const typecheckStages = (packages: ReadonlyArray<GatePackage>): GateStage[] =>
  packages
    .filter((pkg) => pkg.typecheck && pkg.name !== "@t3tools/desktop")
    .map((pkg) => ({
      name: `typecheck ${pkg.name}`,
      command: "vp",
      args: ["exec", "effect-tsgo", "tsrs", "--noEmit", "--incremental"],
      cwd: pkg.directory,
    }));
const gateStageTable = {
  "guard-ledgers": (c: StageContext): GateStage[] => [
    nodeCheck(
      "guard ledgers",
      "scripts/check-guard-exceptions.ts",
      c.ci ? [] : ["--base", c.comparison!],
    ),
  ],
  // Growth is compared with main's last green commit there, so it stays red until it is gone.
  "data-paths": ciOnly((): GateStage[] => [nodeCheck("data paths", "scripts/check-data-paths.ts")]),
  "openings-ledger": (c: StageContext): GateStage[] => [
    nodeCheck(
      "openings ledger",
      "scripts/check-openings-ledger.ts",
      c.ci ? [] : ["--base", c.comparison!],
    ),
  ],
  "runtime-cycles": ciOnly((): GateStage[] => [
    nodeCheck("runtime cycle ratchet", "scripts/check-runtime-cycles.ts"),
  ]),
  "refusal-words": (c: StageContext): GateStage[] => [
    nodeCheck(
      "refusal words",
      "scripts/check-refusal-words.ts",
      c.ci ? [] : ["--base", c.comparison!],
    ),
  ],
  "owner-map": (c: StageContext): GateStage[] => [
    nodeCheck("owner map", "scripts/check-owner-map.ts", c.ci ? [] : ["--base", c.comparison!]),
  ],
  sentences: (c: StageContext): GateStage[] => [
    nodeCheck(
      "sentences",
      "scripts/check-sentences.ts",
      c.comparison ? ["--base", c.comparison] : [],
    ),
  ],
  "imported-lock": (): GateStage[] => [
    nodeCheck("imported lock", "scripts/imported-lock.ts", ["--check"]),
  ],
  "css-motion": (): GateStage[] => [nodeCheck("css motion", "scripts/check-css-motion.ts")],
  "css-tokens": (): GateStage[] => [nodeCheck("css theme tokens", "scripts/check-css-tokens.ts")],
  "generated-tokens": (): GateStage[] => [
    nodeCheck("generated theme tokens", "scripts/generate-theme-tokens.ts", ["--check"]),
  ],
  "doc-paths": (): GateStage[] => [nodeCheck("doc paths", "scripts/check-doc-paths.ts")],
  // The registry's advisories over the shipped dependencies: CI on every run, since one published
  // since the last run reaches main too; a ship only when its diff changes the lockfile.
  "dependency-advisories": (c: StageContext): GateStage[] =>
    c.ci || c.changed.includes("pnpm-lock.yaml")
      ? [nodeCheck("dependency advisories", "scripts/check-dependency-advisories.ts")]
      : [],
  "web-build": ciOnly((c): GateStage[] => [deployedBuild(c.root, buildStages[0]!.stage)]),
  // CI splits it over jobs of its own: each builds the web pages that KIT_RENDER_SHARD's part opens.
  "kit-render": ciOnly((c): GateStage[] => [
    kitShardOpensApp(process.env.KIT_RENDER_SHARD)
      ? deployedBuild(c.root, buildStages[0]!.stage)
      : buildPass(deployedBuild(c.root, buildStages[0]!.stage), "design"),
    // Kit render drives Chrome for Testing, which a fresh CI runner lacks; a cached one is kept.
    nodeCheck("test browser", "apps/web/test/testBrowser.ts"),
    nodeCheck(kitRenderName, kitRenderScript),
  ]),
  // A ship counts what its diff can change: the count's order is its own, so the laptop's verdict is
  // CI's. The build beside it leaves out the design pages, which no opening loads, and keeps the
  // React Compiler's output, so it takes seconds.
  "openings-count": (c: StageContext): GateStage[] => {
    const build = deployedBuild(c.root, buildStages[0]!.stage);
    const count = nodeCheck("openings count", "scripts/opening-count.ts");
    if (c.ci)
      return [
        buildPass(build, "app"),
        nodeCheck("test browser", "apps/web/test/testBrowser.ts"),
        count,
      ];
    return changesOpenings(c.paths, c.packages)
      ? [
          {
            ...count,
            args: [...count.args, "--build"],
            env: {
              ...build.env,
              VITE_DESIGN_HARNESS: "",
              MATE_REACT_COMPILER_CACHE: "build/react-compiler",
            },
          },
        ]
      : [];
  },
  t1: ciOnly((): GateStage[] => [nodeCheck("t1", "scripts/t1.ts")]),
  "unit-witness-replay": (c: StageContext): GateStage[] => {
    if (!c.ci && !c.unitReplays.length) return [];
    const base = c.ci ? (process.env.T1_BASE ?? "") : c.comparison!;
    return [
      nodeCheck("unit witness replay", "scripts/t1.ts", [
        "replay",
        base === "0".repeat(40) ? "origin/main" : base,
        ...c.unitReplays,
      ]),
    ];
  },
  files: (c: StageContext): GateStage[] =>
    c.existing.length
      ? [
          {
            name: "check touched files",
            command: "vp",
            args: ["check", "--no-error-on-unmatched-pattern", ...c.existing],
          },
        ]
      : [],
  // A ship typechecks the packages its diff touches and those that depend on them.
  typecheck: (c: StageContext): GateStage[] =>
    typecheckStages(c.ci ? c.packages : typecheckPackages(c.changed, c.packages)),
  "server-build": ciOnly((): GateStage[] => [buildStages[1]!.stage]),
  // The workflows' schema: CI's Check lints them always, a ship only when its diff touches one;
  // no other file can break it, and a Mate's container has no Go to run it with.
  "workflow-schema": (c: StageContext): GateStage[] =>
    c.ci || c.existing.some((path) => path.startsWith(".github/workflows/"))
      ? [
          {
            name: "workflow schema",
            command: "go",
            args: [
              "run",
              "github.com/rhysd/actionlint/cmd/actionlint@v1.7.12",
              "-shellcheck=",
              "-pyflakes=",
              ...NodeFS.readdirSync(NodePath.join(c.root, ".github/workflows"))
                .filter((file) => /\.ya?ml$/u.test(file))
                .map((file) => `.github/workflows/${file}`),
            ],
          },
        ]
      : [],
  "lockfile-policy": ciOnly((): GateStage[] => [
    {
      name: "lockfile policy",
      command: "vp",
      args: ["install", "--frozen-lockfile", "--lockfile-only", "--ignore-scripts"],
      env: {
        PNPM_CONFIG_TRUST_LOCKFILE: "false",
        PNPM_CONFIG_CACHE_DIR: NodePath.join(NodeOS.tmpdir(), `mate-lock-policy-${process.pid}`),
        MATE_LOCK_POLICY_METADATA: lockPolicyMetadata(),
      },
    },
  ]),
  "package-shells": (): GateStage[] => [
    nodeCheck("package shells", "-e", [
      `const fs = require("node:fs"), cp = require("node:child_process"); if (cp.execFileSync("git", ["ls-files", "packages/ssh", "packages/tailscale"], {encoding:"utf8"}).trim() || fs.existsSync("packages/ssh") || fs.existsSync("packages/tailscale")) { console.error("packages/ssh and packages/tailscale were deleted at the freeze"); process.exit(1); }`,
    ]),
  ],
  "pr-assets": (): GateStage[] => [
    nodeCheck("PR assets", "-e", [
      `const cp = require("node:child_process"); const files = cp.execFileSync("git", ["ls-files", ".github/pr-assets"], {encoding:"utf8"}).trim(); if (files) { console.error("PR evidence must be uploaded to GitHub, not committed:\\n" + files); process.exit(1); }`,
    ]),
  ],
  // What people's computers run beside the connector's program: its own Go, built only when it is published.
  "connector-tunnel": (c: StageContext): GateStage[] =>
    c.ci || c.existing.some((path) => path.startsWith("apps/computer-tunnel/"))
      ? [
          {
            name: "connector tunnel",
            command: "go",
            args: ["-C", "apps/computer-tunnel", "test", "./..."],
          },
        ]
      : [],
  "rust-format": ciOnly((): GateStage[] => [
    {
      name: "resource monitor formatting",
      command: "cargo",
      args: ["fmt", "--manifest-path", "native/resource-monitor/Cargo.toml", "--", "--check"],
    },
  ]),
  "rust-test": ciOnly((): GateStage[] => [
    {
      name: "resource monitor tests",
      command: "cargo",
      args: ["test", "--locked", "--manifest-path", "native/resource-monitor/Cargo.toml"],
    },
  ]),
} satisfies Record<string, (context: StageContext) => GateStage[]>;
type StageId = keyof typeof gateStageTable;
/**
 * `--item`: a part checks its own items with these stages, the typecheck of its touched packages
 * and `t1 units`; guard ledgers and witness replay stay with the ship's gate, the rest with CI.
 */
const itemStageIds: ReadonlyArray<StageId> = ["sentences", "files", "owner-map", "typecheck"];

/** Every command in a required job must invoke one of the gate's own stages. */
export function invalidCiSteps(workflow: string): string[] {
  const parsed = parseYaml(workflow) as {
    jobs?: Record<string, { steps?: Array<{ name?: string; run?: unknown }> }>;
  };
  return checkJobIds.flatMap((job) => {
    const steps = parsed.jobs?.[job]?.steps;
    if (!steps) return [`${job}: missing job or steps`];
    return steps.flatMap((step) => {
      if (step.run === undefined) return [];
      const stage =
        typeof step.run === "string"
          ? /^node scripts\/gate-changed\.ts --stage ([a-z0-9-]+)$/u.exec(step.run.trim())?.[1]
          : undefined;
      return stage && Object.hasOwn(gateStageTable, stage)
        ? []
        : [`${job}: ${step.name ?? "unnamed run"}`];
    });
  });
}

/** The steps CI's `--stage <id>` runs, over the whole tracked tree. */
export function ciStageSteps(
  root: string,
  id: StageId,
  tracked: ReadonlyArray<string>,
): GateStage[] {
  return gateStageTable[id]({
    root,
    comparison: id === "sentences" ? process.env.PR_BASE || undefined : undefined,
    existing: tracked,
    paths: [],
    changed: [],
    packages: workspacePackages(root),
    ci: true,
    unitReplays: [],
  });
}

export function selectGateSteps(
  graph: ReturnType<typeof buildGateGraph>,
  {
    comparison,
    existing,
    paths,
    changed = paths,
    tests,
    unitReplays = [],
    item,
  }: {
    readonly comparison: string;
    readonly existing: ReadonlyArray<string>;
    readonly paths: ReadonlyArray<string>;
    /** Every changed path, comment-only edits too (the typecheck's selection); `paths` by default. */
    readonly changed?: ReadonlyArray<string>;
    /** Test suites and test machinery run only when asked (`--tests`). */
    readonly tests: boolean;
    /** Unit files whose witnesses the gate replays (`unitReplaySelection` in `t1.ts`). */
    readonly unitReplays?: ReadonlyArray<string>;
    /**
     * Present (`--item`, `--join`): T1's cases of those of T1's unit files (`units`) that the diff
     * changes or that import a changed file, after the item check's stages (`itemStageIds`) or,
     * with `join`, all of the ship's.
     */
    readonly item?: { readonly units: ReadonlyArray<string>; readonly join?: boolean };
  },
) {
  const { workspace, units, related } = graph;
  const context: StageContext = {
    root: graph.root,
    comparison,
    existing,
    paths,
    changed,
    packages: workspace,
    ci: false,
    unitReplays,
  };
  if (item) {
    const t1Units = new Set(item.units);
    const touchedUnits = [...new Set([...paths, ...(related?.select(paths) ?? [])])]
      .filter((file) => t1Units.has(file))
      .sort();
    const steps = item.join
      ? Object.values(gateStageTable).flatMap((make) => make(context))
      : itemStageIds.flatMap((id) => gateStageTable[id](context));
    if (touchedUnits.length)
      steps.push(nodeCheck(t1UnitsName, "scripts/t1.ts", ["units", ...touchedUnits]));
    return { steps, ownedUnits: [], stopsTheRest: new Set<string>() };
  }
  const steps = Object.values(gateStageTable).flatMap((make) => make(context));
  if (!tests) return { steps, ownedUnits: [], stopsTheRest: stopsTheRestWhenRed };
  // Explicit owned files avoid Vitest's manifest/lockfile fallback to full suites.
  const manifestPaths = new Set(paths.filter(packageManifest));
  // A lockfile has no package-local owner. It never promotes the entire workspace's units;
  // tests owned by accompanying source edits still run.
  const manifestOwners = workspace.filter((pkg) =>
    manifestPaths.has(`${pkg.directory}/package.json`),
  );
  const moduleName = (file: string) =>
    NodePath.posix.basename(file).replace(/(?:\.(?:test|spec))?\.[cm]?[jt]sx?$/u, "");
  const packageOwner = (file: string) =>
    workspace.find((pkg) => file.startsWith(`${pkg.directory}/`))?.directory ?? ".";
  const changedModules = paths.filter(
    (file) => sourceFile.test(file) && !/\.(?:test|spec)\.[cm]?[jt]sx?$/u.test(file),
  );
  const ownedUnits = [
    ...new Set([
      ...(related
        ?.select(paths.filter((path) => !manifestPaths.has(path)))
        .filter((file) => units.includes(file)) ?? []),
      ...units.filter((file) =>
        changedModules.some(
          (module) =>
            packageOwner(file) === packageOwner(module) && moduleName(file) === moduleName(module),
        ),
      ),
      ...units.filter((file) => manifestOwners.some((pkg) => file.startsWith(`${pkg.directory}/`))),
    ]),
  ];
  if (existing.some((path) => /\.test\.tsx?$/u.test(path) && units.includes(path)))
    steps.push({
      name: "witness replay",
      command: "node",
      args: ["scripts/witness-replay.ts", "--changed", comparison],
    });
  steps.push(...testStages(ownedUnits, workspace));
  return { steps, ownedUnits, stopsTheRest: stopsTheRestWhenRed };
}

/** Run each unit under its package and Vitest config. */
export function testStages(
  testFiles: ReadonlyArray<string>,
  workspace: ReadonlyArray<GatePackage>,
): GateStage[] {
  const steps: GateStage[] = [];
  const units = testFiles.filter((file) => !file.startsWith(`${webTestRoot}/`));
  const consumers = [
    { directory: ".", name: "root tests", typecheck: false },
    ...relatedTestPackages(workspace),
  ];
  for (const pkg of consumers) {
    const own = units.filter((file) =>
      pkg.directory === "."
        ? !consumers.slice(1).some((consumer) => file.startsWith(`${consumer.directory}/`))
        : file.startsWith(`${pkg.directory}/`),
    );
    if (own.length)
      steps.push({
        name: `related ${pkg.name}`,
        command: "vp",
        cwd: pkg.directory,
        args: [
          "test",
          "run",
          "--maxWorkers",
          String(laptopRunWorkers),
          // L2's selected server files share the run's workers rather than full-suite serialization.
          ...(pkg.directory === "apps/server" ? ["--fileParallelism"] : []),
          ...own.map((file) => NodePath.posix.relative(pkg.directory, file)),
        ],
      });
  }
  return steps;
}

/** One stage's run as the gate records it. */
interface StageResult {
  readonly name: string;
  readonly status: number;
  readonly durationMs: number;
  readonly cpuSeconds?: number | undefined;
}

/**
 * A row of the checks log: time, who, `gate <stage>`, passed or caught, minutes, and the stage's
 * CPU seconds, empty when its shell wrote none. Time is logged, never a verdict.
 */
export function checksLogRow(time: string, who: string, result: StageResult): string {
  const outcome = result.status === 0 ? "passed" : "caught";
  const cpu = result.cpuSeconds === undefined ? "" : result.cpuSeconds.toFixed(2);
  return `${time}\t${who}\tgate ${result.name}\t${outcome}\t${(result.durationMs / 60_000).toFixed(3)}\t${cpu}\n`;
}

/**
 * One row per stage run in the laptop's log of check outcomes, when `MATE_GATE_CHECKS_LOG` names it
 * (bench ship sets it for a landing, with `MATE_GATE_CHECKS_WHO`). A failed write is ignored: the
 * log never stops a gate.
 */
function checkRow(result: StageResult) {
  const path = process.env.MATE_GATE_CHECKS_LOG;
  if (!path) return;
  const at = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  const zone =
    new Intl.DateTimeFormat("en-GB", { timeZoneName: "short" })
      .formatToParts(at)
      .find((part) => part.type === "timeZoneName")?.value ?? "";
  const time = `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())} ${pad(at.getHours())}:${pad(at.getMinutes())} ${zone}`;
  try {
    NodeFS.appendFileSync(
      path,
      checksLogRow(time, process.env.MATE_GATE_CHECKS_WHO ?? "gate", result),
    );
  } catch {
    // The log is the laptop's measure, never the gate's verdict.
  }
}

/** The environment a stage runs under; the witness replay runs its test files the same way. */
export function stageEnvironment(root: string, stage?: GateStage): NodeJS.ProcessEnv {
  return {
    ...process.env,
    PATH: [NodePath.join(root, "node_modules/.bin"), process.env.PATH ?? ""].join(
      NodePath.delimiter,
    ),
    ...stage?.env,
  };
}

/**
 * The gate's autofix (`--fix`): writes only what follows mechanically from the diff, so a head red
 * on bookkeeping alone goes green without a builder round: the formatter runs on the touched files.
 * A sentence, a lint finding and a grown count stay the builder's: the gate reports them. It commits
 * nothing; the board's runner commits what it wrote and gates that head.
 */
function fixTree(root: string, existing: ReadonlyArray<string>): number {
  if (!existing.length) return 0;
  const result = NodeChildProcess.spawnSync(
    "vp",
    ["fmt", "--no-error-on-unmatched-pattern", ...existing],
    { cwd: root, stdio: "inherit" },
  );
  if (result.status !== 0) console.error("fix failed: formatter");
  return result.status === 0 ? 0 : 1;
}

/** The CLI for one worktree; resolves to the exit status. */
export async function runGate(root: string, args: ReadonlyArray<string>): Promise<number> {
  if (args.includes("--help")) {
    console.log(
      "Usage: node scripts/gate-changed.ts [--base origin/main] [--list] [--verbose] [--item | --join | --tests | --fix]\n" +
        "Default: the ship's gate, the cheap checks scoped to the diff that catch what CI would otherwise\n" +
        "turn red for everyone: sentences, touched files, owner map, guard ledgers, the\n" +
        "tree's static checks, typecheck of the touched packages and the replay of new or changed\n" +
        "witnesses, and the count of the openings when the web changed. T1, the other builds, the\n" +
        "lockfile policy, the runtime cycles and the data-path ledger\n" +
        "run only in CI on main (--stage).\n" +
        "--join runs the ship gate and the item check's T1 cases in one tree.\n" +
        "--tests adds changed-test witness replay and related units.\n" +
        "--item is a whole's part checking its items: sentences, touched files, owner map, typecheck of the\n" +
        "touched packages and T1's cases of the units the diff touches.\n" +
        "--fix writes only what follows from the diff and commits nothing: the formatter on the touched\n" +
        "files. The board's runner runs it and commits what it wrote before its gate.",
    );
    return 0;
  }
  const invalid = invalidCiSteps(
    NodeFS.readFileSync(NodePath.join(root, ".github/workflows/ci.yml"), "utf8"),
  );
  if (invalid.length) {
    console.error(
      `gate refused: required CI run steps must invoke a gate stage: ${invalid.join(", ")}`,
    );
    return 1;
  }
  if (args[0] === "--stage") {
    const id = args[1];
    if (args.length !== 2 || !id || !Object.hasOwn(gateStageTable, id))
      throw new Error("unknown gate stage");
    const tracked = NodeChildProcess.execFileSync("git", ["ls-files", "-z"], {
      cwd: root,
      encoding: "utf8",
    })
      .split("\0")
      .filter((path) => path && !path.startsWith("apps/desktop/"));
    for (const stage of ciStageSteps(root, id as StageId, tracked)) {
      const cache = stage.name === "lockfile policy" ? stage.env?.PNPM_CONFIG_CACHE_DIR : undefined;
      if (cache) prepareLockPolicyCache(cache, stage.env?.MATE_LOCK_POLICY_METADATA);
      let result: NodeChildProcess.SpawnSyncReturns<Buffer>;
      try {
        result = NodeChildProcess.spawnSync(stage.command, stage.args, {
          cwd: NodePath.join(root, stage.cwd ?? "."),
          env: stageEnvironment(root, stage),
          stdio: "inherit",
        });
      } finally {
        if (cache) NodeFS.rmSync(cache, { recursive: true, force: true });
      }
      if (result.error) console.error(result.error.message);
      if (result.signal) console.error(`${stage.name}: killed by ${result.signal}`);
      if (result.status !== 0) return result.status ?? 1;
    }
    return 0;
  }
  const stale = staleDependencies(root);
  if (stale) {
    console.error(`gate refused: ${stale}`);
    return 1;
  }
  const verbose = args.includes("--verbose");
  const tests = args.includes("--tests");
  let base = "origin/main";
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (
      arg === "--list" ||
      arg === "--verbose" ||
      arg === "--item" ||
      arg === "--join" ||
      arg === "--tests" ||
      arg === "--fix"
    )
      continue;
    if (arg === "--base") {
      const ref = args[++index];
      if (!ref || ref.startsWith("--")) throw new Error("--base needs a git ref");
      base = ref;
    } else {
      throw new Error(
        "Usage: node scripts/gate-changed.ts [--base origin/main] [--list] [--verbose] [--item | --join | --tests | --fix]",
      );
    }
  }
  const join = args.includes("--join");
  if (join && (args.includes("--item") || tests || args.includes("--fix")))
    throw new Error("Run --join without --item, --tests or --fix");
  const item = join || args.includes("--item");
  const fix = args.includes("--fix");
  if (fix && (item || args.includes("--list")))
    throw new Error("--fix repairs a branch before its gate: --item and --list are not");
  if (item && tests) throw new Error("--item is a part's check: --tests belongs to a maintainer");
  const comparison = comparisonBase(root, base);
  const [lane, baseTree] = await Promise.all([
    laneSnapshot(root, comparison),
    fix ? undefined : readGit(root, baseTreeArgs(comparison)).then(baseEntries),
  ]);
  const paths = lane.paths;
  if (paths.length === 0) {
    console.log("No changed files; no gates to run.");
    return 0;
  }
  // A path removed from the index can stay on disk as an ignored file: only files still in the
  // workspace are the lane's to check.
  const workspace = new Set(lane.inventory);
  const existing = paths.filter(
    (path) => workspace.has(path) && NodeFS.existsSync(NodePath.join(root, path)),
  );
  if (fix) return fixTree(root, existing);
  const meaningful = meaningfulChanges(root, comparison, paths, baseTree);
  const graph = buildGateGraph(root, meaningful.previous, meaningful.paths);
  const { steps, stopsTheRest } = selectGateSteps(graph, {
    comparison,
    existing,
    paths: meaningful.paths,
    changed: paths,
    tests,
    // Every change against the base counts, a comment-only owner edit too.
    unitReplays: item && !join ? [] : unitReplaySelection(root, paths),
    ...(item ? { item: { units: readUnits(root).flatMap((unit) => unit.files), join } } : {}),
  });
  if (join) console.log("Join runs the ship stages and reached T1 units. CI runs all of T1.");
  else if (item)
    console.log(
      `Item check: ${steps.map((step) => step.name).join(", ")}; the ship's gate and CI check the rest.`,
    );
  else
    console.log(
      "T1, the builds but the openings count's, the lockfile policy, runtime cycles and data paths run in CI, not here.",
    );
  if (args.includes("--list")) {
    console.log(`Diff from ${base}: ${paths.length} files`);
    for (const step of steps)
      console.log(
        `${step.name}: ${Object.entries(step.env ?? {})
          .map(([name, value]) => `${name}=${value} `)
          .join("")}${step.command} ${step.args.join(" ")}`,
      );
  } else {
    const gateStarted = Date.now();
    const results: StageResult[] = [];
    const logs = gateLogDirectory("gate-changed");
    const record = (result: (typeof results)[number]) => {
      results.push(result);
      checkRow(result);
    };
    const running = new Set<StageRun>();
    let ran = 0;
    let cases = 0;
    let stopReason = "";
    let interrupted = 0;
    const stopRunning = (reason: string, graceMs: number) => {
      stopReason ||= reason;
      for (const run of running) run.stop(graceMs);
    };
    // The stages that ended red, named with their logs on the gate's last stderr line.
    const red: Array<{ readonly index: number; readonly name: string; readonly logPath: string }> =
      [];
    // One stage's run; its block is printed and its result recorded when it ends, so stages that
    // run at once still print one whole block each. A stopped stage records no result: it did not
    // run, and the next gate runs it.
    const runStage = async (index: number, step: GateStage): Promise<number | undefined> => {
      const logPath = NodePath.join(logs, `${index + 1}.log`);
      const started = Date.now();
      const timingPath = NodePath.join(logs, `${index + 1}.timings.jsonl`);
      const cpuPath = NodePath.join(logs, `${index + 1}.cpu`);
      const env: NodeJS.ProcessEnv = {
        ...stageEnvironment(root, step),
        MATE_GATE_TIMINGS: timingPath,
      };
      const { command, args } = measuredCommand(cpuPath, step.command, step.args);
      const run = runLoggedAsync(
        command,
        args,
        { cwd: NodePath.join(root, step.cwd ?? "."), env },
        logPath,
      );
      running.add(run);
      const status = await run.done;
      running.delete(run);
      if (status === "stopped") {
        console.log(`not run ${step.name} · stopped: ${stopReason}`);
        return undefined;
      }
      if (NodeFS.existsSync(timingPath)) {
        const risks = NodeFS.readFileSync(timingPath, "utf8")
          .trim()
          .split("\n")
          .filter(Boolean)
          .map((line) => JSON.parse(line) as TimeoutRisk);
        for (const risk of risks)
          console.log(
            `at-risk: ${risk.file} > ${risk.test}: ${risk.durationMs}ms / ${risk.timeoutMs}ms`,
          );
      }
      record({
        name: step.name,
        status,
        durationMs: Date.now() - started,
        cpuSeconds: stageCpuSeconds(cpuPath),
      });
      const output = NodeFS.readFileSync(logPath, "utf8");
      if (verbose) process.stdout.write(output);
      // A green stage prints its one line only with --verbose; the gate's last line counts it.
      if (verbose || status !== 0)
        console.log(
          stageSummary(
            step.name,
            status,
            Date.now() - started,
            output,
            step.args.filter((arg) => /\.[cm]?[jt]sx?$|\.md$/u.test(arg)).length,
          ),
        );
      if (status !== 0) {
        console.error(failureSummary(output, logPath));
        red.push({ index, name: step.name, logPath });
      } else {
        ran += 1;
        cases += caseCount(output);
      }
      return status;
    };
    const pending = steps.map((step, index) => ({ index, step }));
    // Every stage must pass. The first phase runs concurrently unless one of `stopsTheRest`
    // ends red. The exclusive sequence starts after it passes, or after it ends when no red
    // stops the rest. A signal to the gate
    // stops the stages too: each runs in its own process group, out of reach
    // of a signal sent to the gate's. Only a SIGKILL of the gate leaves them running to their end.
    const forwarded = ["SIGINT", "SIGTERM", "SIGHUP"] as const;
    const onSignal = (signal: NodeJS.Signals) => {
      interrupted ||= 128 + NodeOS.constants.signals[signal];
      stopRunning(`the gate got ${signal}`, signalledStopGraceMs);
    };
    for (const signal of forwarded) process.on(signal, onSignal);
    let status = 0;
    try {
      const concurrent = await Promise.all(
        pending
          .filter(({ step }) => !exclusiveStage(step.name))
          .map(async ({ index, step }) => {
            const code = await runStage(index, step);
            if (code !== undefined && code !== 0 && stopsTheRest.has(step.name))
              stopRunning(`${step.name} is red`, redStopGraceMs);
            return code;
          }),
      );
      status = interrupted || (concurrent.find((code) => code !== undefined && code !== 0) ?? 0);
      const runsAll = stopsTheRest.size === 0;
      for (const { index, step } of pending.filter(({ step }) => exclusiveStage(step.name))) {
        if (interrupted || (status !== 0 && !runsAll)) break;
        status = (await runStage(index, step)) || status;
      }
      status = interrupted || status;
    } finally {
      for (const signal of forwarded) process.off(signal, onSignal);
    }
    const stageMs = results.reduce((sum, result) => sum + result.durationMs, 0);
    const verdict = (word: "ok" | "FAIL") =>
      `gate ${word} · ${ran} stages passed, ${red.length} failed${cases ? ` · ${cases} cases` : ""} · ${((Date.now() - gateStarted) / 1000).toFixed(2)}s wall · ${(stageMs / 1000).toFixed(2)}s of stage time${word === "ok" ? "" : ` · logs ${logs}`}`;
    if (status !== 0) {
      console.log(verdict("FAIL"));
      // The last stderr line: `land.ts` names these stages in its `gate` refusal.
      if (red.length > 0)
        console.error(
          `gate red: ${red
            .toSorted((left, right) => left.index - right.index)
            .map(({ name, logPath }) => `${name} (${logPath})`)
            .join("; ")}`,
        );
      return status;
    }
    // A green gate's logs have no reader, so they leave with it.
    console.log(verdict("ok"));
    removeGateLogs(logs);
  }
  return 0;
}

if (import.meta.main)
  process.exit(await runGate(NodePath.resolve(import.meta.dirname, ".."), process.argv.slice(2)));
