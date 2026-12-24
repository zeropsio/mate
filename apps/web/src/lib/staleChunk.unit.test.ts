import { expect, it } from "vite-plus/test";
import {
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
