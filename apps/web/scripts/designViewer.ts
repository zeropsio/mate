// @effect-diagnostics nodeBuiltinImport:off -- Vite's build runs in Node, outside Effect.
/**
 * The design viewer (`src/designViewer.tsx`) packed as a design handed on carries it: one classic
 * script and one stylesheet among the web client's own files, named by what they hold and told to
 * the app by `virtual:design-viewer`: under a name that stays, a browser or the cache in front of
 * the app hands on the viewer of an earlier release. Packed once with each build; Export and Share
 * copy the two as they stand. The stylesheet holds the rules of the files the script is built from,
 * never the whole app's. A classic
 * script, since a folder opened from disk loads no module. A dev server packs it when it is first
 * asked for and again once a file changed.
 */
import * as NodePath from "node:path";

import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { build, type Plugin } from "vite-plus";

import { VIEWER_SCRIPT, VIEWER_SERVED, VIEWER_STYLE } from "@t3tools/shared/design/io/handedOn";

const web = NodePath.join(import.meta.dirname, "..");

/** The app's word for where the two files are: `viewerScript` and `viewerStyle`, addresses. */
const VIEWER_MODULE = "virtual:design-viewer";
const RESOLVED = `\0${VIEWER_MODULE}`;
const viewerModule = (script: string, style: string) =>
  `export const viewerScript = ${script};\nexport const viewerStyle = ${style};\n`;

/**
 * Tailwind's browser build is a file of the folder (`TAILWIND_FILE`, the viewer's canvas is given
 * its address), never a copy in the script; and the viewer hands nothing on itself, so it carries
 * no way to itself.
 */
const viewerOnly = (): Plugin => ({
  name: "mate:design-viewer-only",
  enforce: "pre",
  resolveId: (id) =>
    id === "@tailwindcss/browser?raw"
      ? "\0viewer-tailwind"
      : id === VIEWER_MODULE
        ? RESOLVED
        : null,
  load: (id) =>
    id === "\0viewer-tailwind"
      ? `throw new Error("A design handed on loads Tailwind from its folder.");`
      : id === RESOLVED
        ? viewerModule('""', '""')
        : null,
});

const ENTRY = NodePath.join(web, "src/designViewer.tsx");
/** Where the viewer's own stylesheet stands for the pack: beside the app's, which it replaces. */
const STYLESHEET = NodePath.join(web, "src/design-viewer.css");

/**
 * The web client's files the viewer's script is built from: its stylesheet's sources, so it
 * holds the rules of what the viewer draws and nothing of the rest of the app. Read by building the
 * script once with every stylesheet empty.
 */
async function viewerSources(): Promise<ReadonlyArray<string>> {
  // The web client's own: what it draws is said there (a shared module's words are no classes).
  const own = NodePath.join(web, "src") + NodePath.sep;
  const built = await build({
    configFile: false,
    root: web,
    mode: "production",
    // What the script warns of the pack says once, below.
    logLevel: "error",
    publicDir: false,
    plugins: [
      viewerOnly(),
      {
        name: "mate:design-viewer-no-styles",
        enforce: "pre",
        // A stylesheet's text read as words (`?raw`) is a module that gives it: empty here too.
        load: (id) =>
          /\.css\?raw$/u.test(id) ? 'export default "";' : /\.css(?:\?|$)/u.test(id) ? "" : null,
      },
      react(),
    ],
    resolve: { tsconfigPaths: true, dedupe: ["react", "react-dom"] },
    build: {
      write: false,
      minify: false,
      sourcemap: false,
      lib: { entry: ENTRY, formats: ["iife"], name: "designViewer", fileName: () => VIEWER_SCRIPT },
    },
  });
  const ids = new Set<string>();
  for (const output of Array.isArray(built) ? built : [built]) {
    if (!("output" in output)) continue;
    for (const file of output.output)
      if (file.type === "chunk") for (const id of file.moduleIds) ids.add(id);
  }
  return [...ids].filter(
    (id) =>
      /\.[jt]sx?$/u.test(id) &&
      id.startsWith(own) &&
      !id.includes(`${NodePath.sep}node_modules${NodePath.sep}`),
  );
}

/**
 * The viewer's stylesheet in the place of the app's (`index.css`, which the viewer imports for the
 * dev pages): Tailwind with no sources of its own and each file the script is built from named as
 * one, over the app's foundation, base, tokens and the face's drawing. It holds the rules of what
 * the viewer draws, never the whole app's.
 */
const viewerStylesheet = (sources: ReadonlyArray<string>): Plugin => ({
  name: "mate:design-viewer-stylesheet",
  enforce: "pre",
  resolveId: (id, importer) => (importer === ENTRY && id === "./index.css" ? STYLESHEET : null),
  load: (id) =>
    id === STYLESHEET
      ? [
          '@import "tailwindcss" source(none);',
          ...sources.map((file) => `@source ${JSON.stringify(file)};`),
          ...VIEWER_STYLES.map((file) => `@import ${JSON.stringify(file)};`),
        ].join("\n")
      : null,
});

/** The app's stylesheets the viewer's look stands on. */
const VIEWER_STYLES = [
  "./styles/foundation.css",
  "./styles/base.css",
  "./styles/tokens.css",
  "./styles/mate-face.css",
  "./components/zerops/primitives/MateFaceMoments.css",
];

/** The viewer's two files by their names. */
export async function packDesignViewer(): Promise<ReadonlyMap<string, string | Uint8Array>> {
  const sources = await viewerSources();
  const built = await build({
    configFile: false,
    root: web,
    // The same file from a dev server as from a build: a visitor's copy is never a dev build.
    mode: "production",
    oxc: { jsx: { development: false } },
    logLevel: "warn",
    publicDir: false,
    plugins: [viewerOnly(), viewerStylesheet(sources), react(), tailwindcss()],
    resolve: { tsconfigPaths: true, dedupe: ["react", "react-dom"] },
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
    build: {
      write: false,
      minify: true,
      sourcemap: false,
      cssCodeSplit: false,
      lib: {
        entry: ENTRY,
        formats: ["iife"],
        name: "designViewer",
        fileName: () => VIEWER_SCRIPT,
        cssFileName: VIEWER_STYLE.replace(/\.css$/u, ""),
      },
    },
  });
  const files = new Map<string, string | Uint8Array>();
  for (const output of Array.isArray(built) ? built : [built]) {
    if (!("output" in output)) continue;
    for (const file of output.output) {
      if (file.fileName !== VIEWER_SCRIPT && file.fileName !== VIEWER_STYLE) continue;
      files.set(
        file.fileName,
        file.type === "chunk"
          ? file.code
          : // The app's own face is a file of the app, which no folder holds: the viewer's words
            // stand in the system's, and nothing is asked for that cannot come.
            String(file.source).replaceAll(/@font-face\s*\{[^}]*\/fonts\/[^}]*\}/gu, ""),
      );
    }
  }
  if (files.size !== 2) throw new Error("The design viewer's build made no script and stylesheet");
  return files;
}

/** `packs`: a build that carries the viewer; the harness's own build hands nothing on. */
export function designViewerPlugin({ packs }: { readonly packs: boolean }): Plugin {
  let packed: Promise<ReadonlyMap<string, string | Uint8Array>> | null = null;
  let building = false;
  return {
    name: "mate:design-viewer",
    configResolved(config) {
      building = config.command === "build";
    },
    resolveId: (id) => (id === VIEWER_MODULE ? RESOLVED : null),
    async load(id) {
      if (id !== RESOLVED) return null;
      const served = (file: string) =>
        `import.meta.env.BASE_URL + ${JSON.stringify(`${VIEWER_SERVED}${file}`)}`;
      if (!building || !packs) return viewerModule(served(VIEWER_SCRIPT), served(VIEWER_STYLE));
      const files = await packDesignViewer();
      const emitted = (file: string) => {
        const source = files.get(file);
        if (source === undefined) throw new Error(`The design viewer was packed without ${file}`);
        return `import.meta.ROLLUP_FILE_URL_${this.emitFile({ type: "asset", name: file, source })}`;
      };
      return viewerModule(emitted(VIEWER_SCRIPT), emitted(VIEWER_STYLE));
    },
    configureServer(server) {
      server.watcher.on("change", () => {
        packed = null;
      });
      server.middlewares.use((request, response, next) => {
        const asked = (request.url ?? "").split("?")[0]!;
        const at = asked.indexOf(`/${VIEWER_SERVED}`);
        const file = at === -1 ? null : asked.slice(at + VIEWER_SERVED.length + 1);
        if (file !== VIEWER_SCRIPT && file !== VIEWER_STYLE) return next();
        packed ??= packDesignViewer();
        packed.then(
          (files) => {
            response.setHeader(
              "content-type",
              file === VIEWER_SCRIPT ? "text/javascript" : "text/css",
            );
            response.end(files.get(file));
          },
          (failed: unknown) => {
            packed = null;
            next(failed);
          },
        );
      });
    },
  };
}
