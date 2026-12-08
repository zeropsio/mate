import { expect, it } from "vite-plus/test";

import {
  placeState,
  projectPlaces,
  type PlaceAddress,
  type PlaceChange,
  type ProductionFacts,
  type ProjectPlacesInput,
  type StageFacts,
  type WorkPlaceFacts,
  waitingRelease,
} from "./projectPlaces.ts";

const address = (host: string, over: Partial<PlaceAddress> = {}): PlaceAddress => ({
  key: host,
  url: `https://${host}`,
  host,
  service: "storefront",
  ownDomain: !host.endsWith(".zerops.app"),
  up: "answers",
  ...over,
});

const lark = { projectId: "lark", name: "Lark" };
const moss = { projectId: "moss", name: "Moss" };
const wren = { projectId: "wren", name: "Wren" };
const hours: PlaceChange = {
  key: "c1",
  title: "Show opening hours",
  by: { kind: "mate", ...lark },
};
const finder: PlaceChange = { key: "c2", title: "Plant finder", by: { kind: "mate", ...lark } };

const production = (over: Partial<ProductionFacts> = {}): ProductionFacts => ({
  projectId: "prod",
  up: "answers",
  serves: "v0.4.1",
  addresses: [address("plantshop.example")],
  carried: [hours],
  ...over,
});

const stage = (over: Partial<StageFacts> = {}): StageFacts => ({
  key: "stage",
  name: "Stage",
  main: true,
  projectId: "stage",
  up: "answers",
  runs: "v0.4.1",
  addresses: [address("storefront-stage.zerops.app")],
  ...over,
});

const work = (over: Partial<WorkPlaceFacts> & Pick<WorkPlaceFacts, "key">): WorkPlaceFacts => ({
  stop: 1,
  own: true,
  mate: lark,
  number: undefined,
  title: over.key,
  up: "answers",
  addresses: [address(`${over.key}.zerops.app`)],
  ...over,
});

const input = (over: Partial<ProjectPlacesInput> = {}): ProjectPlacesInput => ({
  production: production(),
  stages: [stage()],
  release: { tag: "v0.4.2", count: 1 },
  waiting: [finder],
  works: [],
  ...over,
});

// witness: packages/client-runtime/src/zerops/work/projectPlaces.ts | work.addresses.length > 0 || → true ||
it("WSA104: The project's places list Live, the stage that follows main, any other stage, then the reader's own Drafts that have an address, In review before In progress, each stop's word once, and fold the other Mates' work, by Mate; breaks: a work with no address takes a row, or another Mate's Draft stands among the reader's own", () => {
  const places = projectPlaces(
    input({
      stages: [stage({ key: "qa", name: "Qa", main: false, runs: "release/4.13" }), stage()],
      works: [
        work({ key: "sort", number: 13 }),
        work({ key: "tips", number: 9, stop: 2 }),
        work({ key: "pots", number: 14 }),
        work({ key: "wrap", addresses: [] }),
        work({ key: "cart", number: 15, own: false, mate: moss }),
        work({ key: "stock", number: 8, own: false, mate: wren, stop: 2 }),
        work({ key: "bundle", number: 16, own: false, mate: wren }),
      ],
    }),
  );
  expect(places.rows.map(({ key, at, word }) => [key, at, word])).toEqual([
    ["live", "live", "Live"],
    ["stage:stage", "merged", "Merged"],
    ["stage:qa", "stage", "Qa"],
    ["work:tips", "review", expect.any(String)],
    ["work:sort", "progress", expect.any(String)],
    ["work:pots", "progress", ""],
  ]);
  expect(places.rows[4]?.word).not.toBe("");
  expect(places.others.mates).toEqual([moss, wren]);
  expect(places.others.rows.map(({ key }) => key)).toEqual([
    "work:cart",
    "work:stock",
    "work:bundle",
  ]);
});

// witness: packages/client-runtime/src/zerops/work/projectPlaces.ts | if (facts.up === "down") return "down"; → if (facts.up === "down" && facts.release === undefined) return "down";
it("WSA105: A place's row says one state, by precedence: down, then a release that failed, then a release going out, then stopped, then nothing deployed, else calm; breaks: a failed release reads Releasing, or a down Production reads calm while a release runs", () => {
  const cases = [
    [{ up: "down", release: "failed" }, "down"],
    [{ up: "down", release: "going" }, "down"],
    [{ up: "answers", release: "failed" }, "release-failed"],
    [{ up: "stopped", release: "failed" }, "release-failed"],
    [{ up: "answers", release: "going" }, "releasing"],
    [{ up: "stopped", release: "going" }, "releasing"],
    [{ up: "stopped" }, "stopped"],
    [{ up: "none" }, "nothing"],
    [{ up: "answers" }, "calm"],
  ] as const;
  for (const [facts, state] of cases) expect([facts, placeState(facts)]).toEqual([facts, state]);
});

// witness: packages/client-runtime/src/zerops/work/projectPlaces.ts | const serving = state !== "down" && → const serving = state === "calm" &&
it("WSA106: A failed release keeps Live answering with the version it still serves, and a release going out shows the coming version and its steps while the old version opens; breaks: Live goes red or closed though the old version serves", () => {
  const failed = projectPlaces(
    input({ production: production({ release: { kind: "failed", tag: "v0.4.2" } }) }),
  ).rows[0];
  expect(failed).toMatchObject({
    state: "release-failed",
    up: "answers",
    chip: { form: "version", text: "v0.4.1" },
    opens: { host: "plantshop.example" },
  });
  const going = projectPlaces(
    input({
      production: production({ release: { kind: "going", tag: "v0.4.2", done: 2, of: 3 } }),
    }),
  ).rows[0];
  expect(going).toMatchObject({
    state: "releasing",
    up: "coming",
    chip: { form: "next", text: "v0.4.2" },
    meter: { done: 2, of: 3 },
    opens: { host: "plantshop.example" },
  });
});

// witness: packages/client-runtime/src/zerops/work/projectPlaces.ts | domain: state === "calm" ? first?.host : undefined, → domain: state === "calm" && first?.ownDomain === true ? first.host : undefined,
it("WSA153: A calm place's row shows its first address, its own domain or else its zerops.app host, a stage's as production's; breaks: Stage's switched-on address is not on its row", () => {
  const rows = projectPlaces(
    input({
      production: production({ addresses: [address("storefront-prod.zerops.app")] }),
      stages: [stage({ addresses: [address("storefront-stage.zerops.app")] })],
    }),
  ).rows;
  expect(rows.slice(0, 2).map(({ key, domain }) => [key, domain])).toEqual([
    ["live", "storefront-prod.zerops.app"],
    ["stage:stage", "storefront-stage.zerops.app"],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/projectPlaces.ts | holds: offer === undefined ? [] : waiting, → holds: waiting,
it("WSA107: Merged wears the next release's tag with its count and opens the changes that wait; with nothing waiting it wears what it runs; breaks: the count of another release, or a chevron with nothing under it", () => {
  const offered = projectPlaces(input({ release: { tag: "v0.4.2", count: 3 } })).rows[1];
  expect(offered).toMatchObject({ chip: { form: "next", text: "v0.4.2", count: 3 } });
  expect(offered?.holds).toEqual([finder]);
  const inStep = projectPlaces(input({ release: undefined, stages: [stage({ runs: "v0.4.2" })] }))
    .rows[1];
  expect(inStep).toMatchObject({ chip: { form: "version", text: "v0.4.2", muted: true } });
  expect(inStep?.holds).toEqual([]);
});

// witness: packages/client-runtime/src/zerops/work/projectPlaces.ts | placeRows.every(({ state }) => state === "stopped") → placeRows.some(({ state }) => state === "stopped")
it("WSA108: Every stopped place opens nothing and offers its own start, a stopped Draft by its service, and a project whose places are all stopped reads as paused; breaks: a stopped stage offers no start or opens a site that does not run, or one running place leaves the project read as paused", () => {
  const paused = projectPlaces(
    input({
      production: production({ up: "stopped" }),
      stages: [stage({ up: "stopped" })],
      works: [work({ key: "sort", number: 13, up: "stopped", service: "appdev" })],
    }),
  );
  expect(paused.paused).toBe(true);
  expect(paused.rows.map(({ opens }) => opens)).toEqual([undefined, undefined, undefined]);
  expect(paused.rows.map(({ start }) => start)).toEqual([
    { kind: "project", projectId: "prod" },
    { kind: "project", projectId: "stage" },
    { kind: "service", projectId: "lark", service: "appdev" },
  ]);
  const stageOnly = projectPlaces(input({ stages: [stage({ up: "stopped" })] }));
  expect(stageOnly.paused).toBe(false);
  expect(stageOnly.rows.map(({ start }) => start)).toEqual([
    undefined,
    { kind: "project", projectId: "stage" },
  ]);
});

// witness: packages/client-runtime/src/zerops/work/projectPlaces.ts |     main.length === 0 && input.release !== undefined && input.release.count > 0 →     false && input.release !== undefined && input.release.count > 0
it("WSA132: With no stage that follows main, Merged still stands under Live as the stop alone, at no address, wearing the next release with its count and opening the changes that wait, and is absent while nothing waits; breaks: an application without Stage hides the merged changes waiting for release from its popover", () => {
  const alone = projectPlaces(input({ stages: [], release: { tag: "v0.1.7", count: 1 } })).rows;
  expect(alone.map(({ at }) => at)).toEqual(["live", "merged"]);
  expect(alone[1]).toMatchObject({
    up: "none",
    addresses: [],
    opens: undefined,
    chip: { form: "next", text: "v0.1.7", count: 1 },
  });
  expect(alone[1]?.holds).toEqual([finder]);
  const none = projectPlaces(input({ stages: [], release: undefined })).rows;
  expect(none.map(({ at }) => at)).toEqual(["live"]);
});

// witness: packages/client-runtime/src/zerops/work/projectPlaces.ts |   if (release === undefined || release.inFlight !== null || release.tag === null) return undefined; →   if (release === undefined || release.tag === null) return undefined;
it("WSA134: While a release is in flight, nothing waits for the next one: HQ's carries are that release's own; breaks: the popover lists the change going out as merged and waiting for the version after it", () => {
  const offer = { carries: ["web#21"], tag: "v0.1.8", inFlight: null };
  expect(waitingRelease(offer)).toEqual({ tag: "v0.1.8", carries: ["web#21"] });
  expect(waitingRelease({ ...offer, tag: "v0.1.9", inFlight: "v0.1.8" })).toBeUndefined();
  expect(waitingRelease({ ...offer, tag: null })).toBeUndefined();
});
