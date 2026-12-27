// @effect-diagnostics nodeBuiltinImport:off -- it reads the repository's zerops.yml and nginx files.
import { expect, it } from "vite-plus/test";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import { parse as parseYaml } from "yaml";

import { resolveSetup } from "./deploy-web.ts";

interface StaticSetup {
  readonly build: {
    readonly buildCommands: ReadonlyArray<string>;
    readonly deployFiles: ReadonlyArray<string>;
  };
  readonly run: { readonly siteConfigPath?: string; readonly routing?: unknown };
}

const root = NodePath.join(import.meta.dirname, "..");
const zerops = parseYaml(NodeFS.readFileSync(NodePath.join(root, "zerops.yml"), "utf8"));
const setup = (name: string) => resolveSetup(zerops, name) as unknown as StaticSetup;
const nginx = (path: string) =>
  NodeFS.readFileSync(NodePath.join(root, "infra/web", path), "utf8").replace(/^\s*#.*\n/gm, "");
const headers = (block: string) =>
  Object.fromEntries(
    [...block.matchAll(/add_header (\S+) ("[^"]*"|\S+?)(?: always)?;/g)].map((one) => [
      one[1],
      one[2]!.replaceAll('"', ""),
    ]),
  );
const location = (name: string) => {
  const files = nginx("nginx/files.conf");
  const start = files.indexOf(`location ${name} {`);
  return start < 0 ? "" : files.slice(start, files.indexOf("\n}", start));
};

const PAGE = { "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff" };

// witness: infra/web/nginx/hosted.conf | "frame-ancestors 'self'" → "frame-ancestors *"
it("GA-FRAMING: The hosted web's page (production and the test targets' staging) may be framed only by its own origin, and tells another site at most its origin; breaks: another site frames a signed-in Mate web under its own overlay and the person's click approves or merges", () => {
  for (const name of ["prod", "staging"]) {
    expect(headers(nginx(setup(name).run.siteConfigPath!)), name).toEqual({
      ...PAGE,
      "Content-Security-Policy": "frame-ancestors 'self'",
      "X-Frame-Options": "SAMEORIGIN",
      "Referrer-Policy": "strict-origin-when-cross-origin",
    });
  }
  expect(headers(nginx(setup("dev").run.siteConfigPath!))).toEqual(PAGE);
  for (const name of ["preview", "harness"]) {
    expect(headers(nginx(setup(name).run.siteConfigPath!)), name).toEqual({
      ...PAGE,
      "X-Robots-Tag": "noindex",
    });
  }
  // A header stated in the page's own location would drop every one above.
  expect(location("/")).toContain("/index.html;");
  expect(headers(location("/"))).toEqual({});
});

// witness: infra/web/nginx/files.conf | try_files $uri @asset; → try_files $uri /index.html;
it("GA-GONE: A script the web no longer has is a 404 nothing keeps, and every static setup serves the build's packed scripts through that file; breaks: a browser keeps the page for a year under a script's address and the app never starts there", () => {
  expect(location("^~ /assets/")).toContain("try_files $uri @asset;");
  expect(location("@asset")).toContain("try_files $uri @gone;");
  expect(location("@gone")).toContain("return 404;");
  expect(headers(location("@gone"))["Cache-Control"]).toBe("no-store");
  // Asked again each time, by the page's own headers: a connector finds the live version or none.
  expect(location("^~ /computer/")).toContain("try_files $uri @gone;");
  expect(headers(location("^~ /computer/"))).toEqual({});
  for (const name of ["prod", "staging", "dev", "preview", "harness"]) {
    const { build, run } = setup(name);
    expect(run.routing, name).toBeUndefined();
    expect(nginx(run.siteConfigPath!), name).toContain("include /var/www/nginx/files.conf;");
    expect(build.deployFiles, name).toEqual(
      expect.arrayContaining(["apps/web/~dist", "apps/web/~packed", "infra/web/~nginx"]),
    );
    expect(build.buildCommands.at(-1), name).toContain("build:pack");
  }
});
