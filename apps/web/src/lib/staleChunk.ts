import { failureWords } from "@t3tools/shared/failureWords";

/**
 * A deploy can leave a page naming a file of its build the origin no longer holds, or does not hold
 * yet: during a deploy the old and the new build both answer. The host answers a file it lacks with
 * an uncached 404, but a browser may hold the page as that file for a year, from a host that sent its
 * page under the bundle's cache header. Just after a deploy the proxy before the host may also answer a file with its
 * own error for some seconds. One rule recovers
 * every such file, before the app starts (the entry, a module it imports or the stylesheet, which
 * the page's boot entry watches: `watchBootFiles`) and after (a lazy chunk, `recover`): ask the
 * origin again for the files that failed, so the browser no longer keeps the page as them, until it
 * answers for each (`STALE_FILE_REFRESH_MS` at most), then reload once into the current build. A second failure of the same build soon after its reload is a
 * real failure, not a deploy: the app shows its error, and a page whose app never started says it
 * could not open. The reload during a deploy may land on the build that is going, or on the new one
 * from a server that lacks its files yet, so each build has a reload of its own.
 * The hosted client's worker caches the files a kept page needs (`appShell/`).
 */

/** A second stale file of one build within this long of the last reload is a real failure. */
export const STALE_CHUNK_RELOAD_GUARD_MS = 60_000;

/** How long the reload waits for the origin's answer to a file it asks for again. */
const STALE_FILE_REFRESH_MS = 10_000;

/** How long until a file the origin gave no answer for is asked for again. */
const STALE_FILE_ASK_AGAIN_MS = 500;

/** When the page last reloaded for a stale file, then each build that did within the guard. */
const RELOADED_AT_KEY = "mate:stale-chunk-reloaded-at";

/** How each browser (and Vite's preload) says a module or stylesheet of the build is missing. */
const STALE_CHUNK_MESSAGES = [
  /failed to fetch dynamically imported module/i,
  /error loading dynamically imported module/i,
  /importing a module script failed/i,
  /is not a valid javascript mime type/i,
  /expected a javascript(?:-or-wasm)? module script/i,
  /unable to preload css/i,
];

/** A file of the build, where a browser's message names one. */
const BUILD_FILE_IN_MESSAGE = /(?:https?:\/\/[^\s'"/]+)?\/assets\/[^\s'"]+/giu;

/** What failed: an error the app met, or files of the build the page itself names. */
export type StaleFailure = { readonly error: unknown } | { readonly files: readonly string[] };

type StaleFileVerdict =
  | { readonly kind: "not-stale" }
  /** Ask the origin again for `files`, then reload, keeping `reloaded` for the next failure. */
  | { readonly kind: "reload"; readonly files: readonly string[]; readonly reloaded: string }
  /** Say so: this build's own reload has just failed. */
  | { readonly kind: "report"; readonly files: readonly string[] };

/**
 * The one rule: a failure of a file of the build reloads once, after the origin is asked again for
 * the files it names; where the page's `build` did so already and the last such reload
 * (`reloaded`, as stored) is within `STALE_CHUNK_RELOAD_GUARD_MS`, it is reported instead.
 */
export function staleFileVerdict(
  failure: StaleFailure,
  reloaded: string | null,
  now: number,
  build: string,
): StaleFileVerdict {
  let files: readonly string[];
  if ("files" in failure) files = failure.files;
  else {
    const { error } = failure;
    const message = failureWords(error, "");
    if (message === "" || !STALE_CHUNK_MESSAGES.some((pattern) => pattern.test(message)))
      return { kind: "not-stale" };
    files = [...new Set(message.match(BUILD_FILE_IN_MESSAGE) ?? [])];
  }
  const [at, ...before] = (reloaded ?? "").split(" ");
  const last = Number(at);
  const recent = Number.isFinite(last) && last > 0 && now - last < STALE_CHUNK_RELOAD_GUARD_MS;
  const builds = recent ? before : [];
  return builds.includes(build)
    ? { kind: "report", files }
    : { kind: "reload", files, reloaded: [now, ...builds, build].join(" ") };
}

/**
 * The files of the build the browser got an error for. The message of a failed import names the chunk
 * asked for, never the file it imports that did not come.
 */
export function failedBuildFiles(
  entries: ReadonlyArray<{ readonly name: string; readonly responseStatus?: number }>,
  origin: string,
): string[] {
  return entries.flatMap(({ name, responseStatus }) =>
    responseStatus !== undefined && responseStatus >= 400 && name.startsWith(`${origin}/assets/`)
      ? [name]
      : [],
  );
}

interface StaleChunkHost {
  readonly storage: () => Pick<Storage, "getItem" | "setItem">;
  readonly now: () => number;
  /** The build this page runs. */
  readonly build: string;
  readonly reload: () => void;
  /** Asks the origin for `file` again, past the browser's cache, keeps its answer and says its status. */
  readonly refresh: (file: string, withinMs: number) => Promise<number>;
  /** The files of the build that failed in this page (`failedBuildFiles`). */
  readonly failedFiles: () => readonly string[];
  readonly pause: (ms: number) => Promise<unknown>;
}

export function makeStaleChunkRecovery(host: StaleChunkHost) {
  let reloading = false;
  /** Asks again for `files`, then reloads, whatever each answer. */
  const reloadAfresh = (files: readonly string[]) => {
    reloading = true;
    void Promise.allSettled(files.map((file) => host.refresh(file, STALE_FILE_REFRESH_MS))).then(
      () => host.reload(),
    );
  };
  /**
   * Resolves once the origin answered for `file`, also that it has none. A proxy's own error (5xx) or no
   * answer is asked again: a reload meanwhile would meet the same and spend the build's one reload.
   */
  const originAnswers = async (file: string) => {
    const until = host.now() + STALE_FILE_REFRESH_MS;
    for (;;) {
      const answered = await host.refresh(file, until - host.now()).then(
        (status) => status < 500,
        () => false,
      );
      if (answered || host.now() >= until) return;
      await host.pause(STALE_FILE_ASK_AGAIN_MS);
    }
  };
  /** Whether the failure is a stale file the page reloads for (it then shows nothing of it). */
  const settle = (failure: StaleFailure): boolean => {
    const now = host.now();
    let reloaded: string | null = null;
    let remembers = true;
    try {
      reloaded = host.storage().getItem(RELOADED_AT_KEY);
    } catch {
      remembers = false;
    }
    const verdict = staleFileVerdict(failure, reloaded, now, host.build);
    if (verdict.kind === "not-stale") return false;
    if (reloading) return true;
    // A tab that cannot remember the reload could loop: it shows the failure instead.
    if (verdict.kind === "report" || !remembers) return false;
    try {
      host.storage().setItem(RELOADED_AT_KEY, verdict.reloaded);
    } catch {
      return false;
    }
    reloading = true;
    const files = [...new Set([...verdict.files, ...host.failedFiles()])];
    void Promise.all(files.map(originAnswers)).then(() => host.reload());
    return true;
  };
  return {
    /** An error the app met: whether it is a stale file the page now reloads for. */
    recover: (error: unknown) => settle({ error }),
    /** Files of the build the page names, one of which failed: whether the page now reloads. */
    recoverFiles: (files: readonly string[]) => settle({ files }),
    /** A person's reload after a reported failure: the files asked again, then the reload. */
    reloadAfresh,
  };
}

/** The page's own recovery: its session storage, its clock, its reload into the origin's page. */
export const staleChunkRecovery = makeStaleChunkRecovery({
  storage: () => window.sessionStorage,
  now: () => Date.now(),
  build: import.meta.env.APP_BUILD,
  reload: () => window.location.reload(),
  // The whole answer is read, so the browser keeps it before the reload asks for it; one that does
  // not come leaves the file to the reload.
  refresh: (file, withinMs) =>
    fetch(file, {
      cache: "reload",
      credentials: "same-origin",
      signal: AbortSignal.timeout(Math.max(withinMs, 0)),
    }).then((answer) => answer.arrayBuffer().then(() => answer.status)),
  failedFiles: () =>
    failedBuildFiles(
      performance.getEntriesByType("resource") as PerformanceResourceTiming[],
      window.location.origin,
    ),
  pause: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
});

/**
 * A file of the build that a person waits for, loaded by code that handles its own failure. A render
 * or an unhandled rejection needs no wrapper: `browserErrors.ts` recovers both. A file fetched ahead
 * is not wrapped either, because its failure must not reload the page.
 */
export async function neededFile<T>(load: Promise<T>): Promise<T> {
  try {
    return await load;
  } catch (error) {
    staleChunkRecovery.recover(error);
    throw error;
  }
}

/**
 * The page's own files of its build, as its HTML names them (`index.html`, Vite's tags); one asked for ahead
 * (`pageFiles.ts`) is recovered once the app needs it.
 */
const PAGE_BUILD_FILES =
  'script[type="module"][src], link[rel="modulepreload"][href]:not([data-ahead]), link[rel="stylesheet"][href]';

/**
 * A file the page's HTML names that is the page's own: any address of its origin. A built page names
 * `/assets/…`; a dev server's page names its entry (`/src/main.tsx`), whose module graph fails as
 * a whole when one of its thousands of modules does not arrive (a Draft's pool: the balancer ends
 * an HTTP/2 connection after 1000 requests and the browser drops the requests still queued on it).
 * Another origin's file (a font's stylesheet) is not the page's to recover.
 */
export function pageFileOf(address: string, baseURI: string, origin: string): string | undefined {
  const url = new URL(address, baseURI);
  return url.origin === origin ? url.href : undefined;
}

function buildFileOf(element: Element): string | undefined {
  if (!element.matches(PAGE_BUILD_FILES)) return undefined;
  const address = element.getAttribute("src") ?? element.getAttribute("href") ?? "";
  return pageFileOf(address, document.baseURI, window.location.origin);
}

/**
 * Before the app's bundle runs nothing of it can listen: the page's boot entry (`boot.ts`) watches
 * the files the page's HTML names, for as long as the page lives. One that fails reloads the page
 * by the rule above; a second failure right after puts its line and a Reload press into the boot
 * frame (`#boot-shell-page`, styled by `index.html`). Files the app adds later (a lazy stylesheet
 * Vite links) are the app's own recovery's (`recover`).
 */
export function watchBootFiles(): void {
  // The elements the HTML holds once it is parsed; before that, every one of them is its.
  let own: ReadonlySet<Element> | null = null;
  document.addEventListener("readystatechange", () => {
    own ??= new Set(document.querySelectorAll(PAGE_BUILD_FILES));
  });
  window.addEventListener(
    "error",
    (event) => {
      const { target } = event;
      if (!(target instanceof Element) || buildFileOf(target) === undefined) return;
      if (own !== null && !own.has(target)) return;
      const files = [...(own ?? document.querySelectorAll(PAGE_BUILD_FILES))].flatMap(
        (element) => buildFileOf(element) ?? [],
      );
      if (!staleChunkRecovery.recoverFiles(files)) sayBootFailed(files);
    },
    true,
  );
}

/** The line and the Reload press of a page that could not open, in its boot frame. */
export function sayBootFailed(files: readonly string[]): void {
  const slot = document.getElementById("boot-shell-page");
  if (slot === null || document.documentElement.dataset.bootFailed !== undefined) return;
  const line = document.createElement("p");
  line.textContent = "Mate couldn't open.";
  const reload = document.createElement("button");
  reload.type = "button";
  reload.textContent = "Reload";
  reload.addEventListener("click", () => staleChunkRecovery.reloadAfresh(files), { once: true });
  slot.replaceChildren(line, reload);
  document.documentElement.dataset.bootFailed = "";
}
