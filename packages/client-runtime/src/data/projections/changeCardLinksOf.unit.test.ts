import type { HqChange, HqRun } from "@t3tools/shared/hqChanges";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { automaticChangeRecords } from "../../zerops/__fixtures__/changeNotices.ts";
import { liveZerops, ORG, zeropsVersion } from "../__fixtures__/account.ts";
import { seedHqNavigation } from "../__fixtures__/hqNavigation.ts";
import { hqAppDetailScope } from "../families/hqAppDetail.ts";
import { routingsScope, type PublicRoutingValue } from "../families/publicRouting.ts";
import type { ScopeKey } from "../model.ts";
import type { Row } from "../reducer.ts";
import { makeAccountStore } from "../store.ts";
import { changeCardLinksOf } from "./work/index.ts";

const WREN = "wren";
const record = automaticChangeRecords.merged;
const [repo] = record.repos;

/** A scope read whole with these rows, and live. */
function baseline(
  store: ReturnType<typeof makeAccountStore>,
  scope: ScopeKey,
  via: "hq-stream" | "zerops-realtime",
  rows: ReadonlyArray<Row>,
) {
  for (const event of [
    { kind: "demand", demanded: true },
    { kind: "attempt" },
    { kind: "handshake" },
  ] as const)
    store.dispatch({ kind: "stream", key: scope, event, now: 0 });
  store.dispatch({ kind: "baseline-begin", scope, generation: 1 });
  store.dispatch({
    kind: "baseline-commit",
    scope,
    generation: 1,
    via,
    members: rows.map(({ id }) => id),
    rows,
  });
  store.dispatch({ kind: "stream", key: scope, event: { kind: "baseline-committed" }, now: 0 });
}

/** Its preview of `name`, built and running, with no address zcp reports. */
const running = (name: string, state: HqRun["state"] = "running"): HqRun => ({
  slot: "preview",
  repo: repo?.repo ?? "",
  part: `${name}stage`,
  host: `${name}stage`,
  change: record.number,
  commit: null,
  state,
});
/** Its site's server was started by hand, which zcp cannot tell of. */
const previewRuns = [running("app"), running("site", "unknown"), running("web"), running("worker")];
/** The change accepted, HQ offering its preview, whose runs have no address zcp reports. */
const accepted = {
  ...record,
  appId: "shop",
  mateProjectId: WREN,
  state: "open",
  open: {
    slot: "preview",
    address: "",
    state: "running",
    runs: previewRuns.map(({ repo: name, part, host }) => ({
      repo: name,
      part,
      host,
      change: record.number,
    })),
  },
} as const;

/** An own domain of the shop, routed live to `service`, its certificate active. */
const ownDomain = (domainName: string, service: string): PublicRoutingValue => ({
  projectId: WREN,
  isEditable: true,
  sslEnabled: true,
  domains: [{ domainName, dnsCheckStatus: "OK", sslStatus: "ACTIVE" }],
  locations: [{ path: "/", port: 3000, serviceStackId: service }],
});

/** The card's links of `change` in the shop, whose Wren reports `runs`. */
function linksOf(
  store: ReturnType<typeof makeAccountStore>,
  registry: ReturnType<typeof AtomRegistry.make>,
  change: HqChange,
  runs: ReadonlyArray<HqRun>,
) {
  seedHqNavigation(store, ORG, {
    structure: {
      apps: [],
      ungrouped: [{ projectId: WREN, name: "Wren", mate: { face: "", runs: { at: "", runs } } }],
    },
  });
  baseline(store, hqAppDetailScope(ORG, "shop"), "hq-stream", [
    {
      family: "hqAppDetail",
      id: "shop/changes",
      revision: { kind: "hq", incarnation: "i", revision: 1 },
      value: { kind: "changes", value: [change], unread: 0 },
    },
  ]);
  return registry.get(
    store.data.project(changeCardLinksOf, {
      orgId: ORG,
      appId: "shop",
      mateProjectId: WREN,
      number: record.number,
    }),
  );
}

// witness: packages/client-runtime/src/data/projections/work/index.ts | if (isMergedChange(change)) { → if (!isMergedChange(change)) {
it("PJ-MERGEDLINKS: A merged change's card reads its Mate's main from the runs report: main's own preview once it runs the merge, its own copy while main still builds; breaks: a merged card has nothing to open", () => {
  const run = (slot: "main" | "preview", extra: Partial<HqRun>): HqRun => ({
    slot,
    repo: repo?.repo ?? "",
    part: "webstage",
    host: slot === "main" ? "webstage" : "webc15",
    commit: null,
    state: "running",
    address: `https://${slot}-a001.prg1.zerops.app`,
    ...extra,
  });
  const merge = "d".repeat(40);
  const merged = {
    ...record,
    appId: "shop",
    mateProjectId: WREN,
    open: null,
    repos: record.repos.map((each) => ({ ...each, mergedSha: merge, landedHead: each.head })),
  };
  const seen = (main: Partial<HqRun>) => {
    const registry = AtomRegistry.make();
    const links = linksOf(makeAccountStore(registry), registry, merged, [
      run("preview", { change: record.number }),
      run("main", main),
    ]);
    registry.dispose();
    return links?.kind !== "copy"
      ? links?.kind
      : [links.place, links.main, links.parts.map((part) => part.address?.host)];
  };
  expect([seen({ commit: merge }), seen({ state: "building" })]).toEqual([
    ["main", undefined, ["main-a001.prg1.zerops.app"]],
    ["preview", "building", ["preview-a001.prg1.zerops.app"]],
  ]);
});

// witness: packages/client-runtime/src/data/projections/work/index.ts | return door?.open === true ? door.url : undefined; → return undefined;
it("PJ-PARTDOOR: A change's part zcp reports no address of opens at its service's own public address where its project serves one, whether zcp says it runs or cannot tell; it says it has no public address yet only while that address serves nothing yet, and one with no door says it runs; breaks: a site that is up, its server started by hand or on the person's own domain, reads as a dead name nobody can open", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const web = { ports: [{ port: 3000, scheme: "http" }] };
  const holds = (source: string) => ({
    status: "ACTIVE" as const,
    activeAppVersion: { id: "v1", source },
  });
  for (const input of liveZerops({
    running: [],
    projects: [{ id: WREN, publicZone: "a001.prg1-zerops.zone", zeropsSubdomainHost: "a001" }],
    services: [
      { id: "appstage", projectId: WREN, subdomainAccess: true, ...web },
      { id: "sitestage", projectId: WREN, subdomainAccess: false, ...web, ...holds("NONE") },
      { id: "webstage", projectId: WREN, subdomainAccess: false, ...web, ...holds("GIT") },
      { id: "workerstage", projectId: WREN },
    ],
  }))
    store.dispatch(input);
  baseline(store, routingsScope(ORG), "zerops-realtime", [
    {
      family: "publicRouting",
      id: "r1",
      value: ownDomain("shop.example.com", "webstage"),
      revision: zeropsVersion(1),
    },
    {
      family: "publicRouting",
      id: "r2",
      value: ownDomain("site.example.com", "sitestage"),
      revision: zeropsVersion(1),
    },
  ]);
  const links = linksOf(store, registry, accepted, previewRuns);
  expect(
    (links === undefined || links.kind === "none" ? [] : links.parts).map((part) => [
      part.key,
      part.address?.host ?? part.words,
    ]),
  ).toEqual([
    ["appstage", "No public address yet"],
    ["sitestage", "site.example.com"],
    ["webstage", "shop.example.com"],
    ["workerstage", "Running"],
  ]);
  registry.dispose();
});
