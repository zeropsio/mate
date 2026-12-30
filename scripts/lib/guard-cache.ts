// @effect-diagnostics nodeBuiltinImport:off -- The guard CLI's synchronous filesystem cache.
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeModule from "node:module";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import {
  DESIGN_SOURCE,
  readWebModuleGraph,
  WEB_SOURCE,
  type WebModuleGraph,
} from "@t3tools/oxlint-plugin-t3code/kitModules";
import { ownerMapAnswer } from "@t3tools/oxlint-plugin-t3code/ownerMapView";
import { missingKitCoverage } from "@t3tools/oxlint-plugin-t3code/rules/kit-module-shown";
import { PROTECTED_ROOTS } from "@t3tools/oxlint-plugin-t3code/rules/no-infinite-motion";
import { surfacesWithoutFlow } from "@t3tools/oxlint-plugin-t3code/rules/surface-in-flow";
import { isPureZone } from "@t3tools/oxlint-plugin-t3code/rules/zerops-runtime-zones";
import { shadcnComponentsIn } from "@t3tools/oxlint-plugin-t3code/shadcnGuard";
import { isPlainStringLiteral } from "@t3tools/oxlint-plugin-t3code/zoneSource";
import { parseSync } from "oxc-parser";
import * as Schema from "effect/Schema";

const CachedFileSchema = Schema.Struct({
  key: Schema.String,
  digest: Schema.String,
  findings: Schema.Array(
    Schema.Struct({ ruleName: Schema.String, kind: Schema.String, fingerprint: Schema.String }),
  ),
});
const decodeCachedFile = Schema.decodeUnknownSync(Schema.fromJsonString(CachedFileSchema));
export type CachedGuardFinding = (typeof CachedFileSchema.Type)["findings"][number];

const PackageSchema = Schema.Struct({
  name: Schema.String,
  dependencies: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  optionalDependencies: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  peerDependencies: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  exports: Schema.optional(Schema.Unknown),
});
const decodePackage = Schema.decodeUnknownSync(Schema.fromJsonString(PackageSchema));
const decodeExport = Schema.decodeUnknownSync(
  Schema.Union([Schema.String, Schema.Struct({ import: Schema.String })]),
);
const decodeConfig = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      jsPlugins: Schema.optional(
        Schema.Array(
          Schema.Union([
            Schema.String,
            Schema.Struct({ name: Schema.String, specifier: Schema.String }),
          ]),
        ),
      ),
      options: Schema.optional(
        Schema.Struct({
          typeAware: Schema.optional(Schema.Boolean),
          typeCheck: Schema.optional(Schema.Boolean),
        }),
      ),
    }),
  ),
);

const packageAt = (from: string, name: string): string | undefined => {
  for (let directory = from; ; directory = NodePath.dirname(directory)) {
    const manifest = NodePath.join(directory, "node_modules", name, "package.json");
    if (NodeFS.existsSync(manifest)) return NodeFS.realpathSync(manifest);
    if (directory === NodePath.dirname(directory)) return undefined;
  }
};
const packageName = (specifier: string) =>
  specifier
    .split("/")
    .slice(0, specifier.startsWith("@") ? 2 : 1)
    .join("/");
/** Hash installed package bytes, including transitive implementations, once per dependency tree. */
const hashPackageTrees = (manifests: ReadonlyArray<string>, strict = false): string => {
  const hash = NodeCrypto.createHash("sha256");
  const visited = new Set<string>();
  const visit = (manifest: string) => {
    if (visited.has(manifest)) return;
    visited.add(manifest);
    const root = NodePath.dirname(manifest);
    const metadata = decodePackage(NodeFS.readFileSync(manifest, "utf8"));
    const walk = (directory: string) => {
      for (const entry of NodeFS.readdirSync(directory, { withFileTypes: true }).toSorted((a, b) =>
        a.name.localeCompare(b.name),
      )) {
        if (entry.name === "node_modules" || entry.name === ".git") continue;
        const file = NodePath.join(directory, entry.name);
        if (entry.isDirectory()) walk(file);
        else if (entry.isSymbolicLink() && strict)
          throw new Error(`Cannot fingerprint linked package input ${file}`);
        else if (entry.isFile()) {
          const bytes = NodeFS.readFileSync(file);
          hash
            .update(
              JSON.stringify([
                `${metadata.name}/${NodePath.relative(root, file)}`,
                NodeFS.statSync(file).mode & 0o111,
                bytes.length,
              ]),
            )
            .update(bytes);
        }
      }
    };
    walk(root);
    for (const name of Object.keys({
      ...metadata.dependencies,
      ...metadata.optionalDependencies,
      ...metadata.peerDependencies,
    }).toSorted()) {
      const dependency = packageAt(root, name);
      if (dependency !== undefined) visit(dependency);
      else if (Object.hasOwn(metadata.dependencies ?? {}, name))
        throw new Error(`Missing guard dependency ${name}`);
    }
  };
  for (const manifest of manifests) visit(NodeFS.realpathSync(manifest));
  return hash.digest("hex");
};

const hashPackageTree = (manifest: string): string => hashPackageTrees([manifest]);

const moduleSpecifiers = (file: string, source: string) => {
  const parsed = parseSync(file, source);
  if (parsed.errors.length > 0) throw new Error(`Cannot hash guard imports in ${file}`);
  const staticSpecifiers = [
    ...parsed.module.staticImports.map((item) => item.moduleRequest.value),
    ...parsed.module.staticExports.flatMap((item) =>
      item.entries.flatMap((entry) =>
        entry.moduleRequest === null ? [] : [entry.moduleRequest.value],
      ),
    ),
  ];
  return {
    dynamic: parsed.module.dynamicImports.length > 0,
    static: staticSpecifiers,
    literalSpecifiers: staticSpecifiers.concat(
      parsed.module.dynamicImports.flatMap(({ moduleRequest }) => {
        const argument = source.slice(moduleRequest.start, moduleRequest.end);
        return isPlainStringLiteral(argument) ? [argument.slice(1, -1)] : [];
      }),
    ),
  };
};

export const hashGuardSource = (file: string): string =>
  NodeCrypto.createHash("sha256").update(NodeFS.readFileSync(file)).digest("hex");

const decodeObject = Schema.decodeUnknownSync(Schema.Record(Schema.String, Schema.Unknown));
const decodePaths = Schema.decodeUnknownSync(
  Schema.Record(Schema.String, Schema.Array(Schema.String)),
);
const readJsonc = (file: string) =>
  decodeObject(
    JSON.parse(
      NodeFS.readFileSync(file, "utf8")
        .replace(
          /("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//gu,
          (match, quoted: string | undefined) => quoted ?? "",
        )
        .replace(
          /("(?:\\.|[^"\\])*")|,\s*([}\]])/gu,
          (match, quoted: string | undefined, ending: string | undefined) =>
            quoted ?? ending ?? match,
        ),
    ),
  );
const pickExport = (value: unknown): string | undefined => {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = pickExport(item);
      if (found !== undefined) return found;
    }
    return undefined;
  }
  if (value === null || typeof value !== "object") return undefined;
  const record = decodeObject(value);
  for (const key of ["import", "default", "require", "node", "types", ...Object.keys(record)]) {
    const found = pickExport(record[key]);
    if (found !== undefined) return found;
  }
  return undefined;
};
const matchPath = (pattern: string, value: string): string | undefined => {
  const star = pattern.indexOf("*");
  if (star === -1) return pattern === value ? "" : undefined;
  const start = pattern.slice(0, star),
    end = pattern.slice(star + 1);
  return value.startsWith(start) && value.endsWith(end)
    ? value.slice(start.length, value.length - end.length)
    : undefined;
};

// The rules that walk an import closure step only into the repository's own web and client-runtime
// modules; any other import they judge by its specifier, which stands in the importing file.
const WALKED_IMPORT = /^(?:\.|~\/|@t3tools\/client-runtime\/)/u;

/**
 * What the file rules read of one file: its own bytes, and of everything else only the answer the
 * rules take from it (the owner map's lines its words name, the design component each of its JSX
 * names is, the modules a flow imports). A landing elsewhere that leaves those answers as they were
 * keeps the file's findings. Bytes of other files key only a file whose rule walks its imports, a
 * flow that names the contracts, and the web client by its theme.
 */
export const makeGuardSourceHasher = (cwd: string, paths: ReadonlyArray<string>) => {
  const nodes = new Map<
    string,
    { readonly hash: string; readonly dependencies: ReadonlyArray<string> }
  >();
  const projects = new Map<
    string,
    {
      readonly root: string;
      readonly paths: ReadonlyArray<{
        readonly pattern: string;
        readonly base: string;
        readonly targets: ReadonlyArray<string>;
      }>;
    }
  >();
  const themeInputs = new Set<string>();
  // One run reads a fixed tree: each manifest is parsed once and each import is resolved once per
  // directory, instead of once per importing file (a package.json with a large exports map was
  // re-read and re-scanned for every import of that package).
  const manifests = new Map<string, Record<string, unknown>>();
  const readManifest = (file: string) => {
    const hit = manifests.get(file);
    if (hit !== undefined) return hit;
    const value = readJsonc(file);
    manifests.set(file, value);
    return value;
  };
  const resolutions = new Map<string, ReadonlyArray<string>>();

  // The first existing file is the resolution. Guard rules disagree on TypeScript sibling order
  // (shadcn reads `.tsx` first, protected-roots-render-only `.ts` first), so when an extensionless
  // candidate resolved to one of them, the other existing one follows and the cache key covers both.
  const localFiles = (
    candidate: string,
    extensions: ReadonlyArray<string> = [".tsx", ".ts", ".jsx", ".js", ".mjs", ".cjs", ".css"],
  ): ReadonlyArray<string> => {
    const extension = NodePath.extname(candidate);
    const swapped = {
      ".js": [".ts", ".tsx"],
      ".jsx": [".tsx"],
      ".mjs": [".mts", ".ts"],
      ".cjs": [".cts", ".ts"],
    };
    const alternatives = [
      candidate,
      ...(swapped[extension as keyof typeof swapped] ?? []).map(
        (suffix) => candidate.slice(0, -extension.length) + suffix,
      ),
      // Match shadcn's extension priority and try every file before directory indexes.
      ...extensions.map((suffix) => candidate + suffix),
      ...extensions.map((suffix) => NodePath.join(candidate, `index${suffix}`)),
    ];
    const isFile = (file: string) => NodeFS.existsSync(file) && NodeFS.statSync(file).isFile();
    const first = alternatives.find(isFile);
    if (first === undefined) return [];
    const siblings = [".tsx", ".ts"]
      .filter((suffix) => extensions.includes(suffix))
      .map((suffix) => candidate + suffix);
    return siblings.includes(first)
      ? [first, ...siblings.filter((file) => file !== first && isFile(file))]
      : [first];
  };
  const projectOf = (file: string) => {
    let root = NodePath.dirname(file);
    while (!NodeFS.existsSync(NodePath.join(root, "package.json"))) {
      if (root === cwd || root === NodePath.dirname(root)) break;
      root = NodePath.dirname(root);
    }
    const hit = projects.get(root);
    if (hit !== undefined) return hit;
    const aliases: Array<{ pattern: string; base: string; targets: ReadonlyArray<string> }> = [];
    const configs = new Set<string>();
    const readConfig = (filename: string) => {
      if (!NodeFS.existsSync(filename) || configs.has(filename)) return;
      configs.add(filename);
      themeInputs.add(filename);
      const config = readManifest(filename);
      if (typeof config.extends === "string") {
        let parent: string | undefined;
        if (config.extends.startsWith("."))
          parent = localFiles(NodePath.resolve(NodePath.dirname(filename), config.extends), [
            ".json",
          ])[0];
        else {
          try {
            parent = NodeModule.createRequire(filename).resolve(config.extends);
          } catch (error) {
            if (
              !(error instanceof Error) ||
              !("code" in error) ||
              error.code !== "MODULE_NOT_FOUND"
            )
              throw error;
          }
        }
        if (parent !== undefined) readConfig(parent);
      }
      if (config.compilerOptions !== undefined) {
        const compiler = decodeObject(config.compilerOptions);
        const base = NodePath.resolve(
          NodePath.dirname(filename),
          typeof compiler.baseUrl === "string" ? compiler.baseUrl : ".",
        );
        for (const [pattern, targets] of Object.entries(decodePaths(compiler.paths ?? {})))
          aliases.push({ pattern, base, targets });
      }
    };
    readConfig(NodePath.join(root, "tsconfig.json"));
    const project = { root, paths: aliases.toReversed() };
    projects.set(root, project);
    return project;
  };
  const selfPackageAt = (from: string, name: string): string | undefined => {
    for (let directory = from; ; directory = NodePath.dirname(directory)) {
      const manifest = NodePath.join(directory, "package.json");
      if (NodeFS.existsSync(manifest))
        return readManifest(manifest).name === name ? manifest : undefined;
      if (directory === NodePath.dirname(directory)) return undefined;
    }
  };
  // Resolution reads only the importing file's directory, so that directory keys the answer.
  const resolve = (specifier: string, file: string): ReadonlyArray<string> => {
    const key = `${NodePath.dirname(file)}\0${specifier}`;
    const hit = resolutions.get(key);
    if (hit !== undefined) return hit;
    const resolved = resolveUncached(specifier, file);
    resolutions.set(key, resolved);
    return resolved;
  };
  const resolveUncached = (specifier: string, file: string): ReadonlyArray<string> => {
    if (NodeModule.isBuiltin(specifier)) return [];
    const project = projectOf(file);
    const candidates: Array<string> = [];
    // The manifest an import resolves through decides it as much as the file it names.
    const through: Array<string> = [];
    if (specifier.startsWith("."))
      candidates.push(NodePath.resolve(NodePath.dirname(file), specifier));
    else if (NodePath.isAbsolute(specifier)) candidates.push(specifier);
    else {
      for (const alias of project.paths) {
        const captured = matchPath(alias.pattern, specifier);
        if (captured !== undefined)
          candidates.push(
            ...alias.targets.map((target) =>
              NodePath.resolve(alias.base, target.replaceAll("*", captured)),
            ),
          );
      }
      if (/^[@~]\//u.test(specifier))
        candidates.push(
          NodePath.join(project.root, specifier.slice(2)),
          NodePath.join(project.root, "src", specifier.slice(2)),
        );
      else {
        const packageImport = specifier.startsWith("#");
        const name = packageName(specifier);
        const manifest = packageImport
          ? NodePath.join(project.root, "package.json")
          : (selfPackageAt(project.root, name) ??
            selfPackageAt(NodePath.dirname(file), name) ??
            packageAt(project.root, name) ??
            packageAt(NodePath.dirname(file), name));
        if (manifest !== undefined && NodeFS.existsSync(manifest)) {
          through.push(manifest);
          const metadata = readManifest(manifest);
          const subpath = specifier.slice(name.length);
          const mappings = packageImport
            ? decodeObject(metadata.imports ?? {})
            : typeof metadata.exports === "string"
              ? { ".": metadata.exports }
              : decodeObject(metadata.exports ?? {});
          for (const key of Object.keys(mappings)
            .filter((key) => key.startsWith(".") || key.startsWith("#"))
            .toSorted((a, b) => b.length - a.length)) {
            const captured = matchPath(
              key,
              packageImport ? specifier : subpath === "" ? "." : `.${subpath}`,
            );
            const target = pickExport(mappings[key]);
            if (captured !== undefined && target !== undefined)
              candidates.push(
                NodePath.resolve(NodePath.dirname(manifest), target.replaceAll("*", captured)),
              );
          }
          if (!packageImport)
            candidates.push(
              NodePath.join(
                NodePath.dirname(manifest),
                subpath ||
                  (typeof metadata.module === "string"
                    ? metadata.module
                    : typeof metadata.main === "string"
                      ? metadata.main
                      : "index.js"),
              ),
            );
        }
      }
    }
    const files = candidates
      .map((candidate) => localFiles(candidate))
      .find((found) => found.length > 0);
    return [...(files ?? []), ...through];
  };
  const read = (file: string) => {
    if (nodes.has(file)) return;
    // No guard rule walks an installed package: a file in node_modules is keyed by its bytes.
    if (file.includes(`${NodePath.sep}node_modules${NodePath.sep}`)) {
      nodes.set(file, { hash: hashGuardSource(file), dependencies: [] });
      return;
    }
    const source = NodeFS.readFileSync(file, "utf8");
    // The imported implementation may resolve a previously absent import. Keep the raw
    // specifier in the hash, and rebuild the graph on every run instead of caching resolution.
    const specifiers = /\.[cm]?[jt]sx?$/u.test(file)
      ? moduleSpecifiers(file, source).literalSpecifiers.filter((specifier) =>
          WALKED_IMPORT.test(specifier),
        )
      : file.endsWith(".css")
        ? [...source.matchAll(/@(?:import|plugin|config)\s+["']([^"']+)["']/gu)].map(
            (match) => match[1]!,
          )
        : [];
    const dependencies = [...new Set(specifiers.flatMap((specifier) => resolve(specifier, file)))];
    nodes.set(file, { hash: hashGuardSource(file), dependencies });
    for (const dependency of dependencies) read(dependency);
  };
  // The shadcn rules find the web client's theme and aliases through these files by discovery, so
  // names count as well as bytes: adding or removing one invalidates the result.
  const skipped = new Set(["node_modules", "dist", "build", "out", "coverage", "public"]);
  const themeConfigs = new Set([
    "package.json",
    "components.json",
    "tsconfig.json",
    "jsconfig.json",
  ]);
  const walkTheme = (directory: string) => {
    for (const entry of NodeFS.readdirSync(directory, { withFileTypes: true })) {
      if (skipped.has(entry.name) || entry.name.startsWith(".")) continue;
      const file = NodePath.join(directory, entry.name);
      if (entry.isDirectory()) walkTheme(file);
      else if (entry.isFile() && (entry.name.endsWith(".css") || themeConfigs.has(entry.name)))
        themeInputs.add(file);
    }
  };
  const webRoot = NodePath.join(cwd, "apps/web");
  if (NodeFS.existsSync(webRoot)) {
    projectOf(NodePath.join(cwd, WEB_SOURCE, "main.tsx"));
    walkTheme(webRoot);
  }
  const theme = [...themeInputs];
  for (const input of theme) read(input);
  const contracts = ["@t3tools/contracts", "@t3tools/contracts/settings"].flatMap((specifier) =>
    resolve(specifier, NodePath.join(cwd, DESIGN_SOURCE, "flow.tsx")),
  );
  for (const file of contracts) read(file);
  const walksImports = (path: string) => PROTECTED_ROOTS.has(path) || isPureZone(path);
  for (const path of paths) if (walksImports(path)) read(NodePath.join(cwd, path));
  const identities = new Map(
    [...nodes.keys()].map((file) => [
      file,
      file.includes(`${NodePath.sep}node_modules${NodePath.sep}`)
        ? file.slice(file.indexOf(`${NodePath.sep}node_modules${NodePath.sep}`))
        : NodePath.relative(cwd, file),
    ]),
  );
  const identity = (file: string) => identities.get(file)!;
  // Import cycles share one dependency verdict. Collapse them once, then hash the DAG;
  // flattening every consumer's transitive graph repeats the same work thousands of times.
  const indices = new Map<string, number>();
  const low = new Map<string, number>();
  const stack: Array<string> = [];
  const onStack = new Set<string>();
  const components: Array<ReadonlyArray<string>> = [];
  const componentOf = new Map<string, number>();
  const connect = (file: string) => {
    const index = indices.size;
    indices.set(file, index);
    low.set(file, index);
    stack.push(file);
    onStack.add(file);
    for (const dependency of nodes.get(file)!.dependencies) {
      if (!indices.has(dependency)) {
        connect(dependency);
        low.set(file, Math.min(low.get(file)!, low.get(dependency)!));
      } else if (onStack.has(dependency))
        low.set(file, Math.min(low.get(file)!, indices.get(dependency)!));
    }
    if (low.get(file) === indices.get(file)) {
      const members: Array<string> = [];
      let member: string;
      do {
        member = stack.pop()!;
        onStack.delete(member);
        members.push(member);
        componentOf.set(member, components.length);
      } while (member !== file);
      components.push(members.toSorted((a, b) => identity(a).localeCompare(identity(b))));
    }
  };
  for (const file of nodes.keys()) if (!indices.has(file)) connect(file);
  const digests = new Map<number, string>();
  const componentHash = (id: number): string => {
    const hit = digests.get(id);
    if (hit !== undefined) return hit;
    const hash = NodeCrypto.createHash("sha256");
    const dependencies = new Set<number>();
    for (const file of components[id]!) {
      hash.update(JSON.stringify([identity(file), nodes.get(file)!.hash]));
      for (const dependency of nodes.get(file)!.dependencies) {
        const target = componentOf.get(dependency)!;
        if (target !== id) dependencies.add(target);
      }
    }
    hash.update(JSON.stringify([...dependencies].map(componentHash).toSorted()));
    const digest = hash.digest("hex");
    digests.set(id, digest);
    return digest;
  };
  const closureHash = (roots: ReadonlyArray<string>) =>
    NodeCrypto.createHash("sha256")
      .update(JSON.stringify(roots.map((file) => componentHash(componentOf.get(file)!)).toSorted()))
      .digest("hex");
  const themeHash = closureHash(theme);
  const contractsHash = closureHash(contracts);
  let graph: ReturnType<typeof readWebModuleGraph> | undefined;
  const flowImports = (path: string, source: string) => {
    const modules = (graph ??= readWebModuleGraph(cwd));
    return moduleSpecifiers(path, source).literalSpecifiers.map((specifier) =>
      specifier.startsWith("@t3tools/contracts")
        ? contractsHash
        : (modules.resolve(path, specifier) ?? null),
    );
  };
  /** The file's own bytes as `content`; `inputs` adds what the rules read elsewhere for it. */
  return (path: string): { readonly content: string; readonly inputs: string } => {
    const file = NodePath.join(cwd, path);
    const bytes = NodeFS.readFileSync(file);
    const source = bytes.toString("utf8");
    const content = NodeCrypto.createHash("sha256").update(bytes).digest("hex");
    const inputs = JSON.stringify([
      content,
      ownerMapAnswer(path, source),
      path.startsWith(WEB_SOURCE) ? [themeHash, shadcnComponentsIn(file, source)] : null,
      path.startsWith(DESIGN_SOURCE) ? flowImports(path, source) : null,
      walksImports(path) ? closureHash([file]) : null,
    ]);
    return { content, inputs };
  };
};

// These imports move with other people's landings. `makeGuardSourceHasher` keys each file by what
// its rules read through them, so the common key leaves them out.
const ANSWERED_PER_FILE = new Map([
  ["oxlint-plugin-t3code/ownerMapView.ts", /^\.\/ownerMap\.ts$/u],
  ["oxlint-plugin-t3code/rules/flow-renders-only.ts", /^@t3tools\/contracts(?:\/|$)/u],
]);

/** Hash the local import closure and installed external implementations, not just rule names. */
export const hashGuardContext = (options: {
  readonly cwd: string;
  readonly config: string;
  readonly version: string;
  readonly ruleNames: ReadonlyArray<string>;
}): string => {
  const hash = NodeCrypto.createHash("sha256");
  const visited = new Set<string>();
  const add = (label: string, bytes: string | Uint8Array) => {
    hash.update(JSON.stringify(label)).update("\0").update(bytes).update("\0");
  };
  // Version the record/derivation format independently of the lint executable.
  add("guard-cache-v1", JSON.stringify([options.ruleNames, options.version, process.version]));
  add("effective-config", options.config.replaceAll(options.cwd, "<repo>"));
  const implementation = NodeURL.fileURLToPath(import.meta.url);
  add("cache-implementation", NodeFS.readFileSync(implementation));
  add(
    "driver-implementation",
    NodeFS.readFileSync(
      NodePath.join(NodePath.dirname(implementation), "../check-guard-exceptions.ts"),
    ),
  );

  const visitPackage = (manifest: string) => {
    if (visited.has(manifest)) return;
    visited.add(manifest);
    add("external-implementation", hashPackageTree(manifest));
  };

  const visitModule = (filename: string) => {
    const file = NodeFS.realpathSync(filename);
    if (visited.has(file)) return;
    visited.add(file);
    const source = NodeFS.readFileSync(file, "utf8");
    const path = NodePath.relative(options.cwd, file);
    add(path, source);
    const specifiers = moduleSpecifiers(file, source);
    if (specifiers.dynamic) {
      throw new Error(`Guard cache cannot establish dynamic import closure in ${file}`);
    }
    for (const specifier of [...new Set(specifiers.static)].toSorted()) {
      if (NodeModule.isBuiltin(specifier) || ANSWERED_PER_FILE.get(path)?.test(specifier)) continue;
      if (specifier.startsWith(".")) {
        visitModule(NodeModule.createRequire(file).resolve(specifier));
        continue;
      }
      const manifest = packageAt(NodePath.dirname(file), packageName(specifier));
      if (manifest === undefined) throw new Error(`Missing guard dependency ${specifier}`);
      if (manifest.includes(`${NodePath.sep}node_modules${NodePath.sep}`)) {
        visitPackage(manifest);
      } else {
        // Workspace packages can expose only an ESM import condition; require.resolve cannot
        // resolve those exports. Read their declared source, keeping unrelated workspace bytes out.
        // Of the manifest only the module it names counts, and that module's path is in the key.
        const metadata = decodePackage(NodeFS.readFileSync(manifest, "utf8"));
        const subpath = specifier.slice(packageName(specifier).length);
        const exported = decodeExport(
          decodeObject(metadata.exports ?? {})[subpath === "" ? "." : `.${subpath}`],
        );
        const target = typeof exported === "string" ? exported : exported.import;
        visitModule(NodePath.resolve(NodePath.dirname(manifest), target));
      }
    }
  };
  const config = decodeConfig(options.config);
  if (config.options?.typeAware || config.options?.typeCheck) {
    throw new Error("Per-file guard caching requires AST-only lint configuration");
  }
  for (const plugin of config.jsPlugins ?? []) {
    if (typeof plugin !== "string") {
      // The plugin vite-plus adds itself: its path holds its version, and the config above holds the path.
      if (
        packageAt(options.cwd, plugin.name) === undefined ||
        !plugin.specifier.includes("/.pnpm/")
      )
        throw new Error("Unsupported guard plugin configuration");
      continue;
    }
    visitModule(NodePath.resolve(options.cwd, plugin));
  }
  return hash.digest("hex");
};

export type GraphGuardRule = "kit-module-shown" | "surface-in-flow";

export const isGraphGuardRule = (rule: string): rule is GraphGuardRule =>
  rule === "kit-module-shown" || rule === "surface-in-flow";

/**
 * A graph rule answers each file from the web import graph alone: which modules exist and what each
 * imports. That answer, not the text of every web source, keys the file, so an edit that changes no
 * import, and an import change that leaves a file's answer as it was, keeps the file's cached findings.
 */
export function graphGuardAnswers(
  rule: GraphGuardRule,
  graph: WebModuleGraph,
): (path: string) => string {
  if (rule === "kit-module-shown") {
    const missing = missingKitCoverage(graph);
    return (path) => JSON.stringify([rule, missing.get(path) ?? null]);
  }
  const missing = surfacesWithoutFlow(graph);
  return (path) => JSON.stringify([rule, missing.has(path)]);
}

export const guardCacheKey = (
  context: string,
  path: string,
  content: string,
  graphInputs?: string,
): string =>
  NodeCrypto.createHash("sha256")
    .update(JSON.stringify([context, path, content, graphInputs]))
    .digest("hex");

const recordDigest = (key: string, findings: ReadonlyArray<CachedGuardFinding>) =>
  NodeCrypto.createHash("sha256").update(JSON.stringify({ key, findings })).digest("hex");

export const readGuardCache = (
  directory: string,
  key: string,
  ruleNames: ReadonlyArray<string>,
): ReadonlyArray<CachedGuardFinding> | undefined => {
  const file = NodePath.join(directory, `${key}.json`);
  if (!NodeFS.existsSync(file)) return undefined;
  try {
    const record = decodeCachedFile(NodeFS.readFileSync(file, "utf8"));
    if (
      record.key !== key ||
      record.digest !== recordDigest(record.key, record.findings) ||
      record.findings.some((finding) => !ruleNames.includes(finding.ruleName))
    ) {
      return undefined;
    }
    return record.findings;
  } catch {
    // Damaged or obsolete records are misses, never evidence of zero findings.
    return undefined;
  }
};

// A context's entries are reused only while some worktree runs that lint toolchain; one idle this
// long is taken as dead and removed when the next new context is born.
const STALE_CONTEXT_MS = 3 * 24 * 60 * 60 * 1000;

const removeStaleContexts = (root: string, context: string, now: number): void => {
  for (const entry of NodeFS.readdirSync(root, { withFileTypes: true })) {
    // Only real child directories: a symlink or a file is never followed or removed.
    if (!entry.isDirectory() || entry.name === context) continue;
    const directory = NodePath.join(root, entry.name);
    try {
      if (now - NodeFS.lstatSync(directory).mtimeMs > STALE_CONTEXT_MS)
        NodeFS.rmSync(directory, { recursive: true, force: true });
    } catch {
      // Another run removed it first, or it cannot be removed: it stays for the next sweep.
    }
  }
};

/**
 * Returns the directory holding one lint context's entries and marks it in use (its mtime becomes
 * `now`, epoch milliseconds). The run that creates a context's directory removes sibling contexts idle for three days:
 * a new context is the event that retires old ones. Never throws: the verdict never depends on the
 * cache, so an unusable directory only makes reads miss and writes go unstored.
 */
export const openGuardCacheContext = (root: string, context: string, now: number): string => {
  const directory = NodePath.join(root, context);
  try {
    const created = NodeFS.mkdirSync(directory, { recursive: true }) !== undefined;
    // A number given to utimes is seconds since the epoch.
    NodeFS.utimesSync(directory, now / 1000, now / 1000);
    if (created) removeStaleContexts(root, context, now);
  } catch {
    // The cache is optional: reads of an unusable directory miss and writes report not stored.
  }
  return directory;
};

/** Stores one entry; false when the filesystem refused it. Never throws and never retries. */
export const writeGuardCache = (
  directory: string,
  key: string,
  findings: ReadonlyArray<CachedGuardFinding>,
): boolean => {
  const temporary = NodePath.join(directory, `${key}.${NodeCrypto.randomUUID()}.tmp`);
  try {
    NodeFS.mkdirSync(directory, { recursive: true });
    NodeFS.writeFileSync(
      temporary,
      JSON.stringify({ key, findings, digest: recordDigest(key, findings) }),
      { flag: "wx" },
    );
    NodeFS.renameSync(temporary, NodePath.join(directory, `${key}.json`));
    return true;
  } catch {
    // Not stored: a later run misses this entry and lints the file again.
    return false;
  } finally {
    try {
      NodeFS.rmSync(temporary, { force: true });
    } catch {
      // The directory is gone or unusable, so no temporary file was left in it.
    }
  }
};
