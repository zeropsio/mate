import { HqRun } from "@t3tools/shared/hqChanges";
import { Schema } from "effect";
import { expect, it } from "vite-plus/test";

import type { RunningLine } from "./activity/runningNow.ts";
import {
  changeCopyLeads,
  changeSites,
  mainPreviewBuilds,
  mateMainSites,
  partBuilds,
  placeLead,
  previewCopyLead,
  releaseEffectParts,
  turnParts,
  withBuilds,
  withEffectParts,
  type ChangePart,
  type ChangePlace,
} from "./changeSites.ts";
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
const offering = (open: "dev" | "preview" | null) =>
  open === null
    ? null
    : { slot: open, address: "https://x.example.test", state: "running" as const };
const shown = (open?: "dev" | "preview" | null) => {
  const sites = changeSites(
    runs,
    open === undefined ? change : { ...change, open: offering(open) },
    undefined,
    NO_ADDRESS_COMING,
  );
  const drawn = (parts: ReadonlyArray<ChangePart>) =>
    parts.map((part) => [part.name, part.mark, part.address?.host]);
  return sites === undefined ? undefined : [drawn(sites.changed), drawn(sites.unchanged)];
};

// witness: packages/client-runtime/src/zerops/changeSites.ts | (run.role === "caller" ? unchanged : changed) → changed
it("ZV-TRYPARTS: A change lists the parts it runs on from its Mate's runs report, in the place HQ's open offers, the parts it changed apart from those that run as on main beside them, and none where HQ offers no address; breaks: an accepted change's card offers its Draft's copy, a part as on main reads as the change, or a merged change offers its deleted preview", () => {
  expect(shown("preview")).toEqual([
    [["api", "running", "apic15-a001-3000.prg1.zerops.app"]],
    [["web", "running", "webc15-a001.prg1.zerops.app"]],
  ]);
  expect(shown("dev")).toEqual([[["web", "asleep", "webpool-a001-4003.prg1.zerops.app"]], []]);
  expect(shown()).toEqual(shown("preview"));
  expect(shown(null)).toBeUndefined();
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

// witness: packages/client-runtime/src/zerops/changeSites.ts |     if (drawn.has(service.hostname)) return []; →     if (drawn.has(partName(service.hostname))) return [];
it("ZV-TURNCARDS: A turn's report leaves out every part a change's card in the conversation draws, a merged change's main's preview the turn saw building among them, and keeps the services no card draws; breaks: the reply's tiles and the card under it draw the same parts twice, once without the card's build", () => {
  const seen = (hostname: string) => ({
    hostname,
    url: null,
    words: "Deployed",
    busy: true,
    asleep: false,
  });
  const main = (name: string) =>
    decodeRun({
      slot: "main",
      repo: "shop",
      part: `${name}stage`,
      host: `${name}stage`,
      commit: null,
      state: "building",
    });
  const parts = turnParts(
    [seen("apistage"), seen("workerstage"), seen("appdev")],
    [main("api"), main("worker")],
    { groupId: "shop", mateProjectId: "mate" },
    new Set(["apistage", "workerstage"]),
  );
  expect(parts.map((part) => [part.key, part.mark])).toEqual([["appdev", "busy"]]);
});

// witness: packages/client-runtime/src/zerops/changeSites.ts | host === undefined && mark === "running" && awaitsAddress(run.host) → host === undefined && mark === "running"
it("ZV-NOADDRESS: A merged change's part whose build finished with no address keeps its tile and opens nothing, saying it has no public address yet only while its public address is on its way, and that it runs where it serves none by design; breaks: a worker or an internal API reads as a part whose public address went missing", () => {
  const merged = {
    ...change,
    mergedAt: "2026-12-12T18:30:00Z",
    repos: [{ repo: "app", mergedSha: landing }],
  };
  const part = (name: string, state: HqRun["state"]) =>
    decodeRun({
      slot: "main",
      repo: "app",
      part: name,
      host: `${name}stage`,
      commit: landing,
      state,
    });
  const drawn = (state: HqRun["state"]) =>
    changeSites(
      ["app", "worker", "api"].map((name) => part(name, state)),
      merged,
      undefined,
      (host) => host === "appstage",
    )?.changed.map((tile) => [tile.name, tile.mark, tile.words, tile.address === undefined]);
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

// witness: packages/shared/src/hqChanges.ts | return known.length === 0 ? undefined : known.includes(run.commit); → return known.length === 0 ? undefined : !known.includes(run.commit);
it("ZV-MAINBEHIND: A merged change's main's preview is building it while it still runs an older main, and runs it once it runs the change's landing or main's head since; one whose build failed stays failed; breaks: the card says a merged change runs on main's preview before that preview has built it", () => {
  const merged = {
    ...change,
    mergedAt: "2026-12-12T18:30:00Z",
    repos: [{ repo: "app", mergedSha: landing }],
  };
  const mark = (commit: string | null, state: HqRun["state"] = "running") =>
    changeSites([mainRun(commit, state)], merged, new Map([["app", later]]), NO_ADDRESS_COMING)
      ?.changed[0]?.mark;
  expect([mark(older), mark(landing), mark(later), mark(null), mark(older, "failed")]).toEqual([
    "busy",
    "running",
    "running",
    "running",
    "failed",
  ]);
});

// witness: packages/client-runtime/src/zerops/changeSites.ts | ...(run.address === undefined || host === undefined || !serves → ...(run.address === undefined || host === undefined
it("ZV-OPENSNOW: A change's part opens only where it runs the change's code now: a preview or main's preview that builds, did not build, or still runs an older main offers nothing to open; breaks: the card links to a copy not built yet, or to an older main's build", () => {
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
  const opens = (sites: ReturnType<typeof changeSites>) =>
    sites?.changed.map((part) => part.address !== undefined);
  const accepted = { ...change, open: offering("preview") };
  expect(
    (["building", "failed", "running", "asleep"] as const).map(
      (state) => opens(changeSites([preview(state)], accepted, undefined, NO_ADDRESS_COMING))?.[0],
    ),
  ).toEqual([false, false, true, true]);
  const merged = {
    ...change,
    mergedAt: "2026-12-12T18:30:00Z",
    repos: [{ repo: "app", mergedSha: landing }],
  };
  expect([
    opens(changeSites([mainRun(older, "running")], merged, undefined, NO_ADDRESS_COMING))?.[0],
    opens(changeSites([mainRun(landing, "running")], merged, undefined, NO_ADDRESS_COMING))?.[0],
  ]).toEqual([false, true]);
});

const mate = { groupId: "shop", mateProjectId: "mate" };

// witness: packages/client-runtime/src/zerops/changeSites.ts | if (run.slot !== "main") continue; → if (run.slot === "preview") continue;
it("ZV-MATEMAIN: A Mate's own sites are its main's previews, one per part, never its Drafts' dev copies or its changes' previews, which are each its change's card's to open; breaks: a Mate's stable links offer work in progress", () => {
  const sites = mateMainSites(runs, new Map(), mate);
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
    ),
  ).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/changeSites.ts | return runStanding(run, runsMainSince(run, [mainHeads.get(run.repo)]) === false); → return runStanding(run, false);
it("ZV-MATEMAINHEAD: A Mate's main's preview opens only while it runs main's head: one still on an older main is building, one whose build failed offers nothing to open; breaks: a Mate's stable link opens an older main's build while the new one builds", () => {
  const tile = (commit: string | null, state: HqRun["state"] = "running") => {
    const part = mateMainSites([mainRun(commit, state)], new Map([["app", later]]), mate)
      ?.changed[0];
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
  const tile = (stage: Parameters<typeof mateMainSites>[3]) => {
    const part = mateMainSites([mainRun(older, "running")], heads, mate, stage)?.changed[0];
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

// witness: packages/client-runtime/src/zerops/changeSites.ts |     ...(stageBehind.length === 0 ? {} : { stageBehind }), →     ...{},
it("ZV-STAGEREACH: An unmerged change's sites on a Mate whose main's preview is held behind main name the repositories it does not touch, which it reaches there; none once merged, for a touched repository, or while the stage follows main; breaks: a preview silently reaches yesterday's main for the parts it leaves", () => {
  const stage = {
    follows: false,
    repos: [
      { repo: "app", target: older, behind: true },
      { repo: "worker", target: older, behind: true },
      { repo: "docs", target: later, behind: false },
    ],
  };
  const sites = (s: typeof stage | undefined, merged = false) =>
    changeSites(
      runs,
      {
        ...change,
        open: offering("preview"),
        ...(merged ? { mergedAt: "2026-12-17T10:00:00Z", repos: [{ repo: "app" }] } : {}),
      },
      undefined,
      NO_ADDRESS_COMING,
      s,
    )?.stageBehind;
  const touched = new Set(runs.flatMap((run) => (run.change === change.number ? [run.repo] : [])));
  expect(sites(stage)).toEqual(["app", "worker"].filter((repo) => !touched.has(repo)));
  expect([sites({ ...stage, follows: true }), sites(stage, true)]).toEqual([undefined, undefined]);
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

/** A monorepo's Draft #24: one dev copy runs its web part, and its Accept builds a preview of every part. */
const monorepoRuns = [
  decodeRun({
    slot: "dev",
    repo: "mono",
    part: "webstage",
    host: "webpool-2",
    change: 24,
    commit: null,
    address: "https://webpool-a001-4002.prg1.zerops.app",
    state: "running",
  }),
  ...(
    [
      ["apistage", "apic24", "building"],
      ["adminstage", "adminc24", "running"],
      ["workerstage", "workerc24", "failed"],
      ["webstage", "webc24", "building"],
    ] as const
  ).map(([part, host, state]) =>
    decodeRun({
      slot: "preview",
      repo: "mono",
      part,
      host,
      change: 24,
      role: "changed",
      commit: null,
      address: `https://${host}-a001.prg1.zerops.app`,
      state,
    }),
  ),
];
const accepting = (build: "building" | "failed" | "passed", open: "dev" | "preview") =>
  changeSites(
    monorepoRuns,
    {
      ...change,
      number: 24,
      open: offering(open),
      previewBuild: { id: "b24", number: 24, repos: [], origin: "accept", state: build, at: "" },
    },
    undefined,
    NO_ADDRESS_COMING,
  );

// witness: packages/client-runtime/src/zerops/changeSites.ts | change.previewBuild?.state === "building" && → change.previewBuild?.state === "queued" &&
it("ZV-ACCEPTPARTS: While an Accept's Preview build runs and HQ still offers the Draft's copy, a change's tiles are the previews that build makes, each in its own state and none to open, and a failed build goes back to the Draft's copy; breaks: a monorepo's Draft whose copy runs one part reads as changing only that part while its Accept builds every part", () => {
  const drawn = (sites: ReturnType<typeof changeSites>) => [
    sites?.place,
    sites?.changed.map((part) => [part.name, part.mark, part.address?.host]),
  ];
  expect(drawn(accepting("building", "dev"))).toEqual([
    "preview",
    [
      ["api", "busy", undefined],
      ["admin", "running", undefined],
      ["worker", "failed", undefined],
      ["web", "busy", undefined],
    ],
  ]);
  expect(drawn(accepting("failed", "dev"))).toEqual([
    "draft",
    [["web", "running", "webpool-a001-4002.prg1.zerops.app"]],
  ]);
  expect(accepting("passed", "preview")?.changed[1]?.address?.host).toBe(
    "adminc24-a001.prg1.zerops.app",
  );
});

// witness: packages/client-runtime/src/zerops/changeSites.ts |     (run.role === "caller" ? unchanged : changed).push(part); →     if (part.mark !== "unknown") (run.role === "caller" ? unchanged : changed).push(part);
it("ZV-REPORTGAP: A merged change keeps a tile for each of its parts while zcp's runs report cannot tell how they stand, each quiet and with nothing to open, so its row never empties; breaks: every tile vanishes and comes back as a report lapses, and the card's height jumps with it", () => {
  const merged = {
    ...change,
    mergedAt: "2026-12-12T18:30:00Z",
    repos: [{ repo: "app", mergedSha: landing }],
  };
  const part = (name: string, gap: boolean) =>
    decodeRun({
      slot: "main",
      repo: "app",
      part: `${name}stage`,
      host: `${name}stage`,
      commit: gap ? null : landing,
      ...(gap ? {} : { address: `https://${name}stage-a001-3000.prg1.zerops.app` }),
      state: gap ? "unknown" : "running",
    });
  const drawn = (gap: boolean) =>
    changeSites(
      ["app", "api", "web"].map((name) => part(name, gap)),
      merged,
      undefined,
      NO_ADDRESS_COMING,
    )?.changed.map((tile) => [tile.key, tile.mark, tile.address === undefined]);
  expect(drawn(false)).toEqual([
    ["appstage", "running", false],
    ["apistage", "running", false],
    ["webstage", "running", false],
  ]);
  expect(drawn(true)).toEqual([
    ["appstage", "unknown", true],
    ["apistage", "unknown", true],
    ["webstage", "unknown", true],
  ]);
});

// witness: packages/client-runtime/src/zerops/changeSites.ts | return LINK_WORDS.next; → return undefined;
it("ZV-PLACELEAD: A change's tiles are led by the word for where they run: nothing for its Draft or its preview, whose lit stop says it, Next release once merged, Live on once released; breaks: a merged change's tiles stand with nothing to say what they are of", () => {
  const places: ReadonlyArray<ChangePlace> = ["draft", "preview", "main", "stage", "production"];
  expect(places.map(placeLead)).toEqual([
    undefined,
    undefined,
    "Next release",
    "Next release",
    "Live on",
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

// witness: packages/client-runtime/src/zerops/changeSites.ts |       ? draftCopySites(runs, change, place, awaitsAddress, change.acceptedVersion.number) →       ? undefined
it("ZV-TWO-COPIES: An accepted change whose Draft copy HQ names beside its Preview shows both, each saying what it shows, the Draft newer than the accepted version where HQ stands its Draft again, and an asleep Draft copy its Mate cannot wake by name opens nothing; breaks: after Accept the Mate's current work is reachable only from the Browser's address menu", () => {
  const preview = Schema.decodeUnknownSync(HqRun)({
    slot: "preview",
    repo: "app",
    part: "web",
    host: "webc15",
    change: 15,
    commit: null,
    address: "https://webc15-a001-3000.prg1.zerops.app",
    state: "running",
  });
  const open = {
    slot: "preview" as const,
    address: "https://webc15-a001-3000.prg1.zerops.app",
    state: "running" as const,
  };
  const accepted = {
    ...change,
    open,
    draftCopy: {
      slot: "dev" as const,
      address: "https://webpool-a001-4003.prg1.zerops.app",
      state: "asleep" as const,
    },
  };
  const ahead = {
    ...accepted,
    wakeDraftRefusal: "Its Mate can't wake its Draft beside its Preview yet.",
    standing: {
      draft: { kind: "ready" as const },
      change: { kind: "main-moved" as const, repo: "app" },
    },
  };
  const sites = changeSites([preview, devCopy], ahead as never, undefined, NO_ADDRESS_COMING);
  expect(sites?.draft?.changed.map((part) => [part.name, part.mark, part.address])).toEqual([
    ["web", "asleep", undefined],
  ]);
  expect(sites === undefined ? undefined : changeCopyLeads(sites, "Wren")).toEqual({
    preview: "Preview · version 1 on main as it was before app moved",
    draft:
      "Draft · Wren’s current work, newer than version 1; asleep, it wakes when Wren works on it again",
  });
  const none = changeSites(
    [preview, devCopy],
    { ...accepted, draftCopy: null },
    undefined,
    NO_ADDRESS_COMING,
  );
  expect(none?.draft).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/changeSites.ts |       standing.mark === "asleep" && !wakes ? { ...standing, serves: false } : standing, →       standing.mark === "asleep" ? { ...standing, serves: false } : standing,
it("ZV-DRAFT-WAKES: An asleep Draft copy beside a running Preview opens where HQ would take its wake by name, and says opening it wakes it; breaks: a person cannot reach the Mate's current work after Accept until the Mate works on it again", () => {
  const preview = Schema.decodeUnknownSync(HqRun)({
    slot: "preview",
    repo: "app",
    part: "web",
    host: "webc15",
    change: 15,
    commit: null,
    address: "https://webc15-a001-3000.prg1.zerops.app",
    state: "running",
  });
  const accepted = {
    ...change,
    open: {
      slot: "preview" as const,
      address: "https://webc15-a001-3000.prg1.zerops.app",
      state: "running" as const,
    },
    draftCopy: {
      slot: "dev" as const,
      address: "https://webpool-a001-4003.prg1.zerops.app",
      state: "asleep" as const,
    },
  };
  const sites = changeSites([preview, devCopy], accepted as never, undefined, NO_ADDRESS_COMING);
  expect(
    sites?.draft?.changed.map((part) => [part.name, part.mark, part.address !== undefined]),
  ).toEqual([["web", "asleep", true]]);
  expect(sites === undefined ? undefined : changeCopyLeads(sites, "Wren")?.draft).toBe(
    "Draft · Wren’s current work; asleep, opening it wakes it",
  );
});

// witness: packages/client-runtime/src/zerops/changeSites.ts | ...(accepted === undefined ? {} : { accepted }), → ...{},
it("ZV-PREVIEW-COPY: An accepted change's sheet names its Preview by change and version, as the address menu does, whether or not newer work builds in its Draft; nothing names a Draft's copy or a Preview that builds the Accept; breaks: while its Mate makes a newer version the sheet says Changes web and never says the link opens Preview #15 v1", () => {
  const lead = (open: "dev" | "preview") =>
    previewCopyLead(
      changeSites(runs, { ...change, open: offering(open) }, undefined, NO_ADDRESS_COMING),
    );
  expect([lead("preview"), lead("dev")]).toEqual(["Preview #15 v1", undefined]);
});

// witness: packages/client-runtime/src/zerops/changeSites.ts |     if (part.address !== undefined || part.mark !== "running" || held) parts.push(part); →     if (part.address !== undefined || part.mark !== "running") parts.push(part);
it("ZV-STAGEHELDTILE: A Mate's main's preview held behind main keeps its next release tile saying Behind main where its part has no public address, while one running main's head with none still opens nothing; breaks: a held stage without an address leaves its Mate's next release row empty", () => {
  const { address: _none, ...quiet } = mainRun(older, "running");
  const stage = { follows: false, repos: [{ repo: "app", target: null, behind: true }] };
  const heads = new Map([["app", older]]);
  expect([
    mateMainSites([quiet], heads, mate, stage)?.changed.map((part) => part.words),
    mateMainSites([quiet], heads, mate),
  ]).toEqual([["Behind main"], undefined]);
});
