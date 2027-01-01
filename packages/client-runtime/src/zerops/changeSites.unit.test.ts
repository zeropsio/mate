import { handCheck } from "./__fixtures__/acceptingPreviewBuild.ts";
import { said } from "@t3tools/shared/__fixtures__/changeOffers";
import { HqRun, type HqChange } from "@t3tools/shared/hqChanges";
import { Schema } from "effect";
import { expect, it } from "vite-plus/test";

import type { RunningLine } from "./activity/runningNow.ts";
import {
  calledParts,
  changeCardLinks,
  copyFollow,
  openCopyAt,
  mainPreviewBuilds,
  mainPreviewRuns,
  mateMainSites,
  mergedCardLinks,
  partBuilds,
  placeSites,
  releaseEffectParts,
  turnParts,
  withBuilds,
  withEffectParts,
  type ChangePart,
  type MergedCardMain,
  type PartOrder,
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
/** An application with no front door named and no Preview build that says a part calls another. */
const NO_ORDER = { called: new Set<string>() };
const runs = [...recorded, devCopy];
const change = {
  said,
  appId: "shop",
  mateProjectId: "mate",
  number: 15,
  acceptedVersion: { number: 1 },
};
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
    NO_ORDER,
  );
  return links.kind === "none" ? [] : links.parts;
};

/** A change's card links as the card draws them: each tile's part, whether it changed, its mark and host. */
const cardLinks = (
  record: Pick<HqChange, "state" | "open" | "previewBuild">,
  of: ReadonlyArray<HqRun> = runs,
) => {
  const links = changeCardLinks({ ...change, ...record }, of, NO_ADDRESS_COMING, NO_ORDER);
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

/** Where a browser opened on change 15's Draft copy of `part` goes, by the host it opens. */
const followed = (
  record: Pick<HqChange, "state" | "open" | "previewBuild">,
  part: string | undefined,
  mergedMain?: ReadonlyArray<HqRun>,
  order: PartOrder = NO_ORDER,
) => {
  const follow = copyFollow({
    change: record,
    runs,
    links: changeCardLinks({ ...change, ...record }, runs, NO_ADDRESS_COMING, order),
    part,
    mergedMain,
    order,
  });
  return follow.kind === "runs" ? new URL(follow.url).hostname : follow.kind;
};

// witness: packages/client-runtime/src/zerops/changeSites.ts |   const ofPart = (run: HqRun) => part === undefined || run.part === part; →   const ofPart = (_run: HqRun) => true;
it("ZV-COPYFOLLOW: A browser opened on a Draft's copy of a part follows that part where its change runs it now: its Draft's next copy, its Preview once checked, its Mate's main preview once merged and run there; while its check builds it says so, merged and not run there yet it says merged, closed it says closed; breaks: the tab opened on the api lands on the app, or shows the pool's next lease, after Accept", () => {
  const open = "open" as const;
  expect(followed({ state: open, open: offering("dev") }, "webstage")).toBe(
    "webpool-a001-4003.prg1.zerops.app",
  );
  expect(followed({ state: open, open: offering("preview") }, "webstage")).toBe(
    "webc15-a001.prg1.zerops.app",
  );
  expect(followed({ state: open, open: offering("preview") }, "apistage")).toBe(
    "apic15-a001-3000.prg1.zerops.app",
  );
  expect(
    followed(
      { state: open, open: quietOpen("preview", []), previewBuild: acceptingPreviewBuild },
      "apistage",
    ),
  ).toBe("checking");
  const mains = runs.filter(({ slot }) => slot === "main");
  expect(followed({ state: "merged", open: null }, "apistage", mains)).toBe(
    "apistage-a001-3000.prg1.zerops.app",
  );
  expect(followed({ state: "merged", open: null }, "apistage")).toBe("merged");
  expect(followed({ state: "closed", open: null }, "apistage", mains)).toBe("closed");
});

// witness: packages/client-runtime/src/zerops/changeSites.ts |       .sort((left, right) => byPart(left.part, right.part)) →       .sort(() => 0)
it("ZV-FOLLOWENTRY: A browser opened on a Draft's copy whose part it never learnt follows, once merged, its Mate's main preview of the change's entry part, the one its card led with; breaks: the tab lands on the root of a part another part calls, an API's bare 404", () => {
  const mains = runs.flatMap((run) =>
    run.slot !== "main"
      ? []
      : run.address === undefined
        ? [{ ...run, address: "https://webstage-a001.prg1.zerops.app" }]
        : [run],
  );
  const webCallsApi = { called: new Set(["api"]) };
  expect(followed({ state: "merged", open: null }, undefined, mains, webCallsApi)).toBe(
    "webstage-a001.prg1.zerops.app",
  );
  expect(followed({ state: "merged", open: null }, "apistage", mains, webCallsApi)).toBe(
    "apistage-a001-3000.prg1.zerops.app",
  );
});

// witness: packages/client-runtime/src/zerops/changeSites.ts | return offers.flatMap((offer: LinkOffer): ReadonlyArray<Seat> => { → return offers.slice(0, 1).flatMap((offer: LinkOffer): ReadonlyArray<Seat> => {
it("ZV-CARDLINKS: A change's card offers every service a person opens of its open copy, each marked changed or not, a Draft's beside the main's previews of the parts it did not change; a part with no address keeps its tile in its state; while its preview builds, each part keeps its seat, building, with each part its build names; after a failed build each part of the build, the one that did not build saying so; none once merged; breaks: the card shows one link of several, a caller reads as changed, a Draft hides the main's services it runs with, or the tiles jump to one as the build starts", () => {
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
      ["api", false, "running", "apistage-a001-3000.prg1.zerops.app"],
      ["web", true, "asleep", "webpool-a001-4003.prg1.zerops.app"],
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
  expect(
    cardLinks({ state: open, open: quiet, previewBuild: acceptingPreviewBuild }, unaddressed),
  ).toEqual([
    "building",
    "preview",
    [
      ["api", true, "busy", undefined],
      ["app", true, "busy", undefined],
      ["web", false, "busy", undefined],
    ],
  ]);
  expect(
    cardLinks({
      state: open,
      open: quiet,
      previewBuild: {
        ...acceptingPreviewBuild,
        state: "failed",
        check: handCheck("failed", "build"),
        steps: [{ part: "apistage", phase: "build", state: "failed" }],
      },
    }),
  ).toEqual(["failed", "preview", [["api", true, "failed", undefined]]]);
  expect(cardLinks({ state: "merged", open: null })).toBe("none");
});

/** A first Accept whose build failed at api, as HQ records its parts: web, its caller, built. */
const failedFirstAccept = {
  ...acceptingPreviewBuild,
  state: "failed",
  check: handCheck("failed", "build"),
  steps: [],
  parts: [
    { repo: "app", part: "webstage", setup: "web", role: "caller", outcome: "ok" },
    { repo: "app", part: "apistage", setup: "api", role: "changed", outcome: "failed" },
  ],
} as const satisfies NonNullable<HqChange["previewBuild"]>;

// witness: packages/client-runtime/src/zerops/changeSites.ts | change.said?.now.word.endsWith("failed-mate") → true
it("ZV-KEPTFAIL: While HQ keeps a failed first Accept (its Draft failed), the card stands at the build that failed, its parts the build's, the one that did not build saying so and the rest off, even beside the Mate's dev copy with an address; once the author sends it back (Ask) or HQ hands it back, the same failed build still named, the card opens that copy; breaks: the Mate's dev copy hides the failed build, the card offers parts the build never ran, or a Draft sent back to its Mate shows the failed Preview while the Mate works on it", () => {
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
        said: {
          ...said,
          now: { ...said.now, word: draft?.draft?.kind === "failed" ? "failed-mate" : "ready" },
        },
      },
      repairing,
      NO_ADDRESS_COMING,
      NO_ORDER,
    );
  const kept = links({ draft: { kind: "failed" }, change: null });
  if (kept.kind === "none") throw new Error("the card shows nothing");
  expect(kept.kind).toBe("failed");
  expect(kept.parts.map((part) => [part.name, part.changed, part.mark, part.words])).toEqual([
    ["api", true, "failed", "Didn't build"],
    ["web", false, "unknown", undefined],
  ]);
  // Asked to change it: the same head stands working, HQ still naming the failed build.
  for (const draft of [{ kind: "working" }, { kind: "ready", note: "after failure" }] as const)
    expect(links({ draft, change: null })).toMatchObject({ kind: "copy", place: "draft" });
});

/** A two-part application, `app` calling `api`, each its own repository, as its Mate runs it. */
const twoParts = (() => {
  const run = (slot: HqRun["slot"], name: string, more: Partial<HqRun> = {}) =>
    Schema.decodeUnknownSync(HqRun)({
      slot,
      repo: name,
      part: `${name}stage`,
      host: { dev: `${name}pool-1`, preview: `${name}c15`, main: `${name}stage` }[slot],
      ...(slot === "dev" ? { branch: "change-15" } : {}),
      ...(slot === "preview" ? { change: 15, role: "changed" } : {}),
      commit: null,
      address: `https://${name}${slot === "main" ? "stage" : slot === "dev" ? "pool" : "c15"}-a001-3000.prg1.zerops.app`,
      state: "running",
      ...more,
    });
  const main = [run("main", "api"), run("main", "app")];
  return {
    // The report's order puts the api first in every slot.
    dev: [run("dev", "api"), run("dev", "app"), ...main],
    preview: [run("preview", "api"), run("preview", "app"), ...main],
    main,
    build: {
      id: "preview-15",
      number: 15,
      repos: [
        { repo: "api", head: "a".repeat(40) },
        { repo: "app", head: "b".repeat(40) },
      ],
      origin: "accept",
      check: handCheck("checking", "taken", true),
      state: "building",
      at: "2026-12-20T08:15:00.000Z",
    } as const satisfies NonNullable<HqChange["previewBuild"]>,
  };
})();
/** The parts `app` calls, as the application's Preview builds say. */
const APP_CALLS_API = { called: new Set(["api"]) };
/** Change 15's tiles over these runs, by name. */
const tileNames = (
  record: Pick<HqChange, "state" | "open" | "previewBuild">,
  of: ReadonlyArray<HqRun>,
  order: Parameters<typeof changeCardLinks>[3] = APP_CALLS_API,
) => {
  const links = changeCardLinks({ ...change, ...record }, of, NO_ADDRESS_COMING, order);
  return links.kind === "none" ? [] : links.parts.map(({ name }) => name);
};

/** One repository holding both parts, as its Mate runs it: a Draft's dev copy of the api alone. */
const oneRepo = (() => {
  const run = (slot: HqRun["slot"], name: string) =>
    Schema.decodeUnknownSync(HqRun)({
      slot,
      repo: "shop",
      part: `${name}stage`,
      setup: name,
      host: slot === "dev" ? `${name}pool-1` : `${name}stage`,
      ...(slot === "dev" ? { branch: "change-15" } : {}),
      commit: null,
      address: `https://${name}${slot === "dev" ? "pool" : "stage"}-a001-3000.prg1.zerops.app`,
      state: "running",
    });
  const main = [run("main", "api"), run("main", "app")];
  return { dev: [run("dev", "api"), ...main], main };
})();

// witness: packages/client-runtime/src/zerops/changeSites.ts | order.called.has(name) ? 1 : 0, → order.called.has(name) ? 0 : 1,
it("ZV-PARTORDER: A change's tiles stand in one order whatever its state, before Accept, while checked, once checked and after a failed check: the application's front door, then each part before the parts it calls, then by name, whatever order its Mate's report, its steps or its results name them in, and whether or not that state calls a part changed or its Try names it; a Try item stands at its part's place; breaks: a Draft's row reads app · api before Accept, api · app while checked, and app · api again once checked, or a Draft whose one repository holds both parts reads api · app before Accept and app · api while checked", () => {
  const { dev, preview, build } = twoParts;
  const open = "open" as const;
  const failedBuild = {
    ...build,
    state: "failed",
    check: handCheck("failed", "build"),
    parts: [
      { repo: "api", part: "apistage", setup: "api", role: "changed", outcome: "failed" },
      { repo: "app", part: "appstage", setup: "app", role: "changed", outcome: "ok" },
    ],
  } as const satisfies NonNullable<HqChange["previewBuild"]>;
  expect([
    tileNames({ state: open, open: openOf("dev", dev) }, dev),
    tileNames(
      {
        state: open,
        open: null,
        previewBuild: {
          ...build,
          steps: [
            { part: "apistage", phase: "build", state: "passed" },
            { part: "appstage", phase: "build", state: "started" },
          ],
        },
      },
      dev.filter(({ slot }) => slot === "main"),
    ),
    tileNames({ state: open, open: openOf("preview", preview) }, preview),
    tileNames({ state: open, open: null, previewBuild: failedBuild }, preview),
  ]).toEqual([
    ["app", "api"],
    ["app", "api"],
    ["app", "api"],
    ["app", "api"],
  ]);
  // The front door leads, changed or not; with none and no calls, the parts stand by name.
  const callerApp = preview.map((run) =>
    run.slot === "preview" && run.part === "appstage" ? { ...run, role: "caller" as const } : run,
  );
  const shown = { state: open, open: openOf("preview", callerApp) };
  expect([
    tileNames(shown, callerApp, NO_ORDER),
    tileNames(shown, callerApp, { ...NO_ORDER, frontDoor: "app" }),
  ]).toEqual([
    ["api", "app"],
    ["app", "api"],
  ]);
  // One repository holds both parts and the Draft changed the api alone: its copy calls the app
  // unchanged and its Try names an api page, its check builds both parts of the repository.
  const draft = changeCardLinks(
    {
      ...change,
      state: open,
      open: openOf("dev", oneRepo.dev),
      revision: { try: [{ repo: "shop", setup: "api", path: "/referrals", caption: "Referrals" }] },
    },
    oneRepo.dev,
    NO_ADDRESS_COMING,
    APP_CALLS_API,
  );
  const checking = changeCardLinks(
    {
      ...change,
      state: open,
      open: null,
      previewBuild: {
        ...build,
        repos: [{ repo: "shop", head: "c".repeat(40) }],
        steps: [{ part: "apistage", phase: "build", state: "started" }],
      },
    },
    oneRepo.main,
    NO_ADDRESS_COMING,
    APP_CALLS_API,
  );
  const named = (links: ReturnType<typeof changeCardLinks>) =>
    links.kind === "none" ? [] : links.parts.map(({ name, changed }) => [name, changed]);
  expect([named(draft), named(checking)]).toEqual([
    [
      ["app", false],
      ["api · Referrals", true],
      ["api", true],
    ],
    [
      ["app", true],
      ["api", true],
    ],
  ]);
});

// witness: packages/client-runtime/src/zerops/changeSites.ts |       (runs ?? []).filter((run) => run.slot === "main" && covered.has(run.repo))); →       []);
it("ZV-BUILTPARTS: A change's row keeps a tile for every part its check builds from the check's start, before its Mate reports a step of it, and once checked for every part its build names, quiet with nothing to open where its Mate's runs report holds no preview of it; breaks: the api's tile leaves the row of a Draft that changed it while it is checked, or after", () => {
  const { main, preview, build } = twoParts;
  const open = "open" as const;
  const checking = changeCardLinks(
    {
      ...change,
      state: open,
      open: null,
      previewBuild: { ...build, steps: [{ part: "appstage", phase: "build", state: "started" }] },
    },
    main,
    NO_ADDRESS_COMING,
    APP_CALLS_API,
  );
  const onlyApp = preview.filter((run) => !(run.slot === "preview" && run.part === "apistage"));
  const checked = changeCardLinks(
    {
      ...change,
      state: open,
      open: openOf("preview", onlyApp),
      previewBuild: {
        ...build,
        state: "passed",
        check: handCheck("passed", "passed"),
        parts: [
          { repo: "api", part: "apistage", setup: "api", role: "changed", outcome: "ok" },
          { repo: "app", part: "appstage", setup: "app", role: "changed", outcome: "ok" },
        ],
      },
    },
    onlyApp,
    NO_ADDRESS_COMING,
    APP_CALLS_API,
  );
  // Which tiles stand, whatever their order (`ZV-PARTORDER`).
  const drawn = (links: ReturnType<typeof changeCardLinks>) =>
    links.kind === "none"
      ? []
      : links.parts
          .map((part) => [part.name, part.mark, part.address === undefined] as const)
          .toSorted(([left], [right]) => left.localeCompare(right));
  expect([drawn(checking), drawn(checked)]).toEqual([
    [
      ["api", "busy", true],
      ["app", "busy", true],
    ],
    [
      ["api", "unknown", true],
      ["app", "running", false],
    ],
  ]);
});

// witness: packages/client-runtime/src/zerops/changeSites.ts |   const built = (build.parts?.length ?? 0) > 0; →   const built = false;
it("ZV-BUILTONLY: Once a change's check has recorded the parts it built, its row holds those parts and no other, even where its Mate stated none and runs a main's preview of every part of the repository; breaks: a Preview that built only the site draws a tile for each of the repository's other parts, marked changed, grey and with nothing to open", () => {
  const run = (slot: "main" | "preview", part: string): HqRun =>
    Schema.decodeUnknownSync(HqRun)({
      slot,
      repo: "apps",
      part: `${part}stage`,
      host: slot === "main" ? `${part}stage` : `${part}c36`,
      ...(slot === "preview" ? { change: 36, role: "changed" } : {}),
      commit: null,
      address: `https://${slot === "main" ? `${part}stage` : `${part}c36`}-a001-3000.prg1.zerops.app`,
      state: "running",
    });
  const runs = [run("main", "box"), run("main", "hq"), run("main", "web"), run("preview", "web")];
  expect(
    tileNames(
      {
        state: "open",
        open: openOf("preview", runs),
        previewBuild: {
          id: "preview-36",
          number: 36,
          repos: [{ repo: "apps", head: "c".repeat(40) }],
          origin: "accept",
          state: "passed",
          check: handCheck("passed", "passed"),
          at: "2026-12-21T10:40:49.000Z",
          parts: [
            { repo: "apps", part: "webstage", setup: "webpreview", role: "changed", outcome: "ok" },
          ],
        },
      },
      runs,
      { called: new Set() },
    ),
  ).toEqual(["web"]);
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

/** Change 15 merged into app at `landing`, its accepted head `later`; main went on to `next`. */
const next = "a".repeat(40);
const mergedInto = {
  appId: "shop",
  mateProjectId: "mate",
  number: 15,
  repos: [{ repo: "app", head: later, mergedSha: landing, landedHead: later }],
};
const mainLines = new Map([["app", [older, landing, next]]]);
const mergedLinks = (
  mains: ReadonlyArray<HqRun>,
  copies: ReadonlyArray<HqRun>,
  standing: MergedCardMain["standing"],
  awaitsAddress: (host: string) => boolean = NO_ADDRESS_COMING,
) => {
  const links = mergedCardLinks(
    mergedInto,
    [...copies, ...mains],
    { runs: mains, lines: mainLines, standing },
    awaitsAddress,
    NO_ORDER,
  );
  return links.kind === "none"
    ? "none"
    : [
        links.place,
        links.main,
        links.parts.map((part) => [part.mark, part.address?.host, part.start]),
      ];
};
const copyRun = (slot: "dev" | "preview", extra: { change?: number; commit?: string }) =>
  decodeRun({
    slot,
    repo: "app",
    part: "appstage",
    host: slot === "dev" ? "apppool-2" : "appc15",
    commit: null,
    address: `https://${slot}-a001-3000.prg1.zerops.app`,
    state: "running",
    ...extra,
  });

// witness: packages/client-runtime/src/zerops/changeSites.ts |   const landed = mains.length > 0 && mains.every((run) => since(run) === true); →   const landed = mains.length > 0;
it("ZV-CARDMAIN: A merged change opens its Mate's main once main runs its merge or a later one, also while main builds or failed the next merge; until then its own copy still opens and main builds; breaks: a merged card opens a main without the change, or loses main's address each time another change merges", () => {
  const preview = copyRun("preview", { change: 15 });
  const at = (commit: string | null, state: HqRun["state"]) => [mainRun(commit, state)];
  const main = ["main", undefined, [["running", "appstage-a001-3000.prg1.zerops.app", undefined]]];
  const kept = [["running", "preview-a001-3000.prg1.zerops.app", undefined]];
  expect([
    mergedLinks(at(landing, "running"), [], "includes"),
    mergedLinks(at(landing, "building"), [preview], "updating"),
    mergedLinks(at(next, "failed"), [preview], undefined),
    mergedLinks(at(older, "building"), [preview], "updating"),
    mergedLinks(at(older, "running"), [preview], "behind"),
    mergedLinks([], [preview], undefined),
  ]).toEqual([
    main,
    main,
    main,
    ["preview", "building", kept],
    ["preview", "building", kept],
    ["preview", "building", kept],
  ]);
});

// witness: packages/client-runtime/src/zerops/changeSites.ts |   const told = mains.every((run) => run.state !== "unknown"); →   const told = true;
it("ZV-MERGEDUNTOLD: While nobody can tell whether main's preview of a merged change runs, the change's own copy that runs stays its door, with nothing told of a build; without one, or beside one asleep, main's own tile stands, not told as running, on a held stage too; breaks: a card swaps a working preview for a main that does not answer, or loses main while one worker restarts", () => {
  const main = [mainRun(landing, "unknown")];
  const preview = copyRun("preview", { change: 15 });
  expect([
    mergedLinks(main, [preview], undefined),
    mergedLinks(main, [{ ...preview, state: "unknown" }], undefined),
    mergedLinks(main, [], undefined),
    mergedLinks(main, [{ ...preview, state: "asleep" }], undefined),
    mergedLinks(main, [], "held"),
  ]).toEqual([
    ["preview", undefined, [["running", "preview-a001-3000.prg1.zerops.app", undefined]]],
    ["main", undefined, [["unknown", "appstage-a001-3000.prg1.zerops.app", undefined]]],
    ["main", undefined, [["unknown", "appstage-a001-3000.prg1.zerops.app", undefined]]],
    ["main", undefined, [["unknown", "appstage-a001-3000.prg1.zerops.app", undefined]]],
    ["main", undefined, [["unknown", "appstage-a001-3000.prg1.zerops.app", undefined]]],
  ]);
});

// witness: packages/client-runtime/src/zerops/changeSites.ts |     if (!mains.some((run) => run.state === "running" && awaitsAddress(run.host))) return NO_LINKS; →     return NO_LINKS;
it("ZV-MERGEDWAIT: A merged change with no copy left says main builds only while a build runs or main's address is on its way, says where main did not build it, and says nothing on a gap between commits, on a held stage or where main opens nothing; breaks: a merged card says Main is building for good, or drops its copy between main's build and its address", () => {
  const addressless = (({ address: _address, ...run }: HqRun): HqRun => run)(
    mainRun(landing, "running"),
  );
  const preview = copyRun("preview", { change: 15 });
  expect([
    mergedLinks([mainRun(older, "building")], [], "updating"),
    mergedLinks([addressless], [preview], "includes", () => true),
    mergedLinks([addressless], [], "includes", () => true),
    mergedLinks([mainRun(older, "failed")], [], "failed"),
    mergedLinks([mainRun(older, "running")], [], "behind"),
    mergedLinks([mainRun(older, "running")], [preview], "held"),
    mergedLinks([addressless], [], "includes"),
    mergedLinks([], [], undefined),
  ]).toEqual([
    ["draft", "building", []],
    ["preview", "building", [["running", "preview-a001-3000.prg1.zerops.app", undefined]]],
    ["draft", "building", []],
    ["draft", "failed", []],
    "none",
    "none",
    "none",
    "none",
  ]);
});

// witness: packages/client-runtime/src/zerops/changeSites.ts | if (needsService) return answers ? copy : NO_LINKS; → if (needsService) return NO_LINKS;
it("ZV-MERGEDNEEDS: A merged change whose main waits for a service keeps the copy that works, without saying main builds; breaks: nothing of a merged change opens until its person allows a service", () => {
  const preview = copyRun("preview", { change: 15 });
  const waiting = { ...mainRun(older, "running"), awaits: ["cache"] };
  const open = [["running", "preview-a001-3000.prg1.zerops.app", undefined]];
  expect([
    mergedLinks([waiting], [preview], "held"),
    mergedLinks([], [preview], "held"),
    mergedLinks([waiting], [], "held"),
  ]).toEqual([["preview", undefined, open], ["preview", undefined, open], "none"]);
});

// witness: packages/client-runtime/src/zerops/changeSites.ts |         ? run.slot === "dev" && run.commit !== null && run.commit === heads.get(run.repo) →         ? run.slot === "dev"
it("ZV-MERGEDCOPY: A merged change's own copy is the run that names it, else a dev copy that still runs the head that merged; another change's copy and one reset to other code are never its own; breaks: a merged card opens the next change's Draft", () => {
  const before = [mainRun(older, "running")];
  const own = (copy: HqRun) => mergedLinks(before, [copy], "behind");
  expect([
    own(copyRun("dev", { change: 15 })),
    own(copyRun("dev", { commit: later })),
    own(copyRun("dev", { commit: older })),
    own(copyRun("dev", { change: 16, commit: later })),
  ]).toEqual([
    ["draft", "building", [["running", "dev-a001-3000.prg1.zerops.app", undefined]]],
    ["draft", "building", [["running", "dev-a001-3000.prg1.zerops.app", undefined]]],
    "none",
    "none",
  ]);
});

// witness: packages/client-runtime/src/zerops/changeSites.ts |     if (service.main === true && mains !== undefined) return []; →     if (service.main === true && mains === undefined) return [];
it("ZV-TURNMAIN: A turn's part that runs main is main's own tile as Open app draws it, under main's word, whether the turn's setup stood it up or a check found it; a stood one main's preview draws nowhere has no tile, and while main is unread it stands as the turn saw it; breaks: a repository just brought in shows a bare tile that does not say it is main, or a deleted app keeps its tile", () => {
  const service = (main?: true) => ({
    hostname: "appstage",
    url: null,
    words: "Deployed",
    busy: false,
    asleep: false,
    ...(main === undefined ? {} : { main }),
  });
  const run = mainRun(landing, "running");
  const place = { groupId: "shop", mateProjectId: "mate" };
  const mains = mateMainSites([run], new Map(), place, new Set())?.changed;
  const drawn = (main: true | undefined, tiles: typeof mains) =>
    turnParts([service(main)], tiles?.length === 0 ? [] : [run], place, new Set(), tiles).map(
      (part) => [part.name, part.main, part.words, part.address?.host],
    );
  expect([
    drawn(true, mains),
    drawn(undefined, mains),
    drawn(true, []),
    drawn(true, undefined),
  ]).toEqual([
    [["app", true, "Running", "appstage-a001-3000.prg1.zerops.app"]],
    [["app", true, "Running", "appstage-a001-3000.prg1.zerops.app"]],
    [],
    [["app", true, "Deployed", "appstage-a001-3000.prg1.zerops.app"]],
  ]);
});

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
      ["api", "busy", "Building", true],
      ["app", "busy", "Building", true],
      ["worker", "busy", "Building", true],
    ],
    [
      ["api", "running", "Running", true],
      ["app", "running", "No public address yet", true],
      ["worker", "running", "Running", true],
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
it("ZV-MAINENTRY: A Mate's main's previews stand with the entry part before the parts it calls, as a place's doors do; breaks: a Mate's main preview lists the API before the page people open", () => {
  const names = (called: ReadonlySet<string>) =>
    mateMainSites(runs, new Map(), mate, called)?.changed.map(({ name }) => name);
  expect([names(NONE_CALLED), names(new Set(["api"]))]).toEqual([
    ["api", "web"],
    ["web", "api"],
  ]);
});

// witness: packages/client-runtime/src/zerops/changeSites.ts |     return { ...standing, words: CHANGE_SITES_WORDS.updating, serves: true }; →     return standing;
it("ZV-MATEMAINHEAD: A Mate's main's preview says what it serves by its run's own state (#1194): one building while a version it ran before serves keeps that version open and says Serving the previous version · Updating, one on another commit than main's head with nothing building says Behind main and opens, never Building, one building with nothing served before builds, one that failed opens nothing; breaks: the previous main's 200 is read as a fault, or a commit gap is told as a build", () => {
  const tile = (commit: string | null, state: HqRun["state"] = "running") => {
    const part = mateMainSites(
      [mainRun(commit, state)],
      new Map([["app", later]]),
      mate,
      NONE_CALLED,
    )?.changed[0];
    return [part?.mark, part?.words, part?.address !== undefined];
  };
  expect([
    tile(older, "building"),
    tile(older),
    tile(later),
    tile(null, "building"),
    tile(later, "failed"),
  ]).toEqual([
    ["busy", "Serving the previous version · Updating", true],
    ["running", "Out of date", true],
    ["running", "Running", true],
    ["busy", "Building", false],
    ["failed", "Didn't build", false],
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
  expect([
    tile(undefined),
    tile(held(older, true)),
    tile(held(null, true)),
    tile(held(null, false)),
  ]).toEqual([
    ["running", "Out of date", true],
    ["running", "Out of date", true],
    ["running", "Out of date", true],
    ["running", "Running", true],
  ]);
});

// witness: packages/client-runtime/src/zerops/changeSites.ts |   return (runs ?? []).some((run) => run.slot === "main" && run.state === "building"); →   return (runs ?? []).some((run) => run.slot === "main" && run.state !== "failed");
it("ZV-MAINBUILDS: A Mate's main's previews build only while one's run says building, never for a commit gap (#1194), and not while each runs, sleeps or failed, or only another slot builds; breaks: a Draft's queued check says it waits for main's preview to build while nothing builds there", () => {
  const asDev = { ...mainRun(later, "building"), slot: "dev" as const };
  expect(
    [
      [mainRun(later, "building")],
      [mainRun(older, "running")],
      [mainRun(older, "asleep")],
      [mainRun(later, "running")],
      [mainRun(older, "failed")],
      [asDev],
    ].map((one) => mainPreviewBuilds(one)),
  ).toEqual([true, false, false, false, false, false]);
});

// witness: packages/client-runtime/src/zerops/changeSites.ts | (run) => run.slot === "main" && (declared === undefined || declared.has(run.host)), → (run) => run.slot === "main",
it("ZV-MAINDECLARED: A Mate's main's previews are the stages the Mate tier on main declares, so a stage service of a part a merged change took out, still on the older main and waiting to be deleted, is no tile of its main preview, while every main run stands as long as that tier is unread; breaks: a Mate's main preview lists a removed part behind main forever", () => {
  const heads = new Map([["app", later]]);
  const leftover = { ...mainRun(older, "running"), part: "workerstage", host: "workerstage" };
  const runs = [mainRun(later, "running"), leftover];
  const seen = (declared: ReadonlySet<string> | undefined) =>
    mateMainSites(mainPreviewRuns(runs, declared), heads, mate, NONE_CALLED)?.changed.map(
      ({ name, words }) => [name, words],
    );
  expect([seen(new Set(["appdev", "appstage", "apppool"])), seen(undefined)]).toEqual([
    [["app", "Running"]],
    [
      ["app", "Running"],
      ["worker", "Out of date"],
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
      NO_ORDER,
    );
    return (links.kind === "none" ? [] : links.parts).map((tile) => [
      tile.key,
      tile.mark,
      tile.address === undefined,
    ]);
  };
  expect(drawn(false)).toEqual([
    ["apic15", "running", false],
    ["appc15", "running", false],
    ["webc15", "running", false],
  ]);
  expect(drawn(true)).toEqual([
    ["apic15", "unknown", true],
    ["appc15", "unknown", true],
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
it("ZV-STAGEHELDTILE: A Mate's main's preview held behind main keeps its tile saying Behind main where its part has no public address, while one running main's head with none still opens nothing; breaks: a held stage without an address leaves its Mate's main preview with no tile", () => {
  const { address: _none, ...quiet } = mainRun(older, "running");
  const stage = { follows: false, repos: [{ repo: "app", target: null, behind: true }] };
  const heads = new Map([["app", older]]);
  expect([
    mateMainSites([quiet], heads, mate, NONE_CALLED, stage)?.changed.map((part) => part.words),
    mateMainSites([quiet], heads, mate, NONE_CALLED),
  ]).toEqual([["Out of date"], undefined]);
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
it("ZV-TRYBYREVISION: A change's card opens first, of a part, the Try of the revision its copy runs: a Draft's working revision's, a Preview's accepted version's, that part's first tile that page by its name; breaks: a colleague's Draft tile opens the page the accepted version named, or the part's first tile is the service's front page instead of the page the result changed", () => {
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
    const links = changeCardLinks(
      { ...record, open: offering(open) },
      named,
      NO_ADDRESS_COMING,
      NO_ORDER,
    );
    return links.kind === "none" ? [] : links.parts.map((part) => [part.name, part.address?.url]);
  };
  expect([read("dev"), read("preview")]).toEqual([
    [
      ["api", "https://apistage-a001-3000.prg1.zerops.app/"],
      ["web · Connections", "https://webpool-a001-4003.prg1.zerops.app/connections"],
      ["web", "https://webpool-a001-4003.prg1.zerops.app/"],
    ],
    [
      ["api", "https://apic15-a001-3000.prg1.zerops.app/"],
      ["web · Before", "https://webc15-a001.prg1.zerops.app/before"],
      ["web", "https://webc15-a001.prg1.zerops.app/"],
    ],
  ]);
});

// witness: packages/client-runtime/src/zerops/changeSites.ts | known: named(run) → known: undefined
it("ZV-ONENAME: A change's Preview calls a service as its Draft's copy called it, and once that copy is gone as its Mate's main does; breaks: the page a person tried as Shop is app the moment they accept it", () => {
  const pagesOf = (name: string) =>
    ({
      pages: { state: "described", name, pages: [{ key: "home", purpose: "app", path: "/" }] },
      pagesAt: { commit: "a".repeat(40) },
    }) as const;
  const preview = (all: ReadonlyArray<HqRun>) => {
    const links = changeCardLinks(
      { ...change, state: "open", open: offering("preview") },
      all,
      NO_ADDRESS_COMING,
      NO_ORDER,
    );
    return links.kind === "none" ? [] : links.parts.map((part) => part.name);
  };
  const said = runs.map((run) =>
    run.part !== "webstage" || run.slot === "preview"
      ? run
      : { ...run, ...pagesOf(run.slot === "dev" ? "Shop" : "Store") },
  );
  expect(preview(said)).toEqual(["api", "Shop"]);
  expect(preview(said.filter((run) => run.slot !== "dev"))).toEqual(["api", "Store"]);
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
      NO_ORDER,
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

// witness: packages/client-runtime/src/zerops/changeSites.ts | ? { words: CHANGE_SITES_WORDS.starting } → ? { words: CHANGE_SITES_WORDS.building }
it("ZV-COPYSTARTS: A Draft's dev copy whose dev server starts reads Starting, with nothing to open yet, while a change's Preview that is built reads Building; breaks: a Draft that only slept reads as if Zerops built it again", () => {
  const part = (slot: "dev" | "preview", more: Partial<HqRun>) =>
    decodeRun({
      slot,
      repo: "app",
      part: "webstage",
      role: "changed",
      change: 15,
      commit: null,
      state: "building",
      ...more,
    });
  const drawn = (slot: "dev" | "preview", run: HqRun) => {
    const links = changeCardLinks(
      { ...change, state: "open", open: openOf(slot, [run]) },
      [run],
      NO_ADDRESS_COMING,
      NO_ORDER,
    );
    return links.kind === "none"
      ? "none"
      : links.parts.map(({ mark, words, address }) => [mark, words, address]);
  };
  expect([
    drawn("dev", part("dev", { host: "webpool-3", branch: "change-15" })),
    drawn("preview", part("preview", { host: "webc15" })),
  ]).toEqual([[["busy", "Starting", undefined]], [["busy", "Building", undefined]]]);
});

// witness: packages/client-runtime/src/zerops/changeSites.ts | run.slot !== "main" && bare.mark === "stopped" → run.host.includes("-") && bare.mark === "stopped"
it("ZV-STANDALONE: A Draft whose code runs on a dev server outside the pool reads Stopped with Start when that server stopped, also while its Preview builds, as a pool copy and a Preview do: the Mate starts it on that press; breaks: the person reads Stopped with nothing to press", () => {
  const drawn = (slot: "dev" | "preview", host: string, building = false) => {
    const run = { ...withoutAddress(devCopy), slot, host, part: "appstage" };
    const links = changeCardLinks(
      {
        ...change,
        state: "open",
        open: quietOpen(slot, [run]),
        ...(building ? { previewBuild: acceptingPreviewBuild } : {}),
      },
      [run],
      NO_ADDRESS_COMING,
      NO_ORDER,
    );
    return links.kind === "none"
      ? "none"
      : [links.place, links.parts.map(({ mark, words, start }) => [mark, words, start])];
  };
  const wake = [["stopped", "Stopped", { appId: change.appId, number: change.number }]];
  expect([
    drawn("dev", "appdev"),
    drawn("dev", "appdev", true),
    drawn("dev", "pool-2"),
    drawn("preview", "appc15"),
  ]).toEqual([
    ["draft", wake],
    ["draft", wake],
    ["draft", wake],
    ["preview", wake],
  ]);
});

// witness: packages/client-runtime/src/zerops/changeSites.ts | return kept.get(tile.name) ?? → return
it("ZV-BUILDOPENS: While a Draft's Accept builds its Preview, each part whose Draft copy still serves keeps opening that copy, as a Draft, and a browser opened on it stays there; a part with nothing serving builds; breaks: the card's tiles go pale with nothing to open while the Draft still runs (Karel 2026-12-20)", () => {
  const open = "open" as const;
  const accepting = { state: open, open: offering("dev"), previewBuild: acceptingPreviewBuild };
  expect(cardLinks(accepting)).toEqual([
    "building",
    "draft",
    [
      ["api", false, "running", "apistage-a001-3000.prg1.zerops.app"],
      ["app", true, "busy", undefined],
      ["web", true, "asleep", "webpool-a001-4003.prg1.zerops.app"],
    ],
  ]);
  expect(followed(accepting, "webstage")).toBe("webpool-a001-4003.prg1.zerops.app");
});
