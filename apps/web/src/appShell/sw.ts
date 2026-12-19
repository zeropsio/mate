/**
 * The hosted client's app-shell worker, built to `/sw.js` by `vite.config.ts`
 * (`appShellWorkerPlugin`, `VITE_APP_SHELL_WORKER=app-shell`) as one classic script: no module
 * worker, no chunk shared with the page. What it answers is `appShellWorker.ts`.
 *
 * **Updates take over at once** (`skipWaiting` + `clients.claim`). The worker keeps no state of a
 * page: it answers a bundle file by its content-named URL from caches whose names never change, and
 * the page only for the next navigation. A tab running an older bundle loses nothing to a newer
 * worker, so waiting for every tab to close would only keep an all-day tab on the old worker and
 * its bugs (and from the retiring one). The worker never reloads a page itself.
 *
 * **Retiring it**: build with `VITE_APP_SHELL_WORKER=retire` (zerops.yml), which ships `retire.ts`
 * as `/sw.js` instead (`docs/operations/release-and-deploy.md`). Never delete `/sw.js` from the
 * origin: an update that finds no script keeps the installed worker.
 */

import { BUILD_MESSAGE, outcomeOf, PRECACHE_CALM_MS } from "./appShell.logic";
import { installStaticRoutes, makeAppShellWorker } from "./appShellWorker";

interface ExtendableEvent extends Event {
  waitUntil(work: Promise<unknown>): void;
}

/** The install event of browsers with the Static Routing API (Chrome 123+). */
interface RoutingInstallEvent extends ExtendableEvent {
  addRoutes?(rules: readonly unknown[]): Promise<void>;
}

interface FetchEvent extends ExtendableEvent {
  readonly request: Request;
  /** A navigation's request as navigation preload sent it, where the browser has it. */
  readonly preloadResponse?: Promise<Response | undefined>;
  respondWith(response: Promise<Response>): void;
}

interface MessageEventOfPage extends Event {
  readonly data: unknown;
  readonly ports: readonly MessagePort[];
}

interface WorkerScope {
  readonly registration: ServiceWorkerRegistration;
  readonly clients: { claim(): Promise<void> };
  skipWaiting(): Promise<void>;
  addEventListener(type: "install", listener: (event: RoutingInstallEvent) => void): void;
  addEventListener(type: "activate", listener: (event: ExtendableEvent) => void): void;
  addEventListener(type: "fetch", listener: (event: FetchEvent) => void): void;
  addEventListener(type: "message", listener: (event: MessageEventOfPage) => void): void;
}

const worker = globalThis as unknown as WorkerScope;

const appShell = makeAppShellWorker({
  caches,
  fetch: (input, init) => fetch(input, init),
  scope: worker.registration.scope,
  calm: () => new Promise((resolve) => setTimeout(resolve, PRECACHE_CALM_MS)),
});

worker.addEventListener("install", (event) => {
  // Feature-detected: elsewhere every request reaches the handler, which passes what it does not route.
  const routed = installStaticRoutes(
    {
      addRoutes:
        typeof event.addRoutes === "function" ? (rules) => event.addRoutes!(rules) : undefined,
      URLPattern: typeof URLPattern === "function" ? URLPattern : undefined,
    },
    worker.registration.scope,
  );
  event.waitUntil(Promise.all([routed, appShell.install()]).then(() => worker.skipWaiting()));
});

// A navigation's request leaves while the worker starts (`serveShell` answers with it).
worker.addEventListener("activate", (event) => {
  const preload = outcomeOf(worker.registration.navigationPreload?.enable() ?? Promise.resolve());
  event.waitUntil(
    Promise.all([preload, outcomeOf(appShell.activate())]).then(() => worker.clients.claim()),
  );
});

worker.addEventListener("fetch", (event) => {
  const answer = appShell.answer(
    event.request,
    (work) => event.waitUntil(work),
    event.preloadResponse,
  );
  if (answer !== undefined) event.respondWith(answer);
});

// Answered on the port the page sent, and never unasked.
worker.addEventListener("message", (event) => {
  const { data } = event;
  if (typeof data !== "object" || data === null || !("type" in data)) return;
  if (data.type !== BUILD_MESSAGE) return;
  event.ports[0]?.postMessage({ type: BUILD_MESSAGE, build: import.meta.env.APP_BUILD });
});
