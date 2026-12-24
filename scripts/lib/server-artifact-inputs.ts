// @effect-diagnostics nodeBuiltinImport:off - a synchronous read of a package's files, no Effect runtime.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import type { Rolldown } from "vite-plus/pack";

/**
 * What builds the artifact besides the bundled sources: the build and pack scripts with their
 * configuration, the dependency install (it also stands for every bundled third-party module)
 * and the release workflow.
 */
const BUILD_TOOLING = [
  ".github/workflows/release.yml",
  "apps/server/package.json",
  "apps/server/scripts/bundleNodePty.ts",
  "apps/server/scripts/cli.ts",
  "apps/server/scripts/cliErrors.ts",
  "apps/server/scripts/releaseManifest.ts",
  "apps/server/tsconfig.json",
  "apps/server/vite.config.ts",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  "scripts/build-mate-artifact.sh",
  "scripts/build-node-pty-prebuild.sh",
  "scripts/lib/cli-external-packages.ts",
  "scripts/lib/public-config.ts",
  "scripts/lib/resolve-catalog.ts",
  "scripts/lib/server-artifact-inputs.ts",
  "scripts/lib/state-shapes.ts",
  "scripts/write-server-inputs.ts",
  "tsconfig.base.json",
  "vite.config.ts",
];

/** The packed files no bundler writes, each with the repository path it comes from. */
const PACKED_AS_IS: Readonly<Record<string, string>> = {
  LICENSE: "LICENSE",
  "bin/mate": "apps/server/bin/mate",
  "dist/health-events": "native/health-events",
  "package.json": "apps/server/package.json",
};
/** node-pty's own files, which the dependency install and its build tooling above stand for. */
const PACKED_DEPENDENCY = "node_modules/node-pty/";

const RECORD_SUFFIX = ".inputs.json";

/** What one pack wrote into `dist`, and every repository source it read. */
interface PackRecord {
  readonly files: ReadonlyArray<string>;
  readonly sources: ReadonlyArray<string>;
}

/** A module that hands on another module's names: it decides what the bundle holds with no code of its own in it. */
const HANDS_ON = /\bexport\s*(?:\*[^;]*?|\{[^}]*\})\s*from\b/;

/**
 * Records what a pack wrote and read as `dist/<name>.inputs.json`: every module whose code is in the
 * bundle, and every module that hands on another's names. A module the bundler loaded and left out
 * whole counts for nothing.
 */
export function recordPackInputs(root: string, name: string): Rolldown.Plugin {
  return {
    name: "record-pack-inputs",
    generateBundle(_options, bundle) {
      const bundled = new Set(
        Object.values(bundle)
          .flatMap((file) => (file.type === "chunk" ? Object.entries(file.modules) : []))
          .filter(([, module]) => module.renderedLength > 0)
          .map(([id]) => id),
      );
      // A module with no path of its own is a package left external or the bundler's own helper.
      const sources = [...this.getModuleIds()]
        .filter((id) => NodePath.isAbsolute(id))
        .filter((id) => bundled.has(id) || HANDS_ON.test(this.getModuleInfo(id)?.code ?? ""))
        .map((id) => NodePath.relative(root, id.replace(/\?.*$/, "")).split(NodePath.sep).join("/"))
        .filter((path) => !path.startsWith("../") && !path.split("/").includes("node_modules"));
      const record: PackRecord = {
        files: Object.keys(bundle).toSorted(),
        sources: [...new Set(sources)].toSorted(),
      };
      this.emitFile({
        type: "asset",
        fileName: `${name}${RECORD_SUFFIX}`,
        source: JSON.stringify(record),
      });
    },
  };
}

/**
 * The repository paths (files, or directories standing for everything below them) the server
 * package in `dir` was built from: every source its packs recorded with the manifest of the
 * workspace package that holds it, the files packed as they are, and the build tooling. A file the
 * bundle newly imports is reached through a changed importer.
 *
 * `packed` names the package's files. One of no known origin throws: a change to it alone would
 * otherwise count as nothing to release.
 */
export function serverArtifactInputs(
  dir: string,
  packed: ReadonlyArray<string>,
): ReadonlyArray<string> {
  const inputs = new Set(BUILD_TOOLING);
  const written = new Set<string>();
  for (const path of packed.filter((name) => name.endsWith(RECORD_SUFFIX))) {
    const record = JSON.parse(NodeFS.readFileSync(NodePath.join(dir, path), "utf8")) as PackRecord;
    written.add(path);
    for (const file of record.files) {
      const at = NodePath.posix.join(NodePath.posix.dirname(path), file);
      written.add(at).add(`${at}.map`);
    }
    for (const source of record.sources) {
      inputs.add(source);
      const workspace = /^(?:apps|packages)\/[^/]+/.exec(source)?.[0];
      if (workspace !== undefined) inputs.add(`${workspace}/package.json`);
    }
  }
  const unknown: Array<string> = [];
  for (const path of packed) {
    const origin = PACKED_AS_IS[path];
    if (origin !== undefined) inputs.add(origin);
    else if (!written.has(path) && !path.startsWith(PACKED_DEPENDENCY)) unknown.push(path);
  }
  if (unknown.length > 0) {
    throw new Error(
      `The server package holds files of no known origin: ${unknown.join(", ")}. A pack in apps/server/vite.config.ts records its own with recordPackInputs; another file is named in PACKED_AS_IS (scripts/lib/server-artifact-inputs.ts).`,
    );
  }
  return [...inputs].toSorted();
}

/** The files below `dir`, relative to it. */
export const filesBelow = (dir: string): ReadonlyArray<string> =>
  NodeFS.readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => !entry.isDirectory())
    .map((entry) =>
      NodePath.relative(dir, NodePath.join(entry.parentPath, entry.name))
        .split(NodePath.sep)
        .join("/"),
    );
