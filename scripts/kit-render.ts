// @effect-diagnostics nodeBuiltinImport:off globalConsole:off globalJsonInEffect:off globalTimers:off -- Host gate for a built web client.
import * as NodeChildProcess from "node:child_process";
import * as NodeFSP from "node:fs/promises";
import * as NodeHttp from "node:http";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import type * as NodeStream from "node:stream";
import * as NodeTimersPromises from "node:timers/promises";
import * as NodeURL from "node:url";

const dist = NodePath.resolve(import.meta.dirname, "../apps/web/dist");
const mountBudgetMs = 20_000;
// Pages rendering at once. Rendering is CPU bound: on CI's 4-vCPU runner 6 pages finish the states
// in about 96 s, 4 pages in 107 s, and 8 no sooner than 6.
const pageCount = 6;
const mimeTypes: Readonly<Record<string, string>> = {
  ".css": "text/css",
  ".html": "text/html",
  ".ico": "image/x-icon",
  ".js": "text/javascript",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".wasm": "application/wasm",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

async function statePaths(design: string) {
  const suffix = ".states.ts";
  const files = (await NodeFSP.readdir(design)).filter((name) => name.endsWith(suffix)).sort();
  const paths: string[] = [];
  for (const file of files) {
    const { default: flow } = (await import(
      NodeURL.pathToFileURL(NodePath.join(design, file)).href
    )) as {
      default: { states: ReadonlyArray<{ id: string }> };
    };
    for (const { id } of flow.states) {
      paths.push(`design-${file.slice(0, -suffix.length)}.html?state=${encodeURIComponent(id)}`);
    }
  }
  if (paths.length === 0) throw new Error("No kit states were found.");
  return paths;
}

/** The test browser the web package names, or the one of an override. */
export async function testBrowserOf(root: string, override: string | undefined) {
  const module = NodePath.join(root, "apps/web/test/testBrowser.ts");
  const { resolveTestBrowser } = (await import(NodeURL.pathToFileURL(module).href)) as {
    resolveTestBrowser(override: string | undefined): Promise<string>;
  };
  return resolveTestBrowser(override);
}

/** Read the checkout inputs before the gate lets witness replay edit the tree. */
export async function kitRenderArguments(root: string, browserOverride: string | undefined) {
  const executable = await testBrowserOf(root, browserOverride);
  return [executable, ...(await statePaths(NodePath.join(root, "apps/web/src/design")))];
}

/** A file of the built web client with its content type; none where the build has none. */
export async function distFile(path: string) {
  const file = NodePath.resolve(dist, `.${path === "/" ? "/index.html" : path}`);
  const body = file.startsWith(dist + NodePath.sep)
    ? await NodeFSP.readFile(file).catch(() => undefined)
    : undefined;
  return body === undefined
    ? undefined
    : { body, type: mimeTypes[NodePath.extname(file)] ?? "application/octet-stream" };
}

function distServer() {
  return NodeHttp.createServer(async (request, response) => {
    let path: string;
    try {
      path = decodeURIComponent(new URL(request.url ?? "/", "http://127.0.0.1").pathname);
    } catch {
      response.writeHead(400).end();
      return;
    }
    response.setHeader(
      "Cache-Control",
      path.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache",
    );
    response.setHeader("X-Content-Type-Options", "nosniff");
    const file = await distFile(path);
    if (file === undefined) {
      response.writeHead(404).end();
      return;
    }
    response.setHeader("Content-Type", file.type);
    response.end(file.body);
  });
}

export function until<T>(operation: Promise<T>, signal: AbortSignal): Promise<T> {
  const cancelled = Promise.withResolvers<never>();
  const abort = () => cancelled.reject(signal.reason);
  if (signal.aborted) abort();
  else signal.addEventListener("abort", abort, { once: true });
  return Promise.race([operation, cancelled.promise]).finally(() =>
    signal.removeEventListener("abort", abort),
  );
}

/**
 * The browser's DevTools address, from the line Chrome writes to stderr once it listens. Its
 * `DevToolsActivePort` file is no signal: macOS reports that file's creation to a watcher of the
 * profile late or not at all (3 of 10 launches, each about 3 s late), so a loaded machine waited out
 * the startup deadline on a browser that had listened within 200 ms.
 */
async function debuggerUrl(stderr: NodeStream.Readable, signal: AbortSignal): Promise<string> {
  const ready = Promise.withResolvers<string>();
  let seen = "";
  const read = (chunk: Buffer) => {
    seen += chunk.toString("utf8");
    const url = /DevTools listening on (ws:\/\/\S+)/u.exec(seen)?.[1];
    if (url !== undefined) ready.resolve(url);
    else seen = seen.slice(seen.lastIndexOf("\n") + 1);
  };
  stderr.on("data", read);
  try {
    return await until(ready.promise, signal);
  } finally {
    stderr.off("data", read);
    // Chrome keeps writing to stderr; a pipe nobody reads would fill and stall it.
    stderr.resume();
  }
}

interface RemoteValue {
  type: string;
  description?: string;
  unserializableValue?: string;
  value?: unknown;
}

/** What a page's session says; the listener reads the methods it knows. */
export interface PageEvent {
  readonly method: string;
  readonly params: unknown;
}

type RuntimeEvent =
  | { method: "Runtime.bindingCalled"; params: { name: string; payload: string } }
  | { method: "Runtime.consoleAPICalled"; params: { type: string; args: RemoteValue[] } }
  | {
      method: "Runtime.exceptionThrown";
      params: { exceptionDetails: { text: string; exception?: RemoteValue } };
    };

interface Reply {
  id: number;
  result?: unknown;
  error?: { message: string };
}

export class DevTools {
  readonly socket: WebSocket;
  readonly opened = Promise.withResolvers<void>();
  readonly signal: AbortSignal;
  private nextId = 0;
  private readonly replies = new Map<number, (reply: Reply) => void>();
  private readonly pages = new Map<string, (event: PageEvent) => void>();

  constructor(url: string, browser: AbortSignal) {
    const connection = new AbortController();
    this.signal = AbortSignal.any([browser, connection.signal]);
    this.socket = new WebSocket(url);
    this.socket.addEventListener("open", () => this.opened.resolve(), { once: true });
    this.socket.addEventListener("error", () =>
      connection.abort(new Error("Chrome DevTools WebSocket failed")),
    );
    this.socket.addEventListener("close", () =>
      connection.abort(new Error("Chrome DevTools WebSocket closed")),
    );
    this.socket.addEventListener("message", ({ data }) => {
      const message = JSON.parse(data as string) as Reply | (PageEvent & { sessionId: string });
      if ("id" in message) this.replies.get(message.id)?.(message);
      else this.pages.get(message.sessionId)?.(message);
    });
  }

  async send<Result = unknown>(
    method: string,
    params: Record<string, unknown> = {},
    sessionId?: string,
    signal = AbortSignal.any([this.signal, AbortSignal.timeout(mountBudgetMs)]),
  ): Promise<Result> {
    signal.throwIfAborted();
    const id = ++this.nextId;
    const reply = Promise.withResolvers<Reply>();
    this.replies.set(id, reply.resolve);
    try {
      this.socket.send(JSON.stringify({ id, method, params, sessionId }));
      const response = await until(reply.promise, signal);
      if (response.error) throw new Error(`${method}: ${response.error.message}`);
      return response.result as Result;
    } finally {
      this.replies.delete(id);
    }
  }

  observe(sessionId: string, listener: (event: PageEvent) => void) {
    this.pages.set(sessionId, listener);
    return () => this.pages.delete(sessionId);
  }
}

/**
 * The gate's sign-in case: the built app's own entry, opened signed out on an origin HQ's bridge
 * refuses, must draw the landing's way in (the session's status on `<html data-zerops-session>`,
 * the landing's byline under it) without an uncaught exception or console error. A bundle that
 * cannot boot, a session provider that never settles or a landing that throws leaves everyone
 * outside Mate, so it never lands. Online, the bridge at `hq.zerops.io` refuses this origin and the
 * landing offers a device login; offline, it gives up on the bridge: both draw the signed-out landing.
 */
const signedOutApp = "";
const mounted = `[data-kit-state], html[data-zerops-session="signed-out"] [data-zerops-byline]`;

/** The pages the 1-based part `shard` ("2/3") of a split kit render draws; every page without one. */
export function kitShard(pages: ReadonlyArray<string>, shard: string | undefined): string[] {
  if (shard === undefined) return [...pages];
  const [part, parts] = (/^([1-9]\d*)\/([1-9]\d*)$/u.exec(shard) ?? []).slice(1).map(Number);
  if (part === undefined || parts === undefined || part > parts)
    throw new Error(`KIT_RENDER_SHARD must be a part such as 2/3, not "${shard}"`);
  return pages.filter((_, index) => index % parts === part - 1);
}

/** Whether part `shard` opens the built app itself; the other parts read only the design pages. */
export const kitShardOpensApp = (shard: string | undefined): boolean =>
  kitShard([signedOutApp], shard).length > 0;

const binding = "kitRender";
const observer = `
if (window === window.top) {
  const report = globalThis.${binding};
  report(location.href);
  const observer = new MutationObserver(() => {
    if (document.querySelector(${JSON.stringify(mounted)})) {
      observer.disconnect();
      report("");
    }
  });
  observer.observe(document, {
    subtree: true, childList: true, attributes: true,
    attributeFilter: ["data-kit-state", "data-zerops-session"]
  });
}
`;

async function newPage(devTools: DevTools): Promise<string> {
  const { targetId } = await devTools.send<{ targetId: string }>("Target.createTarget", {
    url: "about:blank",
  });
  const { sessionId } = await devTools.send<{ sessionId: string }>("Target.attachToTarget", {
    targetId,
    flatten: true,
  });
  await devTools.send("Runtime.enable", {}, sessionId);
  await devTools.send(
    "Runtime.addBinding",
    { name: binding, executionContextName: binding },
    sessionId,
  );
  await devTools.send(
    "Page.addScriptToEvaluateOnNewDocument",
    { source: observer, worldName: binding },
    sessionId,
  );
  // Chrome only runs the new-document script on navigation with the Page domain enabled.
  await devTools.send("Page.enable", {}, sessionId);
  return sessionId;
}

const firstLine = (text: string) => text.split(/\r?\n/u, 1)[0] || "console.error";

/**
 * What `[data-whole]` holds of its page that its room cuts, at the widths of a phone and a desk. A
 * card in a column narrower than any phone's is the kit's own room, not the product's.
 */
const cut = `[...document.querySelectorAll("[data-whole]")]
  .filter((part) => part.clientWidth > 0 && !(part.closest("[data-change-card]")?.clientWidth < 300))
  .filter((part) => part.scrollHeight > part.clientHeight + 1 || part.scrollWidth > part.clientWidth + 1)
  .map((part) => part.textContent)`;
const widths = [390, 1440];

async function cutWords(devTools: DevTools, sessionId: string): Promise<string | undefined> {
  const read = async (expression: string) =>
    (
      await devTools.send<{ result: { value?: unknown } }>(
        "Runtime.evaluate",
        { expression, returnByValue: true, awaitPromise: true },
        sessionId,
      )
    ).result.value;
  const held = 'document.querySelector("[data-whole]") !== null';
  if (!(await read(held))) return undefined;
  const found: string[] = [];
  for (const width of widths) {
    await devTools.send(
      "Emulation.setDeviceMetricsOverride",
      { width, height: 900, deviceScaleFactor: 1, mobile: width < 768 },
      sessionId,
    );
    // A phone is touched, and a touched page draws its words larger.
    await devTools.send(
      "Emulation.setTouchEmulationEnabled",
      { enabled: width < 768, maxTouchPoints: 5 },
      sessionId,
    );
    // Loaded again at the width: a page resized while it stands keeps some of the old room.
    await devTools.send("Page.reload", {}, sessionId);
    for (let wait = 0; wait < 50; wait++) {
      await NodeTimersPromises.setTimeout(100, undefined, { signal: devTools.signal });
      if (await read(held)) break;
    }
    // The card's own room folds and opens in 260 ms, later on a busy machine: what is cut for good
    // is still cut at the last look.
    let words: readonly string[] = [];
    for (let look = 0; look < 6; look++) {
      await NodeTimersPromises.setTimeout(400, undefined, { signal: devTools.signal });
      words = (await read(cut)) as readonly string[];
      if (words.length === 0) break;
    }
    found.push(...words.map((line) => `${String(width)} px cuts “${line}”`));
  }
  await devTools.send("Emulation.clearDeviceMetricsOverride", {}, sessionId);
  await devTools.send("Emulation.setTouchEmulationEnabled", { enabled: false }, sessionId);
  return found.length > 0 ? found.join("; ") : undefined;
}

async function visit(
  devTools: DevTools,
  sessionId: string,
  url: string,
): Promise<string | undefined> {
  const mounted = Promise.withResolvers<boolean>();
  let firstError: string | undefined;
  let currentDocument = false;
  const leave = devTools.observe(sessionId, (said) => {
    const event = said as RuntimeEvent;
    // The injected script runs before page scripts, so old-page events cannot count for this URL.
    if (event.method === "Runtime.bindingCalled" && event.params.name === binding) {
      if (event.params.payload) currentDocument = event.params.payload === url;
      else if (currentDocument) mounted.resolve(true);
    } else if (currentDocument && firstError === undefined) {
      if (event.method === "Runtime.exceptionThrown") {
        const { exception, text } = event.params.exceptionDetails;
        firstError = firstLine(exception?.description ?? text);
      } else if (event.method === "Runtime.consoleAPICalled" && event.params.type === "error") {
        firstError = firstLine(
          event.params.args
            .map((arg) => arg.description ?? arg.unserializableValue ?? String(arg.value))
            .join(" "),
        );
      }
      if (firstError !== undefined) mounted.resolve(false);
    }
  });
  const deadline = AbortSignal.timeout(mountBudgetMs);
  const signal = AbortSignal.any([devTools.signal, deadline]);
  try {
    const { errorText } = await devTools.send<{ errorText?: string }>(
      "Page.navigate",
      { url },
      sessionId,
      signal,
    );
    if (errorText) return firstError ?? firstLine(errorText);
    if (await until(mounted.promise, signal))
      await NodeTimersPromises.setTimeout(200, undefined, { signal: devTools.signal });
    return firstError;
  } catch (error) {
    if (deadline.aborted && error === deadline.reason)
      return firstError ?? "did not mount within 20 s";
    throw error;
  } finally {
    leave();
  }
}

async function sweep(devTools: DevTools, origin: string, paths: string[]) {
  const queue = paths.entries();
  const errors = new Map<number, string>();
  await Promise.all(
    Array.from({ length: pageCount }, async () => {
      const page = await newPage(devTools);
      for (const [index, path] of queue) {
        const error =
          (await visit(devTools, page, `${origin}/${path}`)) ?? (await cutWords(devTools, page));
        if (error !== undefined) errors.set(index, error);
      }
    }),
  );
  return errors;
}

/** One headless Chrome on a profile of its own for `run`, closed and its profile removed after. */
export async function withBrowser<T>(
  executable: string,
  run: (devTools: DevTools) => Promise<T>,
  flags: readonly string[] = [],
): Promise<T> {
  const profile = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "mate-test-browser-"));
  const browser = new AbortController();
  const stop = () => browser.abort(new Error("Interrupted"));
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  process.once("SIGHUP", stop);
  const chrome = NodeChildProcess.spawn(
    executable,
    [
      `--user-data-dir=${profile}`,
      "--remote-debugging-port=0",
      "--headless=new",
      "--no-first-run",
      "--no-default-browser-check",
      "--no-sandbox",
      // The disposable profile starts without a macOS login keychain session.
      "--use-mock-keychain",
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
      "--disable-backgrounding-occluded-windows",
      ...flags,
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );
  chrome.once("error", (error) => browser.abort(error));
  const closed = new Promise<void>((done) =>
    chrome.once("close", (code, signal) => {
      browser.abort(new Error(`Chrome exited (${signal ?? code})`));
      done();
    }),
  );
  let devTools: DevTools | undefined;
  try {
    const deadline = AbortSignal.timeout(10_000);
    const startup = AbortSignal.any([browser.signal, deadline]);
    try {
      devTools = new DevTools(await debuggerUrl(chrome.stderr, startup), browser.signal);
      await until(devTools.opened.promise, AbortSignal.any([startup, devTools.signal]));
    } catch (error) {
      if (deadline.aborted && error === deadline.reason)
        throw new Error("Chrome DevTools did not open within 10 s", { cause: error });
      throw error;
    }
    return await run(devTools);
  } finally {
    const force = setTimeout(() => chrome.kill("SIGKILL"), 1_000);
    if (devTools === undefined) chrome.kill();
    else void devTools.send("Browser.close").catch(() => chrome.kill());
    await closed;
    clearTimeout(force);
    devTools?.socket.close();
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
    process.off("SIGHUP", stop);
    await NodeFSP.rm(profile, { recursive: true, force: true });
  }
}

async function main(args: readonly string[]) {
  const started = performance.now();
  const [executable, ...paths] = args;
  if (executable === undefined || paths.length === 0) throw new Error("No kit render inputs");
  await NodeFSP.access(NodePath.join(dist, "design.html"));
  const server = distServer();
  try {
    await new Promise<void>((listening, fail) => {
      server.once("error", fail);
      server.listen(0, "127.0.0.1", () => {
        server.off("error", fail);
        listening();
      });
    });
    const address = server.address();
    if (address === null || typeof address === "string") throw new Error("No kit render HTTP port");
    const origin = `http://127.0.0.1:${address.port}`;
    const shard = process.env.KIT_RENDER_SHARD;
    const pages = kitShard([signedOutApp, ...paths], shard);
    const errors = await withBrowser(executable, (devTools) => sweep(devTools, origin, pages));
    for (const [index, path] of pages.entries()) {
      const error = errors.get(index);
      const page = path === signedOutApp ? "sign-in (the app signed out)" : path;
      if (error !== undefined) console.error(`kit render: ${page}: ${error}`);
    }
    console.log(
      `kit render · ${pages.length} of ${paths.length + 1} pages${shard === undefined ? "" : ` (part ${shard})`} · ${((performance.now() - started) / 1000).toFixed(2)}s`,
    );
    if (errors.size > 0) process.exitCode = 1;
  } finally {
    server.close();
    server.closeAllConnections();
  }
}

if (import.meta.main) {
  try {
    const args = process.argv.slice(2);
    await main(
      args.length > 0
        ? args
        : await kitRenderArguments(
            NodePath.resolve(import.meta.dirname, ".."),
            process.env.MATE_CHROME_BIN,
          ),
    );
  } catch (error) {
    console.error(`kit render: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
