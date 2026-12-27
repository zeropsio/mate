import { expect, it } from "vite-plus/test";
import {
  failedBuildFiles,
  makeStaleChunkRecovery,
  pageFileOf,
  STALE_CHUNK_RELOAD_GUARD_MS,
  staleFileVerdict,
  type StaleFailure,
} from "./staleChunk.ts";

const deployed = Date.parse("2026-11-20T10:00:00Z");
const going = "web-v41";
const coming = "web-v42";
/** What the page keeps as it reloads: now, then each build that reloaded within the guard. */
const kept = (...builds: ReadonlyArray<string>) => [deployed, ...builds].join(" ");
const chunk = "https://mate.example/assets/Settings-3f2a.js";
const pageFiles = [
  "https://mate.example/assets/index-Bq9v.js",
  "https://mate.example/assets/index-zo4E.css",
];

const cases: ReadonlyArray<
  readonly [string, StaleFailure, string | null, ReturnType<typeof staleFileVerdict>]
> = [
  [
    "Chrome's lazy chunk, no reload before",
    { error: new TypeError(`Failed to fetch dynamically imported module: ${chunk}`) },
    null,
    { kind: "reload", files: [chunk], reloaded: kept(going) },
  ],
  [
    "Firefox's lazy chunk",
    { error: new TypeError(`error loading dynamically imported module: ${chunk}`) },
    null,
    { kind: "reload", files: [chunk], reloaded: kept(going) },
  ],
  [
    "Safari's, which names no file",
    { error: new TypeError("Importing a module script failed.") },
    null,
    { kind: "reload", files: [], reloaded: kept(going) },
  ],
  [
    "Vite's lazy stylesheet",
    { error: new Error("Unable to preload CSS for /assets/Settings-9c1d.css") },
    null,
    { kind: "reload", files: ["/assets/Settings-9c1d.css"], reloaded: kept(going) },
  ],
  [
    "the page's own files, a reload 2 s before",
    { files: pageFiles },
    `${String(deployed - 2_000)} ${going}`,
    { kind: "report", files: pageFiles },
  ],
  [
    "a lazy chunk, a reload 2 s before",
    { error: new TypeError(`Failed to fetch dynamically imported module: ${chunk}`) },
    `${String(deployed - 2_000)} ${going}`,
    { kind: "report", files: [chunk] },
  ],
  [
    "the page's own files, a reload past the guard",
    { files: pageFiles },
    `${String(deployed - STALE_CHUNK_RELOAD_GUARD_MS - 1_000)} ${going}`,
    { kind: "reload", files: pageFiles, reloaded: kept(going) },
  ],
  [
    "an unreadable stamp",
    { files: pageFiles },
    "soon",
    { kind: "reload", files: pageFiles, reloaded: kept(going) },
  ],
  [
    "the time alone, as an older build kept it",
    { files: pageFiles },
    String(deployed - 2_000),
    { kind: "reload", files: pageFiles, reloaded: kept(going) },
  ],
  [
    "another build's reload 2 s before: the deploy is still changing which build answers",
    { files: pageFiles },
    `${String(deployed - 2_000)} ${coming}`,
    { kind: "reload", files: pageFiles, reloaded: kept(coming, going) },
  ],
  [
    "both builds' reloads just before",
    { files: pageFiles },
    `${String(deployed - 2_000)} ${going} ${coming}`,
    { kind: "report", files: pageFiles },
  ],
  [
    "an error of the app's own",
    { error: new TypeError("Cannot read properties of undefined (reading 'id')") },
    null,
    { kind: "not-stale" },
  ],
];

// witness: apps/web/src/lib/staleChunk.ts | now - last < STALE_CHUNK_RELOAD_GUARD_MS → now - last > STALE_CHUNK_RELOAD_GUARD_MS
it("WL5: A file of its build a deploy removed (a lazy panel's chunk, or before the app starts its entry, a module it imports or its stylesheet) reloads the page once, the origin first asked again for the files it names, and is reported instead of reloading again when it still fails right after, unless the reload landed on another build, which has a reload of its own", () => {
  for (const [, failure, reloaded, verdict] of cases)
    expect(staleFileVerdict(failure, reloaded, deployed, going)).toEqual(verdict);
});

// witness: apps/web/src/lib/staleChunk.ts | return url.origin === origin ? url.href : undefined; → return url.origin === origin && url.pathname.startsWith("/assets/") ? url.href : undefined;
it("WL-DEVENTRY: A dev server's page whose module graph fails is the page's own file to reload, another origin's is not", () => {
  const page = "https://webpool-3c5e-5742.prg1.zerops.app/";
  const origin = "https://webpool-3c5e-5742.prg1.zerops.app";
  expect(pageFileOf("/src/main.tsx", page, origin)).toBe(`${origin}/src/main.tsx`);
  expect(pageFileOf("/assets/index-Bq9v.js", page, origin)).toBe(`${origin}/assets/index-Bq9v.js`);
  expect(pageFileOf("https://fonts.example/css2?family=Inter", page, origin)).toBeUndefined();
});

/** A page whose clock moves only as it waits, and whose origin answers each file as told. */
function pageWith(answers: (file: string, now: number) => number | "none", failed: string[] = []) {
  const kept = new Map<string, string>();
  const asked: string[] = [];
  let now = deployed;
  let reloadedAt: number | null = null;
  const reloaded = Promise.withResolvers<void>();
  const recovery = makeStaleChunkRecovery({
    storage: () => ({
      getItem: (key) => kept.get(key) ?? null,
      setItem: (key, value) => void kept.set(key, value),
    }),
    now: () => now,
    build: going,
    failedFiles: () => failed,
    pause: async (ms) => {
      now += ms;
    },
    refresh: async (file) => {
      asked.push(file);
      const answer = answers(file, now - deployed);
      if (answer === "none") throw new TypeError("Failed to fetch");
      return answer;
    },
    reload: () => {
      reloadedAt = now - deployed;
      reloaded.resolve();
    },
  });
  return { recovery, asked, reloaded: reloaded.promise, reloadedAt: () => reloadedAt };
}

const missing = new TypeError(`Failed to fetch dynamically imported module: ${chunk}`);
const imported = "https://mate.example/assets/ComposerPromptEditor-CBze.js";

// witness: apps/web/src/lib/staleChunk.ts | if (answered || host.now() >= until) return; → return;
it("WL-FILEOUTAGE: A page whose file the origin could not give waits until the origin answers for it, 10 s at most, and then reloads; breaks: its one reload meets the same outage a moment later and a person reads Something went wrong.", async () => {
  const cases = [
    ["a proxy's error for 3 s", (_: string, at: number) => (at < 3_000 ? 520 : 200), 3_000],
    ["no answer for 3 s", (_: string, at: number) => (at < 3_000 ? "none" : 200), 3_000],
    ["a file the deploy removed", () => 404, 0],
    ["an outage that lasts", () => 523, 10_000],
  ] as const;
  for (const [name, answers, after] of cases) {
    const page = pageWith(answers);
    expect(page.recovery.recover(missing), name).toBe(true);
    await page.reloaded;
    expect(page.reloadedAt(), name).toBe(after);
  }
});

// witness: apps/web/src/lib/staleChunk.ts | [...new Set([...verdict.files, ...host.failedFiles()])] → verdict.files
it("WL-IMPORTEDFILE: A chunk whose imported file failed asks the origin for that file, which the browser's message never names; breaks: the page reloads while the file that failed is still missing.", async () => {
  const page = pageWith((file, at) => (file === imported && at < 2_000 ? 520 : 200), [imported]);
  page.recovery.recover(missing);
  await page.reloaded;
  expect(new Set(page.asked)).toEqual(new Set([chunk, imported]));
  expect(page.reloadedAt()).toBe(2_000);
});

// witness: apps/web/src/lib/staleChunk.ts | responseStatus >= 400 → responseStatus >= 500
it("WL-FAILEDFILES: The files of the build that failed are those of this origin the browser got an error for; breaks: a picture or another origin's failure holds the page.", () => {
  const origin = "https://mate.example";
  const entries = [
    { name: imported, responseStatus: 520 },
    { name: chunk, responseStatus: 404 },
    { name: `${origin}/assets/index-Bq9v.js`, responseStatus: 200 },
    { name: `${origin}/api/people`, responseStatus: 500 },
    { name: "https://other.example/assets/x.js", responseStatus: 500 },
    { name: `${origin}/assets/unsaid.js` },
  ];
  expect(failedBuildFiles(entries, origin)).toEqual([imported, chunk]);
});
