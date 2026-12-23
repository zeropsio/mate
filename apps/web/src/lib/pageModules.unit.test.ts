import { createServer } from "vite-plus";
import { expect, it, onTestFinished } from "vite-plus/test";

import {
  heldModule,
  moduleReader,
  pageModules,
  pageModulesPlugin,
} from "../../scripts/pageModules";

const at = "https://page.invalid";

// witness: apps/web/scripts/pageModules.ts | const { pathname, search } = new URL(specifier, ORIGIN + url); → const { pathname, search } = new URL(specifier, ORIGIN);
it("WL-DESIGNHELD: A design page's module held as a blob names every import by its whole address and says which modules to hold with it; breaks: the page asks for the module again, a second copy of its state", () => {
  const code = [
    'import { a } from "/src/a.ts";',
    'import "./shared.js?v=1";',
    'export * from "/src/b.ts?import";',
    'const later = () => import("/src/c.tsx");',
    'const said = "/src/a.ts";',
  ].join("\n");
  expect(heldModule("/deps/x.js?v=1", code)).toEqual({
    code: [
      `import { a } from "${at}/src/a.ts";`,
      `import "${at}/deps/shared.js?v=1";`,
      `export * from "${at}/src/b.ts?import";`,
      `const later = () => import("${at}/src/c.tsx");`,
      'const said = "/src/a.ts";',
    ].join("\n"),
    imports: ["/src/a.ts", "/deps/shared.js?v=1", "/src/b.ts?import"],
    laterImports: ["/src/c.tsx"],
  });
});

// witness: apps/web/scripts/pageModules.ts | if (literal === undefined) return undefined; → if (literal === undefined) continue;
it("WL-DESIGNASKED: A design page's module that reads its own address, or names a later import only as it runs, stays the server's to answer; breaks: a worker or a lazy part looks for its file under a blob's address", () => {
  const held = (code: string) => heldModule("/src/x.ts", code) !== undefined;
  expect(held('new Worker(new URL("/src/w.ts", import.meta.url));')).toBe(false);
  expect(held("const load = (name) => import(name);")).toBe(false);
  // React's refresh footer names the address only to a hot update, which the server answers.
  expect(held("RefreshRuntime.__hmr_import(import.meta.url).then(() => {});")).toBe(true);
});

const FILES: Record<string, string> = {
  "/src/main.tsx": 'import { a } from "/a.ts"; import("/later.ts"); console.log(a);',
  "/a.ts": 'export { b as a } from "/b.ts";',
  "/b.ts": 'export const b = "held";',
  "/later.ts": "export const later = 1;",
};

// witness: apps/web/scripts/pageModules.ts | if (path === null) return entry.imports; → if (path === null) return [];
it("WL-APPHELD: On a dev server the app's page asks first for every module its entry imports at once, and not for what the entry imports later; breaks: Chrome asks for 1,400 modules one by one and stays blank where the balancer ends the connection", async () => {
  const server = await createServer({
    configFile: false,
    logLevel: "silent",
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, ws: false, watch: null },
    plugins: [
      pageModulesPlugin(),
      {
        name: "files",
        enforce: "pre",
        resolveId: (id) => (id in FILES ? id : undefined),
        load: (id) => FILES[id],
      },
    ],
  });
  onTestFinished(() => server.close());

  const page = '<div id="root"></div><script type="module" src="/src/main.tsx"></script>';
  expect(await server.transformIndexHtml("/index.html", page, "/chief")).toMatch(
    /<script src="\/@page-modules" onerror="[^"]+"><\/script>\s*<script type="module" src="\/src\/main\.tsx">/u,
  );
  const modules = await pageModules(server, null, moduleReader());
  expect([...modules.keys()].toSorted()).toEqual(["/a.ts", "/b.ts"]);
});
