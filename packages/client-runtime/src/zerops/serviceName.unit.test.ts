import { HqRun } from "@t3tools/shared/hqChanges";
import { Schema } from "effect";
import { expect, it } from "vite-plus/test";

import { serviceName } from "./serviceName.ts";

const decodeRun = Schema.decodeUnknownSync(HqRun);
/** A run of the app repository's web part, called `name` by its file of pages where one is given. */
const web = (slot: HqRun["slot"], host: string, name?: string, change?: number): HqRun =>
  decodeRun({
    slot,
    repo: "app",
    part: "webstage",
    host,
    commit: null,
    state: "running",
    ...(change === undefined ? {} : { change }),
    ...(name === undefined
      ? {}
      : {
          pages: { state: "described", name, pages: [{ key: "home", purpose: "app", path: "/" }] },
          pagesAt: { commit: "a".repeat(40) },
        }),
  });

// witness: packages/client-runtime/src/zerops/serviceName.ts | { main: 0, dev: 1, preview: 2 } → { main: 1, dev: 0, preview: 2 }
it("ZV-APPNAME: An app is called by the name its own run reports, else by the name another run of its service (repository and part) reports, main's before a Draft's copy's whatever order the report lists them in, and on a change's card its own Draft's copy's before main's, never another Draft's; else by its part's name; breaks: a Stage's app reads a Draft's working name while main names it, or a change's card takes another Draft's name", () => {
  const preview = web("preview", "webc15", undefined, 15);
  const main = web("main", "webstage", "Store");
  const otherDraft = web("dev", "webpool-4", "Storefront", 16);
  const working = web("dev", "webpool-5", "Working name");
  const ownDraft = web("dev", "webpool-3", "Shop", 15);
  const api = decodeRun({
    slot: "main",
    repo: "app",
    part: "apistage",
    host: "apistage",
    commit: null,
    state: "running",
  });
  expect([
    serviceName(web("preview", "webc15", "Web shop", 15), [ownDraft, main]),
    serviceName(preview, [working, main]),
    serviceName(preview, [main, working]),
    serviceName(web("main", "webstage"), [working]),
    serviceName(preview, [otherDraft, main, ownDraft], 15),
    serviceName(preview, [otherDraft, main], 15),
    serviceName(preview, [otherDraft], 15),
    serviceName(api, [main, ownDraft]),
  ]).toEqual(["Web shop", "Store", "Store", "Working name", "Shop", "Store", "web", "api"]);
});
