// @effect-diagnostics nodeBuiltinImport:off -- Vite's dev server runs outside Effect.
/**
 * A design page's modules in one answer on a dev server, where the browser asked for each alone.
 *
 * A design page draws a whole surface: 400 to 1,800 modules, one request each. Zerops' balancer ends
 * an HTTP/2 connection after 1,000 requests and the browser fails those still queued on it, so a
 * page over that opened by luck through a Draft's address (the kit 3 times of 11). The page's first
 * script brings every module its entry imports, each under its own address in the page's import map:
 * a module asked for by the page is the one the script brought, and every other request, a hot
 * update's among them, goes to the server as before. What the page loads later, by a dynamic
 * import, it still asks for. A browser that takes no second import map asks for everything itself.
 */
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import { parseSync, type Plugin, type TransformResult, type ViteDevServer } from "vite-plus";

const ANSWER = "@design-modules";
const HARNESS_PAGE = "/src/design/harnessPage.ts";
/** Its tag; after an edit Vite writes the time of it into the address (`?t=`). */
const HARNESS_PAGE_TAG = /<script type="module" src="\/src\/design\/harnessPage\.ts(?:\?t=\d+)?">/u;
/** Stands for the page's origin: a module held as a blob has no address to resolve a path against. */
const ORIGIN = "https://design-page.invalid";
/**
 * Vite's own client finds its server by its address, the dependencies' shared chunk is one request,
 * and the page's own script runs at its address, where harnesses import it.
 */
const ASKED_ALONE =
  /^\/(?:@vite\/|@react-refresh|node_modules\/\.vite\/deps\/(?:shared|on-demand)-|src\/design\/harnessPage\.ts)/u;

interface HeldModule {
  readonly code: string;
  readonly imports: ReadonlyArray<string>;
  readonly laterImports: ReadonlyArray<string>;
}

/**
 * `code`, served at `url`, as it runs from a blob: its imports name whole addresses. Undefined where
 * it reads its own address for more than its hot updates, which a blob's cannot answer.
 */
export function heldModule(url: string, code: string): HeldModule | undefined {
  if (/(?<!__hmr_import\()\bimport\.meta\.(?:url|dirname|filename|resolve)\b/u.test(code))
    return undefined;
  const { module, errors } = parseSync(url.replace(/\?.*$/su, "") + ".js", code);
  if (errors.length > 0) return undefined;
  const addressOf = (specifier: string) => {
    if (!/^\.{0,2}\//u.test(specifier)) return undefined;
    const { pathname, search } = new URL(specifier, ORIGIN + url);
    return pathname + search;
  };
  const spans: Array<{ start: number; end: number; address: string }> = [];
  const imports: string[] = [];
  const requests = [
    ...module.staticImports.map(({ moduleRequest }) => moduleRequest),
    ...module.staticExports.flatMap(({ entries }) =>
      entries.flatMap(({ moduleRequest }) => (moduleRequest === null ? [] : [moduleRequest])),
    ),
  ];
  for (const { value, start, end } of requests) {
    if (spans.some((span) => span.start === start)) continue;
    const address = addressOf(value);
    if (address === undefined) continue;
    spans.push({ start, end, address });
    imports.push(address);
  }
  const laterImports: string[] = [];
  for (const { moduleRequest } of module.dynamicImports) {
    const { start, end } = moduleRequest;
    const literal = /^(["'])([^"'\\]+)\1$/u.exec(code.slice(start, end))?.[2];
    if (literal === undefined) return undefined;
    const address = addressOf(literal);
    if (address === undefined) continue;
    spans.push({ start, end, address });
    laterImports.push(address);
  }
  let held = "";
  let from = 0;
  for (const { start, end, address } of spans.toSorted((left, right) => left.start - right.start)) {
    held += code.slice(from, start) + JSON.stringify(ORIGIN + address);
    from = end;
  }
  return { code: held + code.slice(from), imports, laterImports };
}

/** The modules the harness page (`harnessPage.ts`) loads by name for the page at `path`. */
function drawnBy(root: string, path: string): ReadonlyArray<string> {
  const name = /^\/(design(?:-[\w-]+)?)\.html$/u.exec(path)?.[1]?.replace(/^design-/u, "");
  if (name === undefined) return ["/src/design/harnessKit.tsx"];
  const flow = `/src/design/${name}.flow.tsx`;
  if (NodeFS.existsSync(NodePath.join(root, flow))) return [flow, "/src/design/mount.tsx"];
  const page = NodePath.join(root, path);
  if (!NodeFS.existsSync(page)) return [];
  const harness = /<script[^>]*\bsrc="([^"]+)"/u.exec(NodeFS.readFileSync(page, "utf8"))?.[1];
  return harness === undefined ? [] : [harness, "/src/kit/flows/StateSwitch.tsx"];
}

/** Every module the page at `path` imports as it opens, by address. */
async function pageModules(
  server: ViteDevServer,
  path: string,
  heldOf: (url: string, result: TransformResult) => HeldModule | undefined,
): Promise<ReadonlyMap<string, string>> {
  const modules = new Map<string, string>();
  const seen = new Set<string>();
  const read = async (url: string): Promise<HeldModule | undefined> => {
    // The browser marks an asset it imports; the server's transform knows it without the mark.
    const asked = url.replace(/([?&])import(?:&|$)/u, "$1").replace(/[?&]$/u, "");
    // One that does not transform the page asks for itself, and shows the server's error.
    const result = await server.environments.client.transformRequest(asked).catch(() => null);
    return result === null ? undefined : heldOf(url, result);
  };
  const add = async (url: string): Promise<void> => {
    if (seen.has(url) || ASKED_ALONE.test(url)) return;
    seen.add(url);
    const held = await read(url);
    if (held === undefined) return;
    // Its source map stays at the server, which knows it by the module's address.
    const map = url.replace(/(?=\?|$)/u, ".map");
    modules.set(
      url,
      `${held.code}\n//# sourceURL=${ORIGIN}${url}\n//# sourceMappingURL=${ORIGIN}${map}\n`,
    );
    await Promise.all(held.imports.map(add));
  };
  const page = await read(HARNESS_PAGE);
  if (page === undefined) return modules;
  const drawn = new Set(drawnBy(server.config.root, path));
  await Promise.all(
    [
      ...page.imports,
      ...page.laterImports.filter(
        (url) => drawn.has(url.replace(/\?.*$/su, "")) || !/^\/src\/(?:design|kit)\//u.test(url),
      ),
    ].map(add),
  );
  return modules;
}

/** Runs in the page: names each module it brought in an import map. */
const answerOf = (modules: ReadonlyMap<string, string>) =>
  `{
const imports = {};
for (const [address, code] of ${JSON.stringify([...modules].toSorted(([left], [right]) => (left < right ? -1 : 1)))})
  imports[address] = URL.createObjectURL(new Blob([code.replaceAll(${JSON.stringify(ORIGIN)}, location.origin)], { type: "text/javascript" }));
const map = document.createElement("script");
map.type = "importmap";
map.textContent = JSON.stringify({ imports });
document.currentScript.after(map);
}`;

export function designPageModulesPlugin(): Plugin {
  const known = new WeakMap<TransformResult, { readonly held: HeldModule | undefined }>();
  const heldOf = (url: string, result: TransformResult) => {
    const before = known.get(result);
    if (before !== undefined) return before.held;
    const held = heldModule(url, result.code);
    known.set(result, { held });
    return held;
  };
  return {
    name: "mate:design-page-modules",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const { pathname, searchParams } = new URL(request.url ?? "/", ORIGIN);
        if (pathname !== `/${ANSWER}`) return next();
        pageModules(server, searchParams.get("page") ?? "/design/", heldOf).then((modules) => {
          const body = answerOf(modules);
          const etag = `"${NodeCrypto.createHash("sha256").update(body).digest("hex").slice(0, 16)}"`;
          response.setHeader("Cache-Control", "no-cache");
          response.setHeader("ETag", etag);
          response.setHeader("Content-Type", "text/javascript");
          if (request.headers["if-none-match"]?.includes(etag)) {
            response.statusCode = 304;
            return response.end();
          }
          return response.end(body);
        }, next);
      });
    },
    transformIndexHtml(html, { originalUrl }) {
      const page = new URL(originalUrl ?? "/design/", ORIGIN).pathname;
      // Before the page's script: a map names modules only for the imports that come after it.
      return html.replace(
        HARNESS_PAGE_TAG,
        (tag) => `<script src="/${ANSWER}?page=${encodeURIComponent(page)}"></script>\n    ${tag}`,
      );
    },
  };
}
