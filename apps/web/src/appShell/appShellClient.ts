/**
 * The page's side of the app-shell worker (`sw.ts`): whether this load registers it, and which
 * build the origin serves now, as its newest worker names it.
 *
 * **Only the hosted build at an origin root.** The build says so (`VITE_APP_SHELL_WORKER`, set by
 * zerops.yml's `prod` and `staging` only), and the page checks what it runs as: a production
 * bundle (never Vite's dev server), the hosted-static app (`isHostedStaticApp`), served at `/` (a
 * Mate's container serves the same source under `/mate/`, built without the variable), outside
 * Electron (the desktop shell loads the hosted origin but owns its own cache), in a secure context
 * where `navigator.serviceWorker` exists.
 */

import { BUILD_MESSAGE, outcomeOf } from "./appShell.logic";

type AppShellWorkerMode = "app-shell" | "retire" | "none";

export interface AppShellWorkerSite {
  /** `VITE_APP_SHELL_WORKER` as built. */
  readonly mode: string | undefined;
  readonly production: boolean;
  readonly hosted: boolean;
  /** `appBasePath()`: `""` at an origin root. */
  readonly basePath: string;
  readonly electron: boolean;
  readonly serviceWorkers: boolean;
}

/**
 * `app-shell` registers the worker, `retire` unregisters whatever this origin registered (the kill
 * switch, wherever it runs), `none` leaves the browser's workers alone.
 */
export function appShellWorkerMode(site: AppShellWorkerSite): AppShellWorkerMode {
  if (!site.serviceWorkers) return "none";
  const mode = site.mode?.trim().toLowerCase();
  if (mode === "retire") return "retire";
  if (mode !== "app-shell") return "none";
  if (!site.production || !site.hosted || site.basePath !== "" || site.electron) return "none";
  return "app-shell";
}

/**
 * Registers (or retires) the worker once the page has loaded, so it never competes with the boot.
 * Registering the same script again changes nothing; the browser itself checks `/sw.js` for a
 * newer worker on navigations, and `updateViaCache: "none"` keeps that check out of the HTTP
 * cache. That flag carries it: mate.zerops.io's Cloudflare hands browsers root `.js` and `.svg`
 * files with `max-age=14400` whatever nginx's `no-cache` says, while its edge still revalidates
 * them with the origin (`curl -sI https://mate.zerops.io/sw.js`, 2026-11-06).
 */
export function startAppShellWorker(mode: AppShellWorkerMode): void {
  if (mode === "none") return;
  const run = () => {
    const container = navigator.serviceWorker;
    if (mode === "retire") {
      void outcomeOf(
        container
          .getRegistrations()
          .then((registrations) => Promise.all(registrations.map((entry) => entry.unregister()))),
      );
      return;
    }
    // A refused registration leaves the page as it is without the worker; the next load asks again.
    void outcomeOf(
      container.register("/sw.js", { scope: "/", updateViaCache: "none" }).then((registration) => {
        ask = liveBuildQuestion(container, registration);
        container.addEventListener("controllerchange", () => askLiveBuild());
      }),
    );
  };
  if (document.readyState === "complete") run();
  else window.addEventListener("load", run, { once: true });
}

/** Hears which build the worker names; `null` for an answer that names none. */
type BuildListener = (build: string | null) => void;

/** Who hears the answers: the open account (`zerops/accountLiveBuild.ts`), else nobody. */
let follower: BuildListener | null = null;

/** Asks, on a page that registered the worker. */
let ask: (() => Promise<void>) | null = null;

/**
 * Has `listener` hear which build the worker names, each time it is asked: by `askLiveBuild`, or by
 * a newer worker taking over. Returns the way to stop, which leaves a newer follower alone.
 */
export function followLiveBuild(listener: BuildListener): () => void {
  follower = listener;
  return () => {
    if (follower === listener) follower = null;
  };
}

/**
 * Checks `/sw.js` for a newer worker and asks the one in control which build it is. Nothing on a
 * page without the worker, or one nobody follows.
 */
export function askLiveBuild(): void {
  if (follower !== null) void ask?.();
}

function buildNamed(answer: unknown): string | null {
  if (typeof answer !== "object" || answer === null || !("build" in answer)) return null;
  return typeof answer.build === "string" ? answer.build : null;
}

/**
 * One update check at a time: an event that comes during one starts none. A check that fails
 * (offline, an origin that fails) asks nothing; the next event checks again. A worker older than
 * the question never answers it, and the next question takes its place.
 */
function liveBuildQuestion(
  container: ServiceWorkerContainer,
  registration: ServiceWorkerRegistration,
): () => Promise<void> {
  let checking = false;
  let answer: MessagePort | null = null;
  return async () => {
    if (checking) return;
    checking = true;
    const checked = await outcomeOf(registration.update());
    checking = false;
    if (checked !== "done") return;
    // While a newer worker installs or takes over, the one in control no longer speaks for the
    // origin (a page of the new build would hear the old one): its `controllerchange` asks again.
    const worker = container.controller;
    if (worker === null || worker !== registration.active) return;
    if (registration.installing !== null || registration.waiting !== null) return;
    answer?.close();
    const { port1, port2 } = new MessageChannel();
    answer = port1;
    port1.addEventListener("message", (event: MessageEvent<unknown>) => {
      port1.close();
      follower?.(buildNamed(event.data));
    });
    port1.start();
    worker.postMessage({ type: BUILD_MESSAGE }, [port2]);
  };
}
