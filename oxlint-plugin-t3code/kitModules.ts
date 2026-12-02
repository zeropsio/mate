// @effect-diagnostics nodeBuiltinImport:off -- The kit guards read the web client's import graph during lint.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import { parseSync } from "oxc-parser";

import { isPlainStringLiteral } from "./zoneSource.ts";

export const WEB_SOURCE = "apps/web/src/";
export const DESIGN_SOURCE = `${WEB_SOURCE}design/`;
export const DESIGN_WORK = `${DESIGN_SOURCE}work/`;
export const KIT_MODULES = `${WEB_SOURCE}components/ui/`;
export const KIT_SECTIONS = `${WEB_SOURCE}kit/sections/`;
export const KIT_PLAYGROUNDS = `${WEB_SOURCE}kit/playground/`;

export const webSourcePath = (filename: string): string | undefined =>
  /(?:^|\/)(apps\/web\/src\/.+)$/u.exec(filename.replaceAll("\\", "/"))?.[1];

export const isKitModule = (path: string): boolean =>
  path.startsWith(KIT_MODULES) && path.endsWith(".tsx");

export const isSurfaceModule = (path: string): boolean =>
  path.startsWith(`${WEB_SOURCE}components/`) && path.endsWith(".tsx") && !isKitModule(path);

/** Each card's state map is a flow entry in the Work harness glob. */
export const isWorkStateModule = (path: string): boolean =>
  path.startsWith(DESIGN_WORK) && /^[^/]+\.states\.tsx$/u.test(path.slice(DESIGN_WORK.length));

const extensions = [".mjs", ".js", ".mts", ".ts", ".jsx", ".tsx"];

export interface WebModuleGraph {
  readonly paths: Iterable<string>;
  readonly importsOf: (path: string) => ReadonlyArray<string>;
}

interface WebSourceModules extends WebModuleGraph {
  readonly resolve: (from: string, specifier: string) => string | undefined;
}

export const webModulePaths = (root: string): ReadonlyArray<string> =>
  NodeFS.readdirSync(NodePath.join(root, WEB_SOURCE), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && extensions.includes(NodePath.extname(entry.name)))
    .map((entry) =>
      NodePath.relative(root, NodePath.join(entry.parentPath, entry.name)).replaceAll("\\", "/"),
    );

function readWebModuleGraph(root: string): WebSourceModules {
  const paths = new Set(webModulePaths(root));
  const imports = new Map<string, ReadonlyArray<string>>();

  const resolve = (from: string, specifier: string) => {
    let base: string;
    if (specifier.startsWith("~/")) base = WEB_SOURCE + specifier.slice(2);
    else if (specifier.startsWith("/src/")) base = WEB_SOURCE + specifier.slice("/src/".length);
    else if (specifier.startsWith("."))
      base = NodePath.posix.join(NodePath.posix.dirname(from), specifier);
    else return undefined;
    return [
      base,
      ...extensions.map((extension) => base + extension),
      ...extensions.map((extension) => NodePath.posix.join(base, `index${extension}`)),
    ].find((candidate) => paths.has(candidate));
  };

  return {
    paths,
    resolve,
    importsOf(path) {
      const known = imports.get(path);
      if (known !== undefined) return known;
      const source = NodeFS.readFileSync(NodePath.join(root, path), "utf8");
      const { module } = parseSync(path, source);
      const specifiers = [
        ...module.staticImports
          .filter(({ entries }) => entries.length === 0 || entries.some(({ isType }) => !isType))
          .map(({ moduleRequest }) => moduleRequest.value),
        ...module.staticExports.flatMap(({ entries }) =>
          entries.flatMap(({ isType, moduleRequest }) =>
            isType || moduleRequest === null ? [] : [moduleRequest.value],
          ),
        ),
        ...module.dynamicImports.flatMap(({ moduleRequest }) => {
          const argument = source.slice(moduleRequest.start, moduleRequest.end);
          return isPlainStringLiteral(argument) ? [argument.slice(1, -1)] : [];
        }),
      ];
      const targets = specifiers.flatMap((specifier) => {
        const target = resolve(path, specifier);
        return target === undefined ? [] : [target];
      });
      imports.set(path, targets);
      return targets;
    },
  };
}

// A lint invocation shares the same source snapshot across files and rules.
const graphs = new Map<string, WebSourceModules>();

export function webModuleGraph(filename: string, path: string): WebSourceModules {
  const root = NodePath.resolve(filename).slice(0, -path.length);
  const known = graphs.get(root);
  if (known !== undefined) return known;
  const graph = readWebModuleGraph(root);
  graphs.set(root, graph);
  return graph;
}
