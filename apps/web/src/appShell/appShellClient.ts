/**
 * The page's side of the app-shell worker (`sw.ts`): whether this load registers it, and which
 * build the origin serves now, as its newest worker names it.
 *
 * The worker registers in production builds of the hosted app (`isHostedStaticApp`) at `/`,
 * when `navigator.serviceWorker` is available. `zerops.yml` enables it in `prod` and
 * `staging` with `VITE_APP_SHELL_WORKER=app-shell`.
 */

import { BUILD_MESSAGE, KEEP_MESSAGE, outcomeOf } from "./appShell.logic";

type AppShellWorkerMode = "app-shell" | "retire" | "none";

export interface AppShellWorkerSite {
  /** `VITE_APP_SHELL_WORKER` as built. */
  readonly mode: string | undefined;
  readonly production: boolean;
  readonly hosted: boolean;
  /** `appBasePath()`: `""` at an origin root. */
  readonly basePath: string;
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
  if (!site.production || !site.hosted || site.basePath !== "") return "none";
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
  registers = mode === "app-shell";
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
    container.addEventListener("controllerchange", () => {
      container.controller?.postMessage({ type: KEEP_MESSAGE });
      askLiveBuild();
    });
    void outcomeOf(
      register(container).then((registration) => {
        ask = liveBuildQuestion(container, registration);
      }),
    );
  };
  if (document.readyState === "complete") run();
  else window.addEventListener("load", run, { once: true });
}

const register = (container: ServiceWorkerContainer) =>
  container.register("/sw.js", { scope: "/", updateViaCache: "none" });

let registers = false;

/** Whether this page runs with the worker, from its first moment: also while it still installs. */
export const hasAppShellWorker = (): boolean => registers;

/**
 * The registration once its worker runs, which a push subscription needs; `null` when its install
 * fails or takes longer than `withinMs`. Registers it where no load has yet, or the last one failed.
 */
export async function runningAppShellWorker(
  container: ServiceWorkerContainer,
  withinMs: number,
): Promise<ServiceWorkerRegistration | null> {
  const runs = async () => {
    const held = await container.getRegistration("/");
    if (held?.active) return held;
    const registration = await register(container);
    const worker = registration.installing ?? registration.waiting;
    return new Promise<ServiceWorkerRegistration | null>((resolve) => {
      const look = () => {
        if (registration.active !== null) resolve(registration);
        else if (worker === null || worker.state === "redundant") resolve(null);
      };
      worker?.addEventListener("statechange", look);
      look();
    });
  };
  return inTime(runs(), withinMs);
}

/** What the browser answered within `withinMs`; `null` when it failed or did not answer. */
export async function inTime<Value>(work: Promise<Value>, withinMs: number): Promise<Value | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), withinMs);
  });
  try {
    return await Promise.race([work, late]);
  } catch (cause) {
    console.warn("The browser refused a step of its worker.", cause);
    return null;
  } finally {
    clearTimeout(timer);
  }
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
