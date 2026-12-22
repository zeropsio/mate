// @effect-diagnostics nodeBuiltinImport:off -- Vite config runs in Node before any Effect runtime exists.
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeWorkerThreads from "node:worker_threads";
import * as NodeZlib from "node:zlib";

import tailwindcss from "@tailwindcss/vite";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import babel from "@rolldown/plugin-babel";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import compression from "compression";
import { defineProject, type TestProjectInlineConfiguration } from "vite-plus/test/config";
import "vite-plus/test/config";
import {
  build as viteBuild,
  defineConfig,
  normalizePath,
  type Connect,
  type InlineConfig,
  type Plugin,
} from "vite-plus";
import pkg from "./package.json" with { type: "json" };
import { buildHasRoom, DESIGN_HARNESS_PASS } from "./scripts/designHarnessPass.ts";
import { designPageModulesPlugin } from "./scripts/designPageModules.ts";
import { cacheReactCompiler } from "./scripts/reactCompilerCache.ts";

import { normalizeBasePath } from "@t3tools/shared/basePath";
import { DEV_PROXIED_PATH_PREFIXES } from "@t3tools/shared/devProxy";

import { checkReporters } from "../../scripts/lib/check-reporter.ts";
import { loadRepoEnv } from "../../scripts/lib/public-config";
import { buildDocumentTitle } from "./src/branding.logic";
import { embedShellFiles } from "./src/appShell/appShell.logic";
import { precacheList } from "./src/appShell/appShellBuild.logic";

const repoEnv = loadRepoEnv();
Object.assign(process.env, repoEnv);

// Single-origin dev is signalled positively, because it cannot be inferred
// from the absence of VITE_HTTP_URL/VITE_WS_URL: the runner deletes those keys
// but `loadRepoEnv` merges `.env`/`.env.local` *underneath* the process env, so
// a developer with either URL in their `.env` gets it back here. Baking it then
// pins the client to localhost and breaks every non-localhost origin — the
// exact failure single-origin mode exists to prevent, and an invisible one
// since the page still loads.
const isSingleOriginDev = process.env.T3CODE_SINGLE_ORIGIN_DEV === "1";

// Vite uses this prefix for asset URLs and exposes it as `import.meta.env.BASE_URL`.
const base = `${normalizeBasePath(process.env.VITE_BASE_PATH)}/`;

const port = Number(process.env.PORT ?? 5733);
const explicitHost = process.env.HOST?.trim();
const host = explicitHost || "localhost";
const configuredWsUrl = isSingleOriginDev ? undefined : process.env.VITE_WS_URL?.trim();
const configuredHttpUrl = isSingleOriginDev ? undefined : process.env.VITE_HTTP_URL?.trim();
const configuredHostedAppChannel = process.env.VITE_HOSTED_APP_CHANNEL?.trim() || "";
const configuredAppVersion = process.env.APP_VERSION?.trim() || pkg.version;
// The commit the bundle is built from, shown beside the version (Settings → General); empty
// when the build runs outside a git checkout.
const builtCommit = (() => {
  try {
    return NodeChildProcess.execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: import.meta.dirname,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "";
  }
})();
// The build's identity: what the page sends HQ's door (`zerops/accountHq.ts`) and what the app-shell
// worker answers the page that asks which build is live (`appShell/sw.ts`).
const builtIdentity = builtCommit
  ? `${configuredAppVersion}+${builtCommit.slice(0, 7)}`
  : configuredAppVersion;
const configuredHostedAppUrl = (() => {
  const explicitHostedAppUrl = process.env.VITE_HOSTED_APP_URL?.trim();
  if (explicitHostedAppUrl) {
    return explicitHostedAppUrl;
  }
  if (process.env.VERCEL_ENV === "production" && process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL}`;
  }
  return undefined;
})();
const sourcemapEnv = process.env.T3CODE_WEB_SOURCEMAP?.trim().toLowerCase();

// Vite 8.1's experimental bundled dev mode: serves rolldown-bundled chunks in
// dev for much faster startup/reload on large module graphs, with HMR served
// as hot patches. Opt-in while experimental: T3CODE_BUNDLED_DEV=1 pnpm dev:web
const bundledDevEnv = process.env.T3CODE_BUNDLED_DEV?.trim().toLowerCase();
const bundledDev = bundledDevEnv === "1" || bundledDevEnv === "true";

const buildSourcemap: boolean | "hidden" =
  sourcemapEnv === "0" || sourcemapEnv === "false"
    ? false
    : sourcemapEnv === "hidden"
      ? "hidden"
      : true;

const unitTestOptions = {
  fsModuleCache: true,
  // Tables declare tests through `it.each(rows)("$title", …)`: the title is the row's whole sentence.
  taskTitleValueFormatTruncate: Number.MAX_SAFE_INTEGER,
  // Dynamic imports and isolated module reloads run inside cases and hooks. Their wall
  // time under contention is not an assertion; CI's 10-minute job guard owns hangs.
  hookTimeout: 660_000,
  testTimeout: 660_000,
  globalSetup: ["../../packages/shared/src/testing/longTempDir.ts"],
} satisfies TestProjectInlineConfiguration["test"];

// A shared worker (`isolate: false`) loads the module graph once for all its files, but Vitest
// resets neither its mock registry nor its evaluated modules between them: a file that replaces
// modules (`vi.mock`) would hand its fakes, and every consumer evaluated against them, to the
// next file. Those files run in workers of their own; Vitest shares a worker only within one
// project and environment, so no other file ever sees their replacements.
const moduleMockingTestFiles = NodeFS.globSync(["src/**/*.test.ts", "src/**/*.test.tsx"], {
  cwd: import.meta.dirname,
}).filter((file) =>
  /\bvi\.(?:mock|doMock)\(/u.test(
    NodeFS.readFileSync(NodePath.join(import.meta.dirname, file), "utf8"),
  ),
);

const unitTestProject = {
  extends: true,
  test: {
    ...unitTestOptions,
    name: "unit",
    isolate: false,
    setupFiles: ["./test/sharedWorkerSetup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    exclude: moduleMockingTestFiles,
  },
} satisfies TestProjectInlineConfiguration;

const isolatedUnitTestProject = {
  extends: true,
  test: { ...unitTestOptions, name: "unit-isolated", include: moduleMockingTestFiles },
} satisfies TestProjectInlineConfiguration;

function resolveDevProxyTarget(
  backendPort: string | undefined,
  wsUrl: string | undefined,
): string | undefined {
  // Browser dev is single-origin: the backend port is proxied through this
  // server so the app works from any origin (localhost, tailnet, LAN, phone).
  // T3CODE_PORT is set by scripts/dev-runner.ts for every non-desktop mode.
  const port = Number(backendPort?.trim());
  if (Number.isInteger(port) && port > 0) {
    return `http://localhost:${port}/`;
  }

  // A dev server pointed straight at a backend by its websocket URL: fall
  // back to deriving the target from the explicit websocket URL.
  if (!wsUrl) {
    return undefined;
  }

  try {
    const url = new URL(wsUrl);
    if (url.protocol === "ws:") {
      url.protocol = "http:";
    } else if (url.protocol === "wss:") {
      url.protocol = "https:";
    }
    url.pathname = "";
    url.search = "";
    url.hash = "";
    return url.toString();
  } catch {
    return undefined;
  }
}

const devProxyTarget = resolveDevProxyTarget(process.env.T3CODE_PORT, configuredWsUrl);

// Vite's dev server sends JS uncompressed. On localhost that is free; over a
// shared origin (tailnet, LAN) it is the whole cold-start: bundled dev serves
// one ~25 MB chunk, and a typical uplink moves that in about a minute while
// both machines sit idle. Compressing turns it into a few seconds of CPU.
// Brotli quality 5 keeps encode time in the hundreds of ms; the default
// (quality 11) would trade the transfer stall for an equally long encode stall.
/**
 * The boot shell's title, as the app will title the tab (`buildDocumentTitle`): the tab never
 * changes its name as the app starts (run 2: "Zerops Mate (Alpha)", then "Zerops Mate").
 */
function documentTitlePlugin(): Plugin {
  let dev = false;
  return {
    name: "mate:document-title",
    configResolved(config) {
      dev = config.command === "serve";
    },
    transformIndexHtml(html) {
      const title = buildDocumentTitle({
        baseName: "Zerops Mate",
        channel: configuredHostedAppChannel,
        dev,
      });
      return html.replace(/<title>[^<]*<\/title>/u, `<title>${title}</title>`);
    },
  };
}

/**
 * Opens the connections every load makes first — the Zerops API's (`/user/info`) and Mate HQ's (its
 * stream ticket) — while the bundle still downloads, not after it has run. Both are asked without
 * cookies, so each link is `crossorigin`: the browser keeps credentialed connections apart.
 */
function preconnectPlugin(): Plugin {
  return {
    name: "mate:preconnect",
    transformIndexHtml() {
      const origins = [
        process.env.VITE_ZEROPS_API_URL?.trim() || PRODUCTION_ZEROPS_API_ORIGIN,
        process.env.VITE_HQ_ORIGIN?.trim(),
      ].flatMap((url) => {
        try {
          return url ? [new URL(url).origin] : [];
        } catch {
          return [];
        }
      });
      return [...new Set(origins)].map((href) => ({
        tag: "link",
        attrs: { rel: "preconnect", href, crossorigin: "" },
        injectTo: "head-prepend" as const,
      }));
    },
  };
}

/**
 * Bundled dev runs plugin-react's refresh preamble inside the entry chunk, after the chunks the entry
 * imports. Once an edit's rebuild moves components into such a chunk (the design harness page beside
 * the app makes shared ones), each throws "can't detect preamble" and the page stays blank until the
 * server restarts: the dev pool's preview after an agent's first edit. This classic script runs before
 * every chunk: the globals that guard reads, and a devtools hook that keeps react-dom's registration
 * for the refresh runtime the entry installs later, so Fast Refresh still applies edits.
 */
function bundledDevRefreshGlobalsPlugin(): Plugin {
  return {
    name: "mate:bundled-dev-refresh-globals",
    apply: "serve",
    transformIndexHtml: () => [
      {
        tag: "script",
        children: [
          "window.$RefreshReg$ = () => {};",
          "window.$RefreshSig$ = () => (type) => type;",
          "window.__REACT_DEVTOOLS_GLOBAL_HOOK__ ??= { renderers: new Map(), supportsFiber: true, inject(renderer) { const id = this.renderers.size + 1; this.renderers.set(id, renderer); return id; }, onScheduleFiberRoot() {}, onCommitFiberRoot() {}, onCommitFiberUnmount() {} };",
        ].join("\n"),
        injectTo: "head-prepend",
      },
    ],
  };
}

/** The dependencies the app loads by a dynamic import when it draws what needs them. */
const ON_DEMAND_PACKAGES =
  /[/\\]node_modules[/\\](?:@shikijs[/\\](?:langs|themes)|heic-to|mermaid|@mermaid-js|cytoscape[^/\\]*|katex)[/\\]/u;

/**
 * Serves the bundled dependencies without their source maps, which Vite inlines: two thirds of the
 * bytes of the one chunk every page waits for, 12 to over 25 s through a Draft's zerops.app address.
 */
function bundledDepsWithoutMapsPlugin(): Plugin {
  return {
    name: "mate:bundled-deps-without-maps",
    apply: "serve",
    transform: {
      filter: { id: /[/\\]\.vite[/\\]deps[/\\]/u },
      // Vite keeps the file's own map while its code is unchanged.
      handler: (code) => ({ code: `${code}\n`, map: { mappings: "" } }),
    },
  };
}

/** The imports from the workspace packages the app's sources make, as they make them. */
const WORKSPACE_IMPORT = /(?:from|import\(?)\s*["'](@t3tools\/[^"']+)["']/gu;
const sourceFile = (name: string) => /\.tsx?$/u.test(name) && !/\.test\.tsx?$/u.test(name);
/** A workspace package's file the bundle can hold: every one but its tests. */
const bundledSource = (name: string) => !/\.test\.tsx?$/u.test(name);

/**
 * The workspace packages the app imports (`@t3tools/client-runtime/data`, ...), for the dev server to
 * bundle once. Served as source they were about 940 of a page load's 2,300 modules, one request each,
 * while the hosting balancer closes an HTTP/2 connection after 1,000 requests and fails those still
 * queued on it; and they cost a third of the dev server's CPU for a first load. `fingerprint` is their
 * sources' content: Vite keeps a bundle across starts while its config is the same, so the fingerprint
 * goes into that config, and a start after an edit made while no server ran bundles them again. Test
 * files are left out: no bundle holds them.
 */
interface WorkspacePackages {
  readonly specifiers: ReadonlySet<string>;
  readonly sources: ReadonlyArray<string>;
  readonly fingerprint: string;
}

function workspacePackages(appSources: string, packages: string): WorkspacePackages {
  const filesUnder = (directory: string) =>
    NodeFS.readdirSync(directory, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => NodePath.join(entry.parentPath, entry.name))
      .sort();
  const specifiers = new Set<string>();
  for (const path of filesUnder(appSources).filter(sourceFile))
    for (const match of NodeFS.readFileSync(path, "utf8").matchAll(WORKSPACE_IMPORT))
      specifiers.add(match[1]!);
  const sources = NodeFS.readdirSync(packages, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => NodePath.join(packages, entry.name, "src"))
    .filter((directory) => NodeFS.existsSync(directory))
    .flatMap(filesUnder)
    .filter(bundledSource);
  const hash = NodeCrypto.createHash("sha256");
  for (const path of sources) hash.update(path).update("\0").update(NodeFS.readFileSync(path));
  return { specifiers, sources, fingerprint: hash.digest("hex").slice(0, 16) };
}

/**
 * The dev server bundles the workspace packages once (`workspacePackages`), so an edit to one has no
 * module to update: the server bundles them again and the page reloads. So does an app file that
 * starts importing a part of a package the bundle lacks, which as source would be a second copy of
 * modules the bundle holds. The app's own files keep HMR. A bundle again costs a restart that
 * rebuilds every dependency (`server.restart(true)`, about 15 s of all cores and up to 1 GB), so it
 * runs only when the fingerprint or the imported specifiers moved: a script rewriting files with
 * the bytes they had (a recordings sync, a formatter) or a test edit restarts nothing.
 */
function workspacePackagesPlugin(workspace: WorkspacePackages, packages: string): Plugin {
  const appSources = NodePath.join(import.meta.dirname, "src") + NodePath.sep;
  return {
    name: "mate:workspace-packages",
    apply: "serve",
    configureServer(server) {
      let pending: ReturnType<typeof setTimeout> | undefined;
      // A checkout or a formatter writes many files at once: one bundle after the last.
      const rebundle = () => {
        clearTimeout(pending);
        pending = setTimeout(() => {
          const now = workspacePackages(NodePath.join(import.meta.dirname, "src"), packages);
          if (
            now.fingerprint !== workspace.fingerprint ||
            [...now.specifiers].some((specifier) => !workspace.specifiers.has(specifier))
          )
            void server.restart(true);
        }, 300);
      };
      const changed = (file: string) => {
        if (
          file.startsWith(packages + NodePath.sep) &&
          file.includes(`${NodePath.sep}src${NodePath.sep}`)
        )
          return bundledSource(file) ? rebundle() : undefined;
        if (!file.startsWith(appSources) || !sourceFile(file)) return;
        const text = NodeFS.existsSync(file) ? NodeFS.readFileSync(file, "utf8") : "";
        for (const match of text.matchAll(WORKSPACE_IMPORT))
          if (!workspace.specifiers.has(match[1]!)) return rebundle();
      };
      server.watcher.add(
        NodeFS.readdirSync(packages, { withFileTypes: true })
          .filter((entry) => entry.isDirectory())
          .map((entry) => NodePath.join(packages, entry.name, "src")),
      );
      server.watcher
        .on("change", changed)
        .on("add", changed)
        .on("unlink", (file) => {
          if (file.startsWith(packages + NodePath.sep) && bundledSource(file)) rebundle();
        });
    },
  };
}

function devCompressionPlugin(): Plugin {
  return {
    name: "t3code:dev-compression",
    apply: "serve",
    configureServer(server) {
      // compression() is typed against Express's req/res, which extend the
      // node http objects Connect actually passes — safe to narrow.
      server.middlewares.use(
        compression({
          brotli: { params: { [NodeZlib.constants.BROTLI_PARAM_QUALITY]: 5 } },
        }) as unknown as Connect.NextHandleFunction,
      );
    },
  };
}

/**
 * Restarts the dev server only when the content of a config file, or of a workspace package's source
 * the dev server bundles (`workspacePackagesPlugin`), moved. On a Mate's working copy every
 * read through the mount moves the file's change time (the platform's SFTP server does it on
 * open), the watcher reports that as a change, and Vite restarts on a change to its config or to
 * anything the config imports. A restart in bundled dev keeps about 1 GB, so a dozen searches by
 * the agent ran the working copy out of memory. A change that left such a file's modification
 * time and size as this server last saw them never reaches Vite or the workspace packages' bundle.
 */
function realConfigChangesPlugin(bundled: ReadonlyArray<string>): Plugin {
  return {
    name: "t3code:real-config-changes",
    apply: "serve",
    configureServer(server) {
      const stampOf = (file: string) => {
        const stats = NodeFS.statSync(file, { throwIfNoEntry: false });
        return stats === undefined ? undefined : `${stats.mtimeMs}:${stats.size}`;
      };
      const seen = new Map(
        [server.config.configFile, ...server.config.configFileDependencies, ...bundled]
          .filter((file) => file !== undefined)
          .map((file) => [file, stampOf(file)] as const),
      );
      const untouched = (file: string) => {
        if (!seen.has(file)) return false;
        const stamp = stampOf(file);
        if (seen.get(file) === stamp) return true;
        seen.set(file, stamp);
        return false;
      };
      // The watcher says each change twice, as "change" and then as "all": both go or both stay.
      let dropped: string | undefined;
      const emit = server.watcher.emit.bind(server.watcher);
      server.watcher.emit = (event: string | symbol, ...args: Array<unknown>) => {
        if (event === "change" && typeof args[0] === "string") {
          const file = normalizePath(args[0]);
          dropped = untouched(file) ? file : undefined;
          if (dropped !== undefined) return false;
        } else if (event === "all" && args[0] === "change" && typeof args[1] === "string") {
          const twin = dropped === normalizePath(args[1]);
          dropped = undefined;
          if (twin) return false;
        }
        return emit(event, ...args);
      };
    },
  };
}

/** Opt-in module composition alongside the manifest, without shipping analysis in normal builds. */
function bundleCompositionPlugin(): Plugin {
  return {
    name: "mate:bundle-composition",
    apply: "build",
    generateBundle(_options, bundle) {
      const relative = (id: string) =>
        id.replace(`${import.meta.dirname.replace(/\/apps\/web$/u, "")}/`, "");
      this.emitFile({
        type: "asset",
        fileName: "bundle-composition.json",
        source: JSON.stringify(
          Object.fromEntries(
            Object.entries(bundle).flatMap(([file, chunk]) =>
              chunk.type === "chunk"
                ? [
                    [
                      file,
                      {
                        imports: chunk.imports,
                        dynamicImports: chunk.dynamicImports,
                        modules: Object.fromEntries(
                          Object.entries(chunk.modules).map(([id, module]) => [
                            relative(id),
                            {
                              renderedLength: module.renderedLength,
                              // What it imports statically: the graph a lazy boundary is chosen from.
                              imports: (this.getModuleInfo(id)?.importedIds ?? []).map(relative),
                            },
                          ]),
                        ),
                      },
                    ],
                  ]
                : [],
            ),
          ),
          null,
          2,
        ),
      });
    },
  };
}

/**
 * The hosted client's app-shell worker (`src/appShell/sw.ts`), or its kill switch
 * (`src/appShell/retire.ts`), as `/sw.js`: a stable, unhashed path the browser checks for updates,
 * which nginx serves as the real file under zerops.yml's `no-cache` rule. Its own build makes it one
 * classic script: an entry of the app's build would share chunks with the page and need a module
 * worker. Emitted for origin-root app builds with `VITE_APP_SHELL_WORKER` set to `app-shell` or
 * `retire`.
 */
function appShellWorkerPlugin(mode: string): Plugin {
  const entry = mode === "retire" ? "retire.ts" : "sw.ts";
  return {
    name: "mate:app-shell-worker",
    apply: "build",
    async generateBundle() {
      const built = await viteBuild({
        configFile: false,
        logLevel: "warn",
        root: import.meta.dirname,
        resolve: { tsconfigPaths: true },
        // Each release's `/sw.js` differs, so the browser's update check sees it.
        define: { "import.meta.env.APP_BUILD": JSON.stringify(builtIdentity) },
        build: {
          write: false,
          emptyOutDir: false,
          minify: true,
          sourcemap: false,
          lib: {
            entry: `src/appShell/${entry}`,
            formats: ["iife"],
            name: "mateAppShellWorker",
            fileName: () => "sw.js",
          },
        },
      });
      const outputs = Array.isArray(built) ? built : [built];
      const chunk = outputs
        .flatMap((output) => ("output" in output ? output.output : []))
        .find((file) => file.type === "chunk");
      if (chunk === undefined || chunk.type !== "chunk") {
        throw new Error("The app-shell worker build produced no script");
      }
      this.emitFile({ type: "asset", fileName: "sw.js", source: chunk.code });
    },
  };
}

/**
 * Lists in the page every file it may load while it runs (`src/appShell/appShellBuild.logic.ts`):
 * the worker keeps a page only once all of it is kept, and keeps the replaced page's files beside
 * it for tabs still running it.
 */
function appShellFilesPlugin(): Plugin {
  return {
    name: "mate:app-shell-files",
    apply: "build",
    generateBundle: {
      order: "post",
      handler(_options, bundle) {
        const chunks = Object.values(bundle).flatMap((file) =>
          file.type === "chunk"
            ? [
                {
                  fileName: file.fileName,
                  isEntry: file.isEntry,
                  imports: file.imports,
                  dynamicImports: file.dynamicImports,
                  css: [...(file.viteMetadata?.importedCss ?? [])],
                  assets: [...(file.viteMetadata?.importedAssets ?? [])],
                },
              ]
            : [],
        );
        const page = bundle["index.html"];
        if (page === undefined || page.type !== "asset") {
          throw new Error("The app-shell file list found no index.html to embed itself in");
        }
        page.source = embedShellFiles(String(page.source), precacheList(chunks));
      },
    },
  };
}

/**
 * The page's boot entry (`src/boot.ts`) as a classic script inlined in the page's head, ahead of
 * the stylesheet: it runs while the bundle and the stylesheet still download. Its own build, as the
 * worker's: an entry of the app's build joins the startup chunk it is meant to run ahead of. A dev
 * server inlines the same build, so the entry that recovers a failed module graph is never itself a
 * module that can fail to arrive (a Draft's pool drops requests of a 2500-module page); it builds
 * again when one of its files changes. The design harness's page, which opens no HQ, has an entry
 * of its own on a dev server (`src/bootDesign.ts`) that recovers its files
 * and says when it asks for too many.
 */
function bootEntryPlugin(): Plugin {
  /** The app's build values (`define`): the boot entry names the client as the app does. */
  let define: Record<string, unknown> | undefined;
  let mode: string | undefined;
  let serving = false;
  /** A dev server's last build of each entry and the files it read, until one of them changes. */
  const served = new Map<string, { readonly code: string; readonly files: ReadonlySet<string> }>();
  const buildBootEntry = async (entry: string) => {
    const built = await viteBuild({
      configFile: false,
      logLevel: "warn",
      root: import.meta.dirname,
      ...(mode === undefined ? {} : { mode }),
      ...(define === undefined ? {} : { define }),
      resolve: { tsconfigPaths: true },
      build: {
        write: false,
        emptyOutDir: false,
        minify: true,
        sourcemap: false,
        lib: {
          entry,
          formats: ["iife"],
          name: "mateBoot",
          fileName: () => "boot.js",
        },
      },
    });
    const outputs = Array.isArray(built) ? built : [built];
    const chunk = outputs
      .flatMap((output) => ("output" in output ? output.output : []))
      .find((file) => file.type === "chunk");
    if (chunk === undefined || chunk.type !== "chunk") {
      throw new Error("The boot entry build produced no script");
    }
    return { code: chunk.code, files: new Set(chunk.moduleIds) };
  };
  return {
    name: "mate:boot-entry",
    configResolved(config) {
      ({ define, mode } = config);
      serving = config.command === "serve";
    },
    configureServer(server) {
      server.watcher.on("change", (changed) => {
        for (const [entry, { files }] of served) if (files.has(changed)) served.delete(entry);
      });
    },
    async transformIndexHtml(html, { path, server }) {
      const design = path === `/${DESIGN_HARNESS_PAGE}`;
      if (design && server === undefined) return html;
      const entry = design ? "src/bootDesign.ts" : "src/boot.ts";
      const built = served.get(entry) ?? (await buildBootEntry(entry));
      if (server !== undefined) served.set(entry, built);
      const { code } = built;
      // An inline script waits for every stylesheet linked before it. Ahead of the first, it runs
      // as the head is read, also on a load whose stylesheet is not cached yet (the first after a
      // release); and after the head's `<meta charset>`, which must stay in the page's first
      // 1024 bytes. It depends on nothing else in the page.
      const stylesheet = html.search(/<link\b[^>]*\brel="stylesheet"/u);
      if (stylesheet < 0) {
        // A dev server that bundles the app (`experimental.bundledDev`) links no stylesheet in the
        // page: its styles come with its script, which the head's end still runs ahead of.
        if (!serving) throw new Error("The boot entry found no stylesheet link to run before");
        return html.replace("</head>", `<script>${code}</script>\n  </head>`);
      }
      return `${html.slice(0, stylesheet)}<script>${code}</script>\n    ${html.slice(stylesheet)}`;
    },
  };
}

const configuredAppShellWorker = process.env.VITE_APP_SHELL_WORKER?.trim().toLowerCase() || "";

// Vite rejects requests whose Host header isn't localhost, which blocks sharing
// a dev server over a LAN alias (ngrok, a LAN IP alias) — goes through the env var.
const configuredAllowedHosts = (process.env.T3CODE_DEV_ALLOWED_HOSTS ?? "")
  .split(",")
  .map((entry) => entry.trim())
  .filter((entry) => entry.length > 0);
const allowedHosts = configuredAllowedHosts;

// The one HQ every organization shares: the client names it at build time, never reads it off an
// organization (`zerops/accountHq.ts` `configuredHq`). A build without `VITE_HQ_ORIGIN` (the
// desktop staging build, a local `vp build`) names production's, as `zerops.yml` does for `prod`;
// `vite dev` names alfa's, so a dev server never writes to the shared production HQ.
const PRODUCTION_HQ_ORIGIN = "https://mate-hq.zerops.io";
/** The platform a build talks to when it names none (`DEFAULT_ZEROPS_API_BASE`, client-runtime). */
const PRODUCTION_ZEROPS_API_ORIGIN = "https://api.app-prg1.zerops.io";
const ALFA_HQ_ORIGIN = "https://hq-10-8080.prg1.zerops.app";

/**
 * The design harness (`design*.html`: every state of a surface over fixtures, no account and no
 * Mate) is one page, `design/index.html` (`src/design/harnessPage.ts`): every `design*.html`
 * address answers with it, and it draws the harness that page names, or lists them all at
 * `/design/`. One entry, never one per harness: the dev server bundles every entry before it
 * answers, and an entry per harness cost it about a minute where one costs it about twenty seconds.
 *
 * The dev server always serves it. A build carries it where `VITE_DESIGN_HARNESS` asks: `beside`
 * the app (every hosted setup in `zerops.yml`, production's included, for the kit's flows) or
 * `alone` in its place (`harness`). A build that names neither ships the app alone.
 *
 * The app and harness build independently: one build of both pages split the app's startup into
 * hundreds of scripts. Each build can run React Compiler on its own thread.
 */
const DESIGN_HARNESS_PAGE = "design/index.html";
const configuredDesignHarness = process.env.VITE_DESIGN_HARNESS?.trim() || undefined;
const designHarnessPass = process.env[DESIGN_HARNESS_PASS] === "1";
if (
  configuredDesignHarness !== undefined &&
  !["beside", "alone"].includes(configuredDesignHarness)
) {
  throw new Error(`VITE_DESIGN_HARNESS is "beside" or "alone", not "${configuredDesignHarness}"`);
}

/** A legacy `design*.html` file naming its harness. */
const isDesignHarnessPage = (name: string) => /^design[\w-]*\.html$/u.test(name);
const DESIGN_FLOWS_DIR = NodePath.join(import.meta.dirname, "src/design");
const FLOW_STATES_SUFFIX = ".states.ts";

function isDesignFlowPage(path: string): boolean {
  const id = /^design-([\w-]+)\.html$/u.exec(path)?.[1];
  return (
    id !== undefined &&
    NodeFS.existsSync(NodePath.join(DESIGN_FLOWS_DIR, `${id}${FLOW_STATES_SUFFIX}`))
  );
}

/**
 * Answers every harness address with the harness page: the dev server rewrites the request, and a
 * build of the harness writes the page under each page's name (and as the front page, `alone`).
 * Module imports of a page (`?raw`, `?import`: the harness page's own glob) pass through.
 */
function designHarnessPlugins({
  alone,
  writesPage,
}: {
  /** The harness in the app's place: its page is the front page too. */
  readonly alone: boolean;
  /** This build bundles the harness's page; the app's pass of a `beside` build does not. */
  readonly writesPage: boolean;
}): Plugin[] {
  const serve: Plugin = {
    name: "mate:design-harness-serve",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use((request, _response, next) => {
        const url = request.url ?? "";
        if (!url.startsWith(base)) return next();
        const [path = "", query] = url.slice(base.length).split(/\?(.*)/su);
        const params = new URLSearchParams(query ?? "");
        if (params.has("raw") || params.has("import")) return next();
        const named =
          path === "design" ||
          path === "design/" ||
          (isDesignHarnessPage(path) &&
            NodeFS.existsSync(NodePath.join(import.meta.dirname, path))) ||
          isDesignFlowPage(path);
        if (named) request.url = `${base}${DESIGN_HARNESS_PAGE}${query ? `?${query}` : ""}`;
        next();
      });
    },
  };
  // The dev server's bundle names its pages otherwise, and serves them itself.
  const build: Plugin = {
    name: "mate:design-harness-build",
    apply: "build",
    generateBundle: {
      order: "post",
      handler(_options, bundle) {
        const page = bundle[DESIGN_HARNESS_PAGE];
        if (page === undefined || page.type !== "asset") {
          throw new Error(`The design harness build found no ${DESIGN_HARNESS_PAGE}`);
        }
        const names = new Set(NodeFS.readdirSync(import.meta.dirname).filter(isDesignHarnessPage));
        for (const name of NodeFS.readdirSync(DESIGN_FLOWS_DIR)) {
          if (name.endsWith(FLOW_STATES_SUFFIX)) {
            names.add(`design-${name.slice(0, -FLOW_STATES_SUFFIX.length)}.html`);
          }
        }
        if (alone) names.add("index.html");
        for (const fileName of names) {
          this.emitFile({ type: "asset", fileName, source: page.source });
        }
      },
    },
  };
  return writesPage ? [serve, build] : [serve];
}

/**
 * The app owns the deploy directory. Build the harness in a temporary directory so the app can
 * empty its output as usual, then add the harness files once both builds have written them. Only
 * where the builder has room for both passes at once (`buildHasRoom`).
 */
function designHarnessBesidePlugin(): Plugin {
  let harness:
    | {
        directory: string;
        worker: NodeWorkerThreads.Worker;
        completed: Promise<Error | undefined>;
        appWritten: boolean;
      }
    | undefined;
  return {
    name: "mate:design-harness-beside",
    apply: "build",
    buildStart() {
      const { root, mode } = this.environment.config;
      const directory = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "mate-design-harness-"));
      try {
        const worker = new NodeWorkerThreads.Worker(
          NodePath.join(import.meta.dirname, "scripts/build-design-harness.ts"),
          {
            env: { ...process.env, [DESIGN_HARNESS_PASS]: "1" },
            workerData: {
              configFile: NodePath.join(import.meta.dirname, "vite.config.ts"),
              root,
              mode,
              logLevel: "warn",
              publicDir: false,
              build: { outDir: directory, emptyOutDir: true, manifest: false },
            } satisfies InlineConfig,
          },
        );
        const completed = new Promise<Error | undefined>((resolve) => {
          let failure: Error | undefined;
          worker.once("error", (error) => {
            failure = error;
          });
          worker.once("exit", (code) => {
            resolve(
              failure ??
                (code === 0
                  ? undefined
                  : new Error(`Design harness build exited with code ${code}`)),
            );
          });
        });
        harness = { directory, worker, completed, appWritten: false };
      } catch (error) {
        NodeFS.rmSync(directory, { recursive: true, force: true });
        throw error;
      }
    },
    writeBundle() {
      if (harness) harness.appWritten = true;
    },
    closeBundle: {
      order: "post",
      sequential: true,
      async handler() {
        const current = harness;
        harness = undefined;
        if (!current) return;
        try {
          if (!current.appWritten) {
            await current.worker.terminate();
            return;
          }
          const failure = await current.completed;
          if (failure) throw failure;
          const { root, build } = this.environment.config;
          await NodeFS.promises.cp(current.directory, NodePath.resolve(root, build.outDir), {
            recursive: true,
            force: false,
          });
        } finally {
          await NodeFS.promises.rm(current.directory, { recursive: true, force: true });
        }
      },
    },
  };
}

async function reportReactCompilerTime(compiler: ReturnType<typeof babel>) {
  const plugin = await compiler;
  const transform = plugin.transform;
  if (typeof transform !== "object") throw new Error("Missing Babel transform hook");

  // Rolldown omits a duration when calls overlap. Count each elapsed interval once.
  const handler = transform.handler;
  let pending = 0;
  let startedAt = 0;
  let elapsed = 0;
  let count = 0;
  transform.handler = async function (...args) {
    if (pending++ === 0) startedAt = performance.now();
    try {
      return await handler.apply(this, args);
    } finally {
      if (--pending === 0) elapsed += performance.now() - startedAt;
      count++;
    }
  };
  const timing: Plugin = {
    name: "mate:react-compiler-timing",
    buildEnd(error) {
      if (!error)
        this.info(`React Compiler took ${(elapsed / 1000).toFixed(2)}s (${count} transforms)`);
      elapsed = 0;
      count = 0;
    },
  };
  return [plugin, timing];
}

export default defineConfig(({ command, mode }) => {
  process.env.VITE_HQ_ORIGIN ||= command === "build" ? PRODUCTION_HQ_ORIGIN : ALFA_HQ_ORIGIN;
  const designHarness = command === "serve" ? "beside" : configuredDesignHarness;
  /** This build writes the harness's page alone: the harness setup, or a `beside` build's second pass. */
  const harnessBuild = command === "build" && (designHarness === "alone" || designHarnessPass);
  const compilerPreset = reactCompilerPreset();
  const unitTest = command === "serve" && mode === "test";
  const compiler = babel({
    // The build can run two passes at once. Give each pass two Babel workers, except where the
    // builder says it has no room (`buildHasRoom`).
    parallel: command === "build" && buildHasRoom ? 2 : false,
    // Parse linked workspace sources outside the web root with the same options.
    parserOpts: { plugins: ["typescript", "jsx"] },
    presets: [compilerPreset],
    exclude: [
      // The plugin's own default, which a given list replaces.
      /[/\\]node_modules[/\\]|^\0rolldown\/runtime\.js$/u,
      // The compiler rejects every component of these files, after its longest analyses
      // (ChatView 8 s on a laptop, 59-67 s on a 2-core dev pool), so the app ships them
      // uncompiled either way. Remove a file once its components follow React's rules.
      /\/src\/components\/(ChatView|zerops\/ZeropsDataPanel)\.tsx$/u,
    ],
  });
  const compilerCacheDirectory = process.env.MATE_REACT_COMPILER_CACHE?.trim();
  const compilerCache =
    command === "build" && compilerCacheDirectory
      ? cacheReactCompiler(
          compiler,
          NodePath.resolve(import.meta.dirname, "../..", compilerCacheDirectory),
          NodePath.join(import.meta.dirname, "vite.config.ts"),
        )
      : undefined;
  // The dev pool's Draft serves without the compiler (`.zcp/dev-servers.json`): on the pool's
  // 2-core container its first pass costs about 280 s of a fresh lease's 314 s to the whole app.
  const withoutCompiler =
    unitTest || (command === "serve" && process.env.MATE_DEV_REACT_COMPILER === "off");
  const compiling = compilerCache?.compiler ?? compiler;
  const packages = NodePath.resolve(import.meta.dirname, "../../packages");
  const workspace =
    command === "serve" && !process.env.VITEST
      ? workspacePackages(NodePath.join(import.meta.dirname, "src"), packages)
      : undefined;
  return {
    base,
    assetsInclude: ["**/*.wasm"],
    plugins: [
      documentTitlePlugin(),
      preconnectPlugin(),
      devCompressionPlugin(),
      realConfigChangesPlugin(workspace?.sources ?? []),
      ...(workspace ? [workspacePackagesPlugin(workspace, packages)] : []),
      ...(withoutCompiler ? [bundledDepsWithoutMapsPlugin()] : []),
      ...(process.env.T3CODE_WEB_ANALYZE === "1" ? [bundleCompositionPlugin()] : []),
      ...(designHarness === undefined
        ? []
        : designHarnessPlugins({
            alone: designHarness === "alone" && !designHarnessPass,
            writesPage: harnessBuild,
          })),
      // Bundled dev serves a page's modules in chunks of its own.
      ...(base === "/" && !bundledDev ? [designPageModulesPlugin()] : []),
      // Without room, the harness pass is a process of its own after this build (`build:harness`).
      ...(designHarness === "beside" && !harnessBuild && buildHasRoom
        ? [designHarnessBesidePlugin()]
        : []),
      ...(base === "/" &&
      !harnessBuild &&
      ["app-shell", "retire"].includes(configuredAppShellWorker)
        ? [appShellWorkerPlugin(configuredAppShellWorker), appShellFilesPlugin()]
        : []),
      ...(base === "/" ? [bootEntryPlugin()] : []),
      // The app build has generated the route tree before it starts the harness worker.
      tanstackRouter({ autoCodeSplitting: true, enableRouteGeneration: !designHarnessPass }),
      ...(bundledDev ? [bundledDevRefreshGlobalsPlugin()] : []),
      react(),
      ...(withoutCompiler
        ? []
        : [
            command === "build" && !harnessBuild ? reportReactCompilerTime(compiling) : compiling,
            ...(compilerCache ? [compilerCache.plugin] : []),
          ]),
      tailwindcss(),
    ],
    optimizeDeps: {
      include: [
        "@pierre/diffs",
        "@pierre/diffs/editor",
        "@pierre/diffs/react",
        "@pierre/diffs/worker/worker.js",
        "effect/Array",
        "effect/Order",
        "react-dom/client",
        ...(workspace?.specifiers ?? []),
      ],
      rolldownOptions: {
        // The workspace packages export their TypeScript source.
        moduleTypes: { ".ts": "ts", ".tsx": "tsx" },
        output: {
          // One chunk beside the entries, where the optimizer would split hundreds. Each module in it
          // runs when something imports it, as from a chunk of its own: the diff worker's listener
          // stays out of the window and the window's code out of the worker.
          // What the app imports only when it draws it (highlighter grammars, diagrams, HEIC photos) is a
          // chunk of its own, which a page load does not wait for.
          codeSplitting: {
            groups: [
              { name: "on-demand", test: ON_DEMAND_PACKAGES, priority: 1 },
              { name: "shared", test: /./u },
            ],
          },
          strictExecutionOrder: true,
          // Vite keeps the bundle while this config is the same: a package edit made while no server
          // ran must change it.
          ...(workspace && { banner: `/* workspace packages ${workspace.fingerprint} */` }),
        },
      },
    },
    define: {
      // In dev mode, tell the web app where the WebSocket server lives
      "import.meta.env.VITE_WS_URL": JSON.stringify(configuredWsUrl ?? ""),
      // Pinned explicitly rather than left to Vite's automatic VITE_ exposure:
      // under single-origin dev this must stay empty even when a `.env`
      // supplies it, so the client falls back to window.location.origin.
      "import.meta.env.VITE_HTTP_URL": JSON.stringify(configuredHttpUrl ?? ""),
      "import.meta.env.VITE_HOSTED_APP_URL": JSON.stringify(configuredHostedAppUrl ?? ""),
      "import.meta.env.VITE_HOSTED_APP_CHANNEL": JSON.stringify(configuredHostedAppChannel),
      "import.meta.env.APP_VERSION": JSON.stringify(configuredAppVersion),
      "import.meta.env.APP_COMMIT": JSON.stringify(builtCommit),
      "import.meta.env.APP_BUILD": JSON.stringify(builtIdentity),
      "import.meta.env.VITE_APP_SHELL_WORKER": JSON.stringify(configuredAppShellWorker),
      "import.meta.env.VITE_DESIGN_HARNESS": JSON.stringify(designHarness ?? ""),
    },
    resolve: {
      tsconfigPaths: true,
      dedupe: ["react", "react-dom"],
    },
    experimental: {
      bundledDev,
    },
    server: {
      host,
      port,
      strictPort: true,
      allowedHosts,
      // Transform the whole module graph at server start instead of on the
      // first request. Without this, a cold worktree discovers and transforms
      // modules one import-level at a time while the browser waits — which
      // over a tailnet origin turns into minutes of waterfall.
      warmup: {
        clientFiles: ["./src/main.tsx"],
      },
      ...(devProxyTarget
        ? {
            // One entry per shared prefix; the server's dev catch-all 404s the
            // same list, so the two sides cannot drift. `/ws` is the app's own
            // socket — Vite's HMR socket is matched separately and exactly
            // (path "/" plus a vite-hmr subprotocol), so the two upgrade
            // handlers don't collide.
            proxy: Object.fromEntries(
              DEV_PROXIED_PATH_PREFIXES.map((prefix) => [
                prefix,
                {
                  target: devProxyTarget,
                  changeOrigin: true,
                  ...(prefix === "/ws" ? { ws: true } : {}),
                },
              ]),
            ),
          }
        : {}),
      // A HOST given by hand pins the HMR socket to it; the dev runner clears it.
      // Everywhere else, leaving this unset lets the client derive it from the
      // page origin, which is what makes HMR work over the LAN instead of
      // failing an attempt against the wrong machine's localhost first.
      // (Vite 8 logs connection state via console.debug — enable "Verbose".)
      ...(explicitHost
        ? {
            hmr: {
              protocol: "ws",
              host: explicitHost,
              clientPort: port,
            },
          }
        : {}),
    },
    build: {
      outDir: "dist",
      emptyOutDir: true,
      manifest: true,
      sourcemap: buildSourcemap,
      rolldownOptions: {
        // A build writes one page: the app's, or the harness's in its own pass. Bundled dev
        // serves only its inputs' pages, so the dev server takes both.
        ...(harnessBuild || command === "serve"
          ? {
              input: [...(harnessBuild ? [] : ["index.html"]), DESIGN_HARNESS_PAGE].map((page) =>
                NodePath.resolve(import.meta.dirname, page),
              ),
            }
          : {}),
        // Shared startup modules belong to one fetch, rather than a request for each icon/helper.
        // The tag follows the actual static graph and leaves demanded surfaces outside it. Beside
        // the harness page each entry starts on its own: one startup chunk would hold both entries
        // and run the app's on a harness page.
        output:
          harnessBuild || command === "serve"
            ? {}
            : { codeSplitting: { groups: [{ name: "startup", tags: ["$initial" as const] }] } },
      },
    },
    test: {
      reporters: checkReporters(process.env),
      projects: [defineProject(unitTestProject), defineProject(isolatedUnitTestProject)],
    },
  };
});
