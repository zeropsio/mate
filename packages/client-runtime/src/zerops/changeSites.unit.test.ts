import { HqRun, type HqChange } from "@t3tools/shared/hqChanges";
import { Schema } from "effect";
import { expect, it } from "vite-plus/test";

import type { RunningLine } from "./activity/runningNow.ts";
import {
  calledParts,
  cardLinksLead,
  cardPreview,
  changeCardLinks,
  openCopyAt,
  mainPreviewBuilds,
  mainPreviewRuns,
  mateMainSites,
  partBuilds,
  placeSites,
  releaseEffectParts,
  turnParts,
  withBuilds,
  withEffectParts,
  type ChangePart,
} from "./changeSites.ts";
import { acceptingPreviewBuild } from "./__fixtures__/acceptingPreviewBuild.ts";
import status from "./fixtures/zcp/status.runs.json" with { type: "json" };

const recorded = Schema.decodeUnknownSync(Schema.Array(HqRun))(status.runs);
/** A person's Mate value names the open change a dev copy holds (HQ's protocol, Runs). */
const devCopy = Schema.decodeUnknownSync(HqRun)({
  slot: "dev",
  repo: "app",
  part: "webstage",
  host: "webpool-3",
  change: 15,
  commit: null,
  address: "https://webpool-a001-4003.prg1.zerops.app",
  state: "asleep",
});
/** A Mate's project with no public address on its way for any part. */
const NO_ADDRESS_COMING = () => false;
const runs = [...recorded, devCopy];
const change = { appId: "shop", mateProjectId: "mate", number: 15, acceptedVersion: { number: 1 } };
/** HQ's `open` of a copy of the change, naming each of these runs in the report's order. */
const openOf = (slot: "dev" | "preview", of: ReadonlyArray<HqRun>) => {
  const named = of.filter((run) => run.slot === slot);
  return {
    slot,
    address: named.find(({ address }) => address !== undefined)?.address ?? "",
    state: named[0]?.state ?? ("running" as const),
    runs: named.map(({ repo, part, host, branch, change: number, role }) => ({
      repo,
      part,
      host,
      ...(branch === undefined ? {} : { branch }),
      ...(number === undefined ? {} : { change: number }),
      ...(role === undefined ? {} : { role }),
    })),
  };
};
/** HQ's `open` while none of the copy's runs has an address: its runs, no slot, address or state. */
const quietOpen = (slot: "dev" | "preview", of: ReadonlyArray<HqRun>) => ({
  ...openOf(slot, of),
  slot: null,
  address: null,
  state: null,
});
const offering = (open: "dev" | "preview" | null) =>
  open === null
    ? null
    : openOf(
        open,
        runs.filter((run) => run.change === change.number),
      );
/** The parts a change's card draws over these runs, HQ's open naming them all. */
const cardParts = (
  of: ReadonlyArray<HqRun>,
  awaitsAddress: (host: string) => boolean = NO_ADDRESS_COMING,
) => {
  const links = changeCardLinks(
    { ...change, state: "open", open: openOf("preview", of) },
    of,
    awaitsAddress,
  );
  return links.kind === "none" ? [] : links.parts;
};

/** A change's card links as the card draws them: each tile's part, whether it changed, its mark and host. */
const cardLinks = (
  record: Pick<HqChange, "state" | "open" | "previewBuild">,
  of: ReadonlyArray<HqRun> = runs,
) => {
  const links = changeCardLinks({ ...change, ...record }, of, NO_ADDRESS_COMING);
  return links.kind === "none"
    ? "none"
    : [
        links.kind,
        links.place,
        links.parts.map((part) => [part.name, part.changed, part.mark, part.address?.host]),
      ];
};
/** A run as zcp reports it with no address. */
const withoutAddress = ({ address: _address, ...run }: HqRun): HqRun => run;
/** Change 15's preview with its caller's public address gone: api serves it, web serves none. */
const webUnaddressed = runs.map((run) =>
  run.slot === "preview" && run.part === "webstage" ? withoutAddress(run) : run,
);

// witness: packages/client-runtime/src/zerops/changeSites.ts |       parts: offers.flatMap((offer) => { →       parts: offers.slice(0, 1).flatMap((offer) => {
it("ZV-CARDLINKS: A change's card offers every service a person opens of its open copy, those the change changed first, each marked changed or not, a Draft's beside the main's previews of the parts it did not change; a part with no address keeps its tile in its state; while its preview builds, each part keeps its seat, building, with each part its build names; after a failed build each part of the build, the one that did not build saying so; none once merged; breaks: the card shows one link of several, a caller reads as changed, a Draft hides the main's services it runs with, or the tiles jump to one as the build starts", () => {
  const open = "open" as const;
  expect(cardLinks({ state: open, open: offering("preview") })).toEqual([
    "copy",
    "preview",
    [
      ["api", true, "running", "apic15-a001-3000.prg1.zerops.app"],
      ["web", false, "running", "webc15-a001.prg1.zerops.app"],
    ],
  ]);
  expect(cardLinks({ state: open, open: offering("dev") })).toEqual([
    "copy",
    "draft",
    [
      ["web", true, "asleep", "webpool-a001-4003.prg1.zerops.app"],
      ["api", false, "running", "apistage-a001-3000.prg1.zerops.app"],
    ],
  ]);
  expect(
    cardLinks(
      {
        state: open,
        open: openOf(
          "preview",
          webUnaddressed.filter((run) => run.change === change.number),
        ),
      },
      webUnaddressed,
    ),
  ).toEqual([
    "copy",
    "preview",
    [
      ["api", true, "running", "apic15-a001-3000.prg1.zerops.app"],
      ["web", false, "running", undefined],
    ],
  ]);
  const unaddressed = runs.map(withoutAddress);
  const ofChange = (of: ReadonlyArray<HqRun>) => of.filter((run) => run.change === change.number);
  expect(
    cardLinks({ state: open, open: quietOpen("preview", ofChange(unaddressed)) }, unaddressed),
  ).toEqual([
    "copy",
    "preview",
    [
      ["api", true, "running", undefined],
      ["web", false, "running", undefined],
    ],
  ]);
  const quiet = quietOpen("preview", ofChange(runs));
  expect(cardLinks({ state: open, open: quiet, previewBuild: acceptingPreviewBuild })).toEqual([
    "building",
    "preview",
    [
      ["api", true, "busy", undefined],
      ["web", false, "busy", undefined],
      ["app", true, "busy", undefined],
    ],
  ]);
  expect(
    cardLinks({
      state: open,
      open: quiet,
      previewBuild: {
        ...acceptingPreviewBuild,
        state: "failed",
        steps: [{ part: "apistage", phase: "build", state: "failed" }],
      },
    }),
  ).toEqual(["failed", "preview", [["api", true, "failed", undefined]]]);
  expect(cardLinks({ state: "merged", open: null })).toBe("none");
});

// witness: packages/client-runtime/src/zerops/changeSites.ts |     : `${PLACE_WORDS.preview} · version ${String(links.version)}`; →     : PLACE_WORDS.preview;
it("ZV-CARDLEAD: A card's tiles are led by the copy they open: a Preview by the version it runs or builds, a Draft's dev copy by its Mate's work and, after an accepted version, the version it makes; breaks: a reader cannot tell which version a Preview link opens, or a Draft reads as the version already accepted", () => {
  const lead = (record: Pick<HqChange, "state" | "open" | "previewBuild">, accepted?: number) => {
    const links = changeCardLinks(
      {
        ...change,
        acceptedVersion: accepted === undefined ? undefined : { number: accepted },
        ...record,
      },
      runs,
      NO_ADDRESS_COMING,
    );
    return links.kind === "none" ? undefined : cardLinksLead(links, "Lark");
  };
  const open = "open" as const;
  expect([
    lead({ state: open, open: offering("preview") }, 1),
    lead({ state: open, open: offering("preview"), previewBuild: acceptingPreviewBuild }, 1),
    lead({ state: open, open: offering("dev") }, 1),
    lead({ state: open, open: offering("dev") }),
  ]).toEqual([
    "Preview · version 1",
    "Preview · version 2",
    "Draft · Lark’s work · version 2",
    "Draft · Lark’s work",
  ]);
});

/** A first Accept whose build failed at api, as HQ records its parts: web, its caller, built. */
const failedFirstAccept = {
  ...acceptingPreviewBuild,
  state: "failed",
  steps: [],
  parts: [
    { repo: "app", part: "webstage", setup: "web", role: "caller", outcome: "ok" },
    { repo: "app", part: "apistage", setup: "api", role: "changed", outcome: "failed" },
  ],
} as const satisfies NonNullable<HqChange["previewBuild"]>;

// witness: packages/client-runtime/src/zerops/work/workStep.ts | && (draft === null || draft?.kind === "failed"); → && draft?.kind !== "ready";
it("ZV-KEPTFAIL: While HQ keeps a failed first Accept (its Draft failed), the card stands at the build that failed, Preview · version 1, its parts the build's, the one that did not build saying so and the rest off, even beside the Mate's dev copy with an address; once the author sends it back (Ask) or HQ hands it back, the same failed build still named, the card opens that copy; breaks: the Mate's dev copy hides the failed build, the card offers parts the build never ran, or a Draft sent back to its Mate shows the failed Preview while the Mate works on it", () => {
  // HQ's shape: its previews stopped, `open` names the Mate's repair dev copy, which has an address.
  const repairing = [
    ...recorded.filter((run) => !(run.slot === "preview" && run.change === change.number)),
    { ...devCopy, state: "running" as const },
  ];
  const links = (draft: HqChange["standing"]) =>
    changeCardLinks(
      {
        ...change,
        acceptedVersion: undefined,
        state: "open",
        open: openOf("dev", repairing),
        previewBuild: failedFirstAccept,
        standing: draft,
      },
      repairing,
      NO_ADDRESS_COMING,
    );
  const kept = links({ draft: { kind: "failed" }, change: null });
  if (kept.kind === "none") throw new Error("the card shows nothing");
  expect([kept.kind, cardLinksLead(kept, "Lark")]).toEqual(["failed", "Preview · version 1"]);
  expect(kept.parts.map((part) => [part.name, part.changed, part.mark, part.words])).toEqual([
    ["web", false, "unknown", undefined],
    ["api", true, "failed", "Didn't build"],
  ]);
  // Asked to change it: the same head stands working, HQ still naming the failed build.
  for (const draft of [{ kind: "working" }, { kind: "ready", note: "after failure" }] as const)
    expect(links({ draft, change: null })).toMatchObject({ kind: "copy", place: "draft" });
});

// witness: packages/client-runtime/src/zerops/changeSites.ts |   for (const said of callersFirst(parts, called, ({ part }) => part)) →   for (const said of parts)
it("ZV-FAILENTRY: A failed build's tiles keep the entry part first, a part another part calls after its caller, whatever order HQ recorded the results in; breaks: on a failed build the API's tile jumps ahead of the landing page's", () => {
  const links = changeCardLinks(
    {
      ...change,
      state: "open",
      open: null,
      previewBuild: {
        ...failedFirstAccept,
        parts: [
          { repo: "app", part: "apistage", setup: "api", role: "changed", outcome: "failed" },
          {
            repo: "app",
            part: "webstage",
            setup: "web",
            role: "caller",
            calls: ["apistage"],
            outcome: "ok",
          },
        ],
      },
      standing: { draft: { kind: "failed" }, change: null },
    },
    recorded,
    NO_ADDRESS_COMING,
  );
  if (links.kind === "none") throw new Error("the card shows nothing");
  expect(links.parts.map((part) => part.name)).toEqual(["web", "api"]);
});

// witness: packages/client-runtime/src/zerops/changeSites.ts |   const ordered = callersFirst(doors, called, ({ service }) => service); →   const ordered = doors;
it("ZV-PLACEENTRY: A Stage's and a Production's doors stand with the entry part before the parts it calls, as the application's Preview builds say, whatever order their names sort in; breaks: the release sheet lists the API before the landing page people open", () => {
  const called = calledParts([
    {
      parts: [
        { repo: "app", part: "apistage", setup: "api", role: "changed", outcome: "ok" },
        {
          repo: "app",
          part: "webstage",
          setup: "web",
          role: "caller",
          calls: ["apistage"],
          outcome: "ok",
        },
      ],
    },
  ]);
  const door = (service: string) => ({
    serviceId: service,
    service,
    url: `https://${service}.example.com`,
    host: `${service}.example.com`,
    answers: "serves" as const,
  });
  const names = (place: "stage" | "production", services: ReadonlyArray<string>) =>
    placeSites(place, services.map(door), { groupId: "shop" }, called)?.changed.map(
      ({ name }) => name,
    );
  expect([names("production", ["api", "web"]), names("stage", ["apistage", "webstage"])]).toEqual([
    ["web", "api"],
    ["webstage", "apistage"],
  ]);
});

/** A dev copy reset to main: it runs for no change, and has since gone to sleep. */
const resetCopy = Schema.decodeUnknownSync(HqRun)({
  slot: "dev",
  repo: "app",
  part: "webstage",
  host: "webpool-4",
  commit: null,
  address: "https://webpool-a001-4004.prg1.zerops.app",
  state: "asleep",
});

// witness: packages/client-runtime/src/zerops/changeSites.ts | run?.change !== undefined → false
it("ZV-TURNPARTS: A turn's report draws the services it left running as parts, each in its run's state where the Mate's runs report names one and as the turn saw it where none does, and leaves out a part a change runs on; breaks: a Draft's dev copy shows twice, on its card and in the report, or a dev server since asleep reads as running", () => {
  const seen = (hostname: string, url: string | null, words: string) => ({
    hostname,
    url,
    words,
    busy: false,
    asleep: false,
  });
  const parts = turnParts(
    [
      seen("apic15", "https://apic15-a001-3000.prg1.zerops.app", "Deployed · 227b804"),
      seen("webpool-3", "https://webpool-a001-4003.prg1.zerops.app", "Dev server running"),
      seen("webpool-4", "https://webpool-a001-4004.prg1.zerops.app", "Dev server running"),
      seen("appdev", null, "Deployed · 4b7e21a"),
    ],
    [...recorded, resetCopy],
    { groupId: "shop", mateProjectId: "mate" },
    new Set(),
  );
  expect(parts.map((part) => [part.name, part.mark, part.words, part.address?.host])).toEqual([
    ["web", "running", "Dev server running", "webpool-a001-4003.prg1.zerops.app"],
    ["web", "asleep", "Asleep", "webpool-a001-4004.prg1.zerops.app"],
    ["appdev", "running", "Deployed · 4b7e21a", undefined],
  ]);
});

const decodeRun = Schema.decodeUnknownSync(HqRun);
const mainRun = (commit: string | null, state: HqRun["state"]) =>
  decodeRun({
    slot: "main",
    repo: "app",
    part: "appstage",
    host: "appstage",
    commit,
    address: "https://appstage-a001-3000.prg1.zerops.app",
    state,
  });
const landing = "d".repeat(40);
const later = "e".repeat(40);
const older = "f".repeat(40);

// witness: packages/client-runtime/src/zerops/changeSites.ts |         ...(now.mark === "unknown" → ...(now.mark === "failed"
it("ZV-TURNQUIET: A turn's part whose run zcp cannot tell of stands quiet, with no words, as a change's part does; breaks: after zcp loses its read a dev server's tile still says it runs beside a mark that says nothing is known", () => {
  const parts = turnParts(
    [{ hostname: "appdev", url: null, words: "Dev server running", busy: false, asleep: false }],
    [
      decodeRun({
        slot: "dev",
        repo: "app",
        part: "appstage",
        host: "appdev",
        commit: null,
        state: "unknown",
      }),
    ],
    { groupId: "shop", mateProjectId: "mate" },
    new Set(),
  );
  expect(parts.map((part) => [part.key, part.mark, part.words])).toEqual([
    ["appdev", "unknown", undefined],
  ]);
});

// witness: packages/client-runtime/src/zerops/changeSites.ts |     if (drawn.has(service.hostname)) return []; →     if (drawn.size < 0) return [];
it("ZV-TURNCARDS: A turn's report leaves out every part a change's card in the conversation draws, a Draft's dev copy whose run names its branch and no change among them, and keeps the services no card draws; breaks: the reply's tiles and the card under it draw the same parts twice, once without the card's build", () => {
  const seen = (hostname: string) => ({
    hostname,
    url: null,
    words: "Deployed",
    busy: true,
    asleep: false,
  });
  const copy = (name: string) =>
    decodeRun({
      slot: "dev",
      repo: "shop",
      part: `${name}stage`,
      host: `${name}pool-2`,
      branch: "mate/p/15",
      commit: null,
      state: "building",
    });
  const parts = turnParts(
    [seen("apipool-2"), seen("workerpool-2"), seen("appdev")],
    [copy("api"), copy("worker")],
    { groupId: "shop", mateProjectId: "mate" },
    new Set(["apipool-2", "workerpool-2"]),
  );
  expect(parts.map((part) => [part.key, part.mark])).toEqual([["appdev", "busy"]]);
});

// witness: packages/client-runtime/src/zerops/changeSites.ts | host === undefined && mark === "running" && awaitsAddress(run.host) → host === undefined && mark === "running"
it("ZV-NOADDRESS: A change's preview part whose build finished with no address keeps its tile and opens nothing, saying it has no public address yet only while its public address is on its way, and that it runs where it serves none by design; breaks: a worker or an internal API reads as a part whose public address went missing", () => {
  const part = (name: string, state: HqRun["state"]) =>
    decodeRun({
      slot: "preview",
      repo: "app",
      part: name,
      host: `${name}c15`,
      change: 15,
      role: "changed",
      commit: landing,
      state,
    });
  const drawn = (state: HqRun["state"]) => {
    const parts = ["app", "worker", "api"].map((name) => part(name, state));
    return cardParts(parts, (host) => host === "appc15").map((tile) => [
      tile.name,
      tile.mark,
      tile.words,
      tile.address === undefined,
    ]);
  };
  expect([drawn("building"), drawn("running")]).toEqual([
    [
      ["app", "busy", "Building", true],
      ["worker", "busy", "Building", true],
      ["api", "busy", "Building", true],
    ],
    [
      ["app", "running", "No public address yet", true],
      ["worker", "running", "Running", true],
      ["api", "running", "Running", true],
    ],
  ]);
});

// witness: packages/client-runtime/src/zerops/changeSites.ts | ...(run.address === undefined || host === undefined || !serves → ...(run.address === undefined || host === undefined
it("ZV-OPENSNOW: A change's part opens only where it runs the change's code now: a preview that builds or did not build offers nothing to open; breaks: the card links to a copy not built yet", () => {
  const preview = (state: HqRun["state"]) =>
    decodeRun({
      slot: "preview",
      repo: "app",
      part: "appstage",
      host: "appc22",
      change: 15,
      role: "changed",
      commit: landing,
      address: "https://appc22-a001-3000.prg1.zerops.app",
      state,
    });
  expect(
    (["building", "failed", "running", "asleep"] as const).map((state) => {
      return cardParts([preview(state)])[0]?.address !== undefined;
    }),
  ).toEqual([false, false, true, true]);
});

const mate = { groupId: "shop", mateProjectId: "mate" };
const NONE_CALLED: ReadonlySet<string> = new Set();

// witness: packages/client-runtime/src/zerops/changeSites.ts | if (run.slot !== "main") continue; → if (run.slot === "preview") continue;
it("ZV-MATEMAIN: A Mate's own sites are its main's previews, one per part, never its Drafts' dev copies or its changes' previews, which are each its change's card's to open; breaks: a Mate's stable links offer work in progress", () => {
  const sites = mateMainSites(runs, new Map(), mate, NONE_CALLED);
  expect([
    sites?.place,
    sites?.changed.map((part) => [part.name, part.mark, part.address?.host]),
  ]).toEqual([
    "main",
    [
      ["api", "running", "apistage-a001-3000.prg1.zerops.app"],
      ["web", "unknown", undefined],
    ],
  ]);
  expect(
    mateMainSites(
      runs.filter(({ slot }) => slot !== "main"),
      new Map(),
      mate,
      NONE_CALLED,
    ),
  ).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/changeSites.ts |   return { place: "main", changed: callersFirst(parts, called, ({ name }) => name), unchanged: [] }; →   return { place: "main", changed: parts, unchanged: [] };
it("ZV-MAINENTRY: A Mate's main's previews stand with the entry part before the parts it calls, as a place's doors do; breaks: the next release's row lists the API before the page people open", () => {
  const names = (called: ReadonlySet<string>) =>
    mateMainSites(runs, new Map(), mate, called)?.changed.map(({ name }) => name);
  expect([names(NONE_CALLED), names(new Set(["api"]))]).toEqual([
    ["api", "web"],
    ["web", "api"],
  ]);
});

// witness: packages/client-runtime/src/zerops/changeSites.ts | return runStanding(run, runsMainSince(run, [mainHeads.get(run.repo)]) === false); → return runStanding(run, false);
it("ZV-MATEMAINHEAD: A Mate's main's preview opens only while it runs main's head: one still on an older main is building, one whose build failed offers nothing to open; breaks: a Mate's stable link opens an older main's build while the new one builds", () => {
  const tile = (commit: string | null, state: HqRun["state"] = "running") => {
    const part = mateMainSites(
      [mainRun(commit, state)],
      new Map([["app", later]]),
      mate,
      NONE_CALLED,
    )?.changed[0];
    return [part?.mark, part?.address !== undefined];
  };
  expect([tile(older), tile(later), tile(null), tile(later, "failed")]).toEqual([
    ["busy", false],
    ["running", true],
    ["running", true],
    ["failed", false],
  ]);
});

// witness: packages/client-runtime/src/zerops/changeSites.ts | if (stage === undefined || stage.follows) return mainHeads; → return mainHeads;
it("ZV-STAGEHELD: A Mate's held main's preview is judged against the commit HQ names for it, so one held on an older main opens and says Behind main, never building, and one held with no Update stays on what it runs; breaks: a held stage reads as building a merge it will never run, and its link closes", () => {
  const heads = new Map([["app", later]]);
  const held = (target: string | null, behind: boolean) => ({
    follows: false,
    repos: [{ repo: "app", target, behind }],
  });
  const tile = (stage: Parameters<typeof mateMainSites>[4]) => {
    const part = mateMainSites([mainRun(older, "running")], heads, mate, NONE_CALLED, stage)
      ?.changed[0];
    return [part?.mark, part?.words, part?.address !== undefined];
  };
  expect([tile(undefined), tile(held(older, true)), tile(held(null, true))]).toEqual([
    ["busy", "Building", false],
    ["running", "Behind main", true],
    ["running", "Behind main", true],
  ]);
  expect(
    [undefined, held(older, true)].map((stage) =>
      mainPreviewBuilds([mainRun(older, "running")], heads, stage),
    ),
  ).toEqual([true, false]);
});

// witness: packages/client-runtime/src/zerops/changeSites.ts |     builds: behind || run.state === "building", →     builds: run.state === "building",
it("ZV-MAINBUILDS: A Mate's main's previews build main while one builds or still runs an older main than main's head, as its tile's building mark says, and not while each runs main's head, failed, or only another slot builds; breaks: a Draft's queued check says it waits for its turn while main's preview is about to build the merge", () => {
  const heads = new Map([["app", later]]);
  const asDev = { ...mainRun(later, "building"), slot: "dev" as const };
  expect(
    [
      [mainRun(later, "building")],
      [mainRun(older, "running")],
      [mainRun(older, "asleep")],
      [mainRun(later, "running")],
      [mainRun(older, "failed")],
      [asDev],
    ].map((one) => mainPreviewBuilds(one, heads)),
  ).toEqual([true, true, true, false, false, false]);
});

// witness: packages/client-runtime/src/zerops/changeSites.ts | (run) => run.slot === "main" && (declared === undefined || declared.has(run.host)), → (run) => run.slot === "main",
it("ZV-MAINDECLARED: A Mate's main's previews are the stages the Mate tier on main declares, so a stage service of a part a merged change took out, still on the older main and waiting to be deleted, is no tile of its next release and never builds main, while every main run stands as long as that tier is unread; breaks: the next release row says a removed part is Building while no build of it runs", () => {
  const heads = new Map([["app", later]]);
  const leftover = { ...mainRun(older, "running"), part: "workerstage", host: "workerstage" };
  const runs = [mainRun(later, "running"), leftover];
  const seen = (declared: ReadonlySet<string> | undefined) => {
    const main = mainPreviewRuns(runs, declared);
    return [
      mateMainSites(main, heads, mate, NONE_CALLED)?.changed.map(({ name, words }) => [
        name,
        words,
      ]),
      mainPreviewBuilds(main, heads),
    ];
  };
  expect([seen(new Set(["appdev", "appstage", "apppool"])), seen(undefined)]).toEqual([
    [[["app", "Running"]], false],
    [
      [
        ["app", "Running"],
        ["worker", "Building"],
      ],
      true,
    ],
  ]);
});

// witness: packages/client-runtime/src/zerops/changeSites.ts | const at = copyPlace(matched); → const at = copyPlace(matched.filter(({ run }) => run.state !== "unknown"));
it("ZV-REPORTGAP: A change keeps a tile for each of its parts while zcp's runs report cannot tell how they stand, each quiet and with nothing to open, so its row never empties; breaks: every tile vanishes and comes back as a report lapses, and the card's height jumps with it", () => {
  const part = (name: string, gap: boolean) =>
    decodeRun({
      slot: "preview",
      repo: "app",
      part: `${name}stage`,
      host: `${name}c15`,
      change: 15,
      role: "changed",
      commit: gap ? null : landing,
      ...(gap ? {} : { address: `https://${name}c15-a001-3000.prg1.zerops.app` }),
      state: gap ? "unknown" : "running",
    });
  const named = ["app", "api", "web"].map((name) => part(name, false));
  const drawn = (gap: boolean) => {
    const links = changeCardLinks(
      { ...change, state: "open", open: openOf("preview", named) },
      ["app", "api", "web"].map((name) => part(name, gap)),
      NO_ADDRESS_COMING,
    );
    return (links.kind === "none" ? [] : links.parts).map((tile) => [
      tile.key,
      tile.mark,
      tile.address === undefined,
    ]);
  };
  expect(drawn(false)).toEqual([
    ["appc15", "running", false],
    ["apic15", "running", false],
    ["webc15", "running", false],
  ]);
  expect(drawn(true)).toEqual([
    ["appc15", "unknown", true],
    ["apic15", "unknown", true],
    ["webc15", "unknown", true],
  ]);
});

const line = (service: string, trail: RunningLine["trail"], waiting = false): RunningLine => ({
  id: `${service}-build`,
  service,
  words: "Building v0.1.60",
  doing: "is building v0.1.60",
  trail,
  waiting,
  behind: undefined,
  since: "2026-12-12T18:31:00Z",
  version: "v0.1.60",
  kind: "build",
  versionId: undefined,
  rank: 0,
});

// witness: packages/client-runtime/src/zerops/changeSites.ts | const build = part.mark === "busy" && part.address === undefined && builds.get(part.key); → const build = part.mark === "busy" && builds.get(part.key);
it("ZV-PARTBUILD: A part on its way carries the build the platform runs on its own service, at the step that build is on; a build that only waits, or a part that already opens, carries none; breaks: a tile's progress is another service's build, a queued build reads as begun, or an open tile fills as if it were building", () => {
  const builds = partBuilds(
    [
      line("apistage", [
        { label: "Build container", state: "done" },
        { label: "Build", state: "busy" },
        { label: "Deploy", state: "waiting" },
      ]),
      line("webstage", [{ label: "Build container", state: "waiting" }], true),
      line("appstage", [
        { label: "Build container", state: "done" },
        { label: "Build", state: "done" },
        { label: "Deploy", state: "busy" },
      ]),
    ],
    (service) => (service === "apistage" ? 120_000 : undefined),
  );
  const tile = (key: string, address?: string): ChangePart => ({
    key,
    name: key.replace("stage", ""),
    mark: "busy",
    words: "Building",
    ...(address === undefined
      ? {}
      : { address: { url: `https://${address}`, host: address, groupId: "shop" } }),
  });
  const sites = withBuilds(
    {
      place: "main",
      changed: [
        tile("apistage"),
        tile("webstage"),
        tile("appstage", "appstage-a001.prg1.zerops.app"),
      ],
      unchanged: [],
    },
    builds,
  );
  expect(sites?.changed.map((part) => part.build)).toEqual([
    { since: "2026-12-12T18:31:00Z", at: 1, steps: 3, usualMs: 120_000 },
    undefined,
    undefined,
  ]);
});

// witness: packages/client-runtime/src/zerops/changeSites.ts | ? { mark: "busy", words: CHANGE_SITES_WORDS.creating } → ? platform(service)
it("ZV-EFFECTPARTS: A release's parts besides its deploys are each service it creates, then each whose settings it changes, once, in its effects' order, a creation Creating while HQ says it is pending, Not created once it failed, and a created one HQ says is done or does not say, or a changed one, running where the platform runs it and quiet where it does not or is unread, none opening anything; breaks: the cache a release creates reads Running before it exists, a failed creation reads Running, or a service stands twice", () => {
  const parts = releaseEffectParts({
    effects: [
      { kind: "create", service: "cache", state: "done" },
      { kind: "create", service: "db", state: "pending" },
      { kind: "create", service: "queue", state: "failed" },
      { kind: "create", service: "mail" },
      { kind: "settings", service: "search", state: "done" },
      { kind: "settings", service: "api", state: "failed" },
      { kind: "settings", service: "search", state: "done" },
      { kind: "storage-move", service: "files", state: "done" },
    ],
    active: new Map([
      ["cache", true],
      ["db", true],
      ["search", false],
      ["api", true],
    ]),
  });
  const rows = (each: ReadonlyArray<ChangePart>) =>
    each.map(({ name, mark, words, address }) => [name, mark, words, address]);
  expect({ created: rows(parts.created), changed: rows(parts.changed) }).toEqual({
    created: [
      ["cache", "running", "Running", undefined],
      ["db", "busy", "Creating", undefined],
      ["queue", "failed", "Not created", undefined],
      ["mail", "unknown", undefined, undefined],
    ],
    changed: [
      ["search", "unknown", undefined, undefined],
      ["api", "running", "Running", undefined],
    ],
  });
});

// witness: packages/client-runtime/src/zerops/changeSites.ts |   const added = parts.filter(({ name }) => !shown.has(name)); →   const added = parts;
it("ZV-WITHEFFECTS: Production's tiles are its doors, then each part a release touches besides them that no door shows, and those parts alone as Production where it has no doors; breaks: the cache a release created appears nowhere because the app runs no door for it, or a service a door shows stands twice", () => {
  const doors = {
    place: "production" as const,
    changed: [{ key: "s-app", name: "app", mark: "running" as const }],
    unchanged: [],
  };
  const cache = { key: "effect:cache", name: "cache", mark: "busy" as const, words: "Creating" };
  const app = { key: "effect:app", name: "app", mark: "running" as const };
  expect([
    withEffectParts(doors, [app, cache]),
    withEffectParts(undefined, [cache]),
    withEffectParts(doors, []),
    withEffectParts(undefined, []),
  ]).toEqual([
    { place: "production", changed: [doors.changed[0], cache], unchanged: [] },
    { place: "production", changed: [cache], unchanged: [] },
    doors,
    undefined,
  ]);
});

// witness: packages/client-runtime/src/zerops/changeSites.ts |     if (part.address !== undefined || part.mark !== "running" || held) parts.push(part); →     if (part.address !== undefined || part.mark !== "running") parts.push(part);
it("ZV-STAGEHELDTILE: A Mate's main's preview held behind main keeps its next release tile saying Behind main where its part has no public address, while one running main's head with none still opens nothing; breaks: a held stage without an address leaves its Mate's next release row empty", () => {
  const { address: _none, ...quiet } = mainRun(older, "running");
  const stage = { follows: false, repos: [{ repo: "app", target: null, behind: true }] };
  const heads = new Map([["app", older]]);
  expect([
    mateMainSites([quiet], heads, mate, NONE_CALLED, stage)?.changed.map((part) => part.words),
    mateMainSites([quiet], heads, mate, NONE_CALLED),
  ]).toEqual([["Behind main"], undefined]);
});

// witness: packages/client-runtime/src/zerops/changeSites.ts | return open == null ? undefined : copyPlace(openCopyRuns(open, runs)); → return open?.slot === "preview" ? "preview" : open?.slot === "dev" ? "draft" : undefined;
it("ZV-COPYAT: Where a change's open copy runs is its runs' own slot in its Mate's report, also while HQ names no slot because none of them has an address; unknown while the report holds none of them; breaks: a preview whose parts have no address yet reads as no preview, its accepted version not on it", () => {
  const previews = runs.filter((run) => run.slot === "preview" && run.change === change.number);
  expect([
    openCopyAt(openOf("preview", runs), runs),
    openCopyAt(quietOpen("preview", previews), previews.map(withoutAddress)),
    openCopyAt(openOf("dev", runs), runs),
    openCopyAt(openOf("preview", runs), []),
    openCopyAt(null, runs),
  ]).toEqual(["preview", "preview", "draft", undefined, undefined]);
});

// witness: packages/client-runtime/src/zerops/changeSites.ts |     const tries = (at === "draft" ? change.revision?.try : change.acceptedVersion?.try) ?? []; →     const tries = change.acceptedVersion?.try ?? [];
it("ZV-TRYBYREVISION: A change's card opens first the Try of the revision its copy runs: a Draft's working revision's, a Preview's accepted version's, and its Preview card opens that page by its name; breaks: a colleague's Draft press opens the page the accepted version named, or the chip lands on the service's front page instead of the page the result changed", () => {
  const record = {
    ...change,
    state: "open" as const,
    revision: {
      try: [{ repo: "app", setup: "web", path: "/connections", caption: "Connections" }],
    },
    acceptedVersion: {
      number: 1,
      try: [
        { repo: "app", setup: "web", path: "/before", caption: "Before" },
        { repo: "api", setup: "api", port: 9999, path: "/x" },
      ],
    },
  };
  // zcp names each run's setup (HQ's protocol, Runs); a run naming none has no Try page.
  const setups: Record<string, string> = { webstage: "web", apistage: "api" };
  const named = runs.map((run) => ({ ...run, setup: setups[run.part] ?? run.part }));
  const read = (open: "dev" | "preview") => {
    const links = changeCardLinks({ ...record, open: offering(open) }, named, NO_ADDRESS_COMING);
    return [
      links.kind === "none" ? [] : links.parts.map((part) => [part.name, part.address?.url]),
      cardPreview(links, false),
    ];
  };
  expect([read("dev"), read("preview")]).toEqual([
    [
      [
        ["web · Connections", "https://webpool-a001-4003.prg1.zerops.app/connections"],
        ["web", "https://webpool-a001-4003.prg1.zerops.app/"],
        ["api", "https://apistage-a001-3000.prg1.zerops.app/"],
      ],
      {
        kind: "opens",
        url: "https://webpool-a001-4003.prg1.zerops.app/connections",
        host: "webpool-a001-4003.prg1.zerops.app",
        name: "web · Connections",
      },
    ],
    [
      [
        ["web · Before", "https://webc15-a001.prg1.zerops.app/before"],
        ["api", "https://apic15-a001-3000.prg1.zerops.app/"],
        ["web", "https://webc15-a001.prg1.zerops.app/"],
      ],
      {
        kind: "opens",
        url: "https://webc15-a001.prg1.zerops.app/before",
        host: "webc15-a001.prg1.zerops.app",
        name: "web · Before",
      },
    ],
  ]);
});

// witness: packages/client-runtime/src/zerops/changeSites.ts |   if (older) return { kind: "newer" }; → if (!older) return { kind: "newer" };
it("ZV-PREVIEWOPENS: A change's Preview card opens the first part its copy offers, by the name its tile reads, the changed ones standing first; a copy with no public address says it runs; a build on its way or failed says so; an older version opens no newer copy; a merged change draws no card; breaks: a worker-only change reads as stopped, an older version opens newer code, or a Live change opens Production", () => {
  const at = (host: string) => ({ url: `https://${host}`, host, groupId: "g" });
  const part = (name: string, changed: boolean, host?: string) => ({
    key: name,
    name,
    mark: "running" as const,
    changed,
    ...(host === undefined ? {} : { address: at(host) }),
  });
  const parts = [
    part("db", true),
    part("web", true, "web.example"),
    part("api", false, "api.example"),
  ];
  expect([
    cardPreview({ kind: "copy", place: "preview", parts }, false),
    cardPreview({ kind: "copy", place: "draft", parts: [parts[0]!, parts[2]!] }, false),
    cardPreview({ kind: "copy", place: "preview", parts: [part("worker", true)] }, false),
    cardPreview({ kind: "copy", place: "preview", parts }, true),
    cardPreview({ kind: "building", place: "preview", parts }, false),
    cardPreview({ kind: "failed", place: "preview", parts }, false),
    cardPreview({ kind: "none" }, false),
    cardPreview(undefined, false),
  ]).toEqual([
    { kind: "opens", url: "https://web.example", host: "web.example", name: "web" },
    { kind: "opens", url: "https://api.example", host: "api.example", name: "api" },
    { kind: "runs" },
    { kind: "newer" },
    { kind: "building" },
    { kind: "failed" },
    undefined,
    undefined,
  ]);
});

// witness: packages/client-runtime/src/zerops/changeSites.ts | return run.state === "asleep" && run.address === undefined → return run.state === "asleep" && run.address === ""
it("ZV-STOPPED: A Draft's dev copy part asleep with no address to open reads Stopped and offers its change's wake as its start, whether its processes or its pool were stopped; running it reads Running with no start, and a copy asleep with an address keeps Asleep, opening it wakes it; breaks: a worker-only Draft whose worker stopped reads Asleep with nothing to press, or a web copy asleep asks for a press its opening already makes", () => {
  const dev = (state: HqRun["state"], address?: string) =>
    decodeRun({
      slot: "dev",
      repo: "app",
      part: "workerstage",
      host: "webpool-17",
      branch: "w12-worker-only",
      change: 15,
      role: "caller",
      commit: null,
      ...(address === undefined ? {} : { address }),
      state,
    });
  const drawn = (run: HqRun) => {
    const links = changeCardLinks(
      { ...change, state: "open", open: openOf("dev", [run]) },
      [run],
      NO_ADDRESS_COMING,
    );
    return links.kind === "none"
      ? "none"
      : links.parts.map((part) => [part.mark, part.words, part.start, part.address === undefined]);
  };
  const start = { appId: change.appId, number: change.number };
  expect([
    drawn(dev("running")),
    drawn(dev("asleep")),
    drawn(dev("asleep", "https://webpool-17-a001-3000.prg1.zerops.app")),
  ]).toEqual([
    [["running", "Running", undefined, true]],
    [["stopped", "Stopped", start, true]],
    [["asleep", "Asleep", undefined, false]],
  ]);
});
