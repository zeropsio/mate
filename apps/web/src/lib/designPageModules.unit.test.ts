import { expect, it } from "vite-plus/test";

import { heldModule } from "../../scripts/designPageModules";

const at = "https://design-page.invalid";

// witness: apps/web/scripts/designPageModules.ts | const { pathname, search } = new URL(specifier, ORIGIN + url); → const { pathname, search } = new URL(specifier, ORIGIN);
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

// witness: apps/web/scripts/designPageModules.ts | if (literal === undefined) return undefined; → if (literal === undefined) continue;
it("WL-DESIGNASKED: A design page's module that reads its own address, or names a later import only as it runs, stays the server's to answer; breaks: a worker or a lazy part looks for its file under a blob's address", () => {
  const held = (code: string) => heldModule("/src/x.ts", code) !== undefined;
  expect(held('new Worker(new URL("/src/w.ts", import.meta.url));')).toBe(false);
  expect(held("const load = (name) => import(name);")).toBe(false);
  // React's refresh footer names the address only to a hot update, which the server answers.
  expect(held("RefreshRuntime.__hmr_import(import.meta.url).then(() => {});")).toBe(true);
});
