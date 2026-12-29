/**
 * The hosted client's app-shell worker, built to `/sw.js` by `vite.config.ts`
 * (`appShellWorkerPlugin`, `VITE_APP_SHELL_WORKER=app-shell`) as one classic script: no module
 * worker, no chunk shared with the page. What it answers is `appShellWorker.ts`.
 *
 * **Updates take over at once** (`skipWaiting` + `clients.claim`). The worker keeps no state of a
 * page: it answers a bundle file by its content-named URL from caches whose names never change, and
 * the page only for the next navigation. A tab running an older bundle loses nothing to a newer
 * worker, so waiting for every tab to close would only keep an all-day tab on the old worker and
 * its bugs (and from the retiring one). The worker reloads no page whose app runs: a kept page the
 * origin has a newer one for is replaced before that.
 *
 * **Retiring it**: build with `VITE_APP_SHELL_WORKER=retire` (zerops.yml), which ships `retire.ts`
 * as `/sw.js` instead (`docs/operations/release-and-deploy.md`). Never delete `/sw.js` from the
 * origin: an update that finds no script keeps the installed worker.
 */

import { BUILD_MESSAGE, KEEP_MESSAGE, outcomeOf, PRECACHE_CALM_MS } from "./appShell.logic";
import { installStaticRoutes, makeAppShellWorker } from "./appShellWorker";
import { inTime } from "./appShellClient";
import { openMessage, ringOf, seesMessage } from "./bell.logic";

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

interface MessageEventOfPage extends ExtendableEvent {
  readonly data: unknown;
  readonly ports: readonly MessagePort[];
}

interface PushEventOfHq extends ExtendableEvent {
  readonly data: { json(): unknown } | null;
}

interface PressEvent extends ExtendableEvent {
  readonly notification: Notification;
}

interface PageClient {
  readonly url: string;
  readonly focused: boolean;
  readonly visibilityState: DocumentVisibilityState;
  focus(): Promise<PageClient>;
  postMessage(message: unknown, transfer?: readonly MessagePort[]): void;
}

interface WorkerScope {
  readonly registration: ServiceWorkerRegistration;
  readonly clients: {
    claim(): Promise<void>;
    matchAll(options: {
      readonly type: "window";
      readonly includeUncontrolled: boolean;
    }): Promise<readonly PageClient[]>;
    openWindow(path: string): Promise<unknown>;
  };
  skipWaiting(): Promise<void>;
  addEventListener(type: "install", listener: (event: RoutingInstallEvent) => void): void;
  addEventListener(type: "activate", listener: (event: ExtendableEvent) => void): void;
  addEventListener(type: "fetch", listener: (event: FetchEvent) => void): void;
  addEventListener(type: "message", listener: (event: MessageEventOfPage) => void): void;
  addEventListener(type: "push", listener: (event: PushEventOfHq) => void): void;
  addEventListener(type: "notificationclick", listener: (event: PressEvent) => void): void;
}

const worker = globalThis as unknown as WorkerScope;

const appShell = makeAppShellWorker({
  caches,
  fetch: (input, init) => fetch(input, init),
  scope: worker.registration.scope,
  calm: () => new Promise((resolve) => setTimeout(resolve, PRECACHE_CALM_MS)),
});

// The install waits for nothing the network brings: a browser subscribes to a push only with a worker
// that runs, and on a phone the page's files take longer than a person waits for a switch.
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
  event.waitUntil(routed.then(() => worker.skipWaiting()));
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

// The build is answered on the port the page sent, and never unasked.
worker.addEventListener("message", (event) => {
  const { data } = event;
  if (typeof data !== "object" || data === null || !("type" in data)) return;
  if (data.type === KEEP_MESSAGE) event.waitUntil(appShell.keepOriginPage());
  if (data.type !== BUILD_MESSAGE) return;
  event.ports[0]?.postMessage({ type: BUILD_MESSAGE, build: import.meta.env.APP_BUILD });
});

/** The app's open pages, the one the person has in front first. */
async function openPages(): Promise<readonly PageClient[]> {
  const pages = await worker.clients.matchAll({ type: "window", includeUncontrolled: true });
  const nearness = (page: PageClient) =>
    page.focused ? 2 : page.visibilityState === "visible" ? 1 : 0;
  return pages.toSorted((a, b) => nearness(b) - nearness(a));
}

/**
 * Whether the person sees `conversation` in the page in front, which alone knows what lies over it.
 * A page with that address that gives no answer is older than the question: it counts as seen.
 */
async function sees(front: PageClient | undefined, conversation: string): Promise<boolean> {
  if (front?.focused !== true || !new URL(front.url).pathname.endsWith(`/${conversation}`))
    return false;
  const { port1, port2 } = new MessageChannel();
  const answer = new Promise<boolean>((resolve) => {
    port1.onmessage = ({ data }: MessageEvent<unknown>) => resolve(data === true);
  });
  front.postMessage(seesMessage(conversation), [port2]);
  return (await inTime(answer, 1_000)) ?? true;
}

// HQ rings (mate-hq `spec/bell.md`). Every push shows a notification: a browser takes the permission
// away for one that shows nothing. Over the conversation it speaks of, open in front of the person,
// it leaves at once.
worker.addEventListener("push", (event) => {
  let payload: unknown;
  try {
    payload = event.data?.json();
  } catch {
    payload = undefined;
  }
  const { title, body, tag, path } = ringOf(payload);
  const show = async () => {
    const [front] = await openPages();
    const read = await sees(front, tag.replace(":", "/"));
    // `renotify` is not in the DOM library's options: a second ring of one tag sounds too.
    const options: NotificationOptions & { readonly renotify: boolean } = {
      body,
      tag,
      renotify: !read,
      silent: read,
      icon: "/icon-192.png",
      data: path,
    };
    await worker.registration.showNotification(title, options);
    if (!read) return;
    for (const shown of await worker.registration.getNotifications({ tag })) shown.close();
  };
  event.waitUntil(show());
});

// The press opens what the notification speaks of: in the app's page where one is open, else in a new one.
worker.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const path = typeof event.notification.data === "string" ? event.notification.data : "/";
  const open = async () => {
    const [front] = await openPages();
    if (front === undefined) return worker.clients.openWindow(path);
    await outcomeOf(front.focus());
    front.postMessage(openMessage(path));
  };
  event.waitUntil(open());
});
