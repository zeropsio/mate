import type { HqOperation } from "@t3tools/client-runtime/zerops/hq";
import {
  appAddresses,
  mateAddressSites,
  type MateAddressFacts,
  type AppAddressesInput,
  type GroupFlowAddress,
  type GroupFlowStop,
} from "@t3tools/client-runtime/zerops";
import {
  classicDevRead,
  knownCopies,
  pooledDraftRead,
  previewStageRead,
  runtimeRead,
} from "@t3tools/client-runtime/zerops/__fixtures__/addressFacts";
import { poolPairsOf } from "@t3tools/client-runtime/zerops/serviceMap";
import {
  sitesDraftLiterals,
  standingLiterals,
  sitesStandingLiterals as L,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import type { HqPreview } from "@t3tools/shared/hqChanges";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";

import {
  sidebarStageActive,
  sidebarStageChange,
  sidebarStageJobs,
  sidebarStagePreviousChange,
} from "../../design/sidebar-stage.fixtures.ts";

import { changeWorkKey } from "@t3tools/shared/hqWork";
import { expect, it } from "vite-plus/test";
import { drawnChip, stageMenu, stageStopChip } from "./SidebarProductionChip.logic.ts";
import {
  applicationSetupOf,
  projectSitesStatus,
  productionShortcut,
  stageMergeDeploys,
} from "./SidebarProjectSites.logic.ts";

// The application's Work rows, which name the Stage's changes.
const workRows = new Map(
  [sidebarStageChange, sidebarStagePreviousChange].map((change) => [
    changeWorkKey(change.repo, change.number),
    { title: change.title, state: "merged" },
  ]),
);

const AT = "2026-11-23T10:00:00.000Z";
const { value: lease } = pooledDraftRead;
const previewRoute = previewStageRead.route;
const previewPairs = poolPairsOf(knownCopies({ services: previewStageRead.snapshots }));
const production = runtimeRead.production;
const productionRoute = production.routes[0]!;
const productionServices = { [production.project.id]: [production.runtime] };
const operation = (kind: string, more: Partial<HqOperation> = {}): HqOperation => ({
  id: "op-1",
  kind,
  phase: "accepted",
  at: AT,
  acceptedAt: AT,
  ...more,
});
function readMate(mate: MateAddressFacts) {
  return mateAddressSites({
    ...mate,
    copies: mate.copies ?? knownCopies({ leases: mate.leases ?? [] }),
  });
}

const lapsed = { step: "grants", code: "token_expired", at: AT, origin: "zerops" };

/** A served `*.zerops.app`-style address as the `applicationPlaces` rule lists it. */
function liveAddress(service: string, url: string): GroupFlowAddress {
  return {
    service,
    url,
    host: url.replace(/^https?:\/\//u, ""),
    ownDomain: false,
    state: "live",
  };
}

// witness: apps/web/src/components/zerops/SidebarProjectSites.logic.ts | return standing === "going" || standing === "waiting"; → return standing === "going";
it("MN431: A project's menu row says Setting up while HQ's frame shows its application adding a stage or a production or setting up a deploy key, open or waiting on its maker, and says nothing of it once it failed, of Put it live, or of none; breaks: a second device's menu shows no stage being added", () => {
  const cases: ReadonlyArray<readonly [HqOperation | undefined, string | undefined]> = [
    [operation("environment"), "An environment is being set up"],
    [
      operation("environment", { failure: lapsed, continueBy: "u-1" }),
      "An environment is being set up",
    ],
    [operation("deploy_key", { phase: "key_requested" }), "Its deploy key is being set up"],
    [operation("environment", { failure: { ...lapsed, code: "projectLimitReached" } }), undefined],
    [operation("put_live"), undefined],
    [operation("app_deletion"), undefined],
    [undefined, undefined],
  ];
  for (const [shown, sentence] of cases) {
    const status = projectSitesStatus({
      prodChip: undefined,
      stageChip: undefined,
      line: undefined,
      landing: undefined,
      setup: applicationSetupOf(shown),
    });
    expect(status?.sentence, JSON.stringify(shown)).toBe(sentence);
    if (sentence !== undefined) expect(status?.word).toBe("Setting up");
  }
});

// witness: apps/web/src/components/zerops/SidebarProjectSites.logic.ts |   return input.releasing === true && status?.tone === "busy" && status.section === PRODUCTION →   return false && status?.tone === "busy" && status.section === PRODUCTION
it("MN476: A project's menu row says nothing of Production deploying while HQ's Put it live of the project runs, and says it otherwise; breaks: the row grows a Deploying tag while the release says itself in the pill and on the Board", () => {
  const deploying = {
    prodChip: undefined,
    stageChip: undefined,
    line: {
      production: { projectId: "prod", chip: undefined, coming: undefined, building: true },
      stages: [],
    },
    landing: undefined,
  };
  expect({
    releasing: projectSitesStatus({ ...deploying, releasing: true })?.word,
    otherwise: projectSitesStatus(deploying)?.word,
  }).toEqual({ releasing: undefined, otherwise: "Deploying" });
});

const stageAlreadyServing = {
  prodChip: undefined,
  stageChip: undefined,
  line: {
    production: undefined,
    stages: [{ projectId: "qa", name: "QA", coming: undefined, serves: true, building: false }],
  },
  landing: undefined,
};

// witness: apps/web/src/components/zerops/SidebarProjectSites.logic.ts | busy ??= status("busy", "Deploying on Stage", words.line, section); → if (state.kind === "waiting") busy ??= status("busy", "Deploying on Stage", words.line, section);
it("MN454: Sites shows a busy Stage tag when another merged change deploys to an already serving Stage", () => {
  const { building } = sidebarStageJobs;
  const queued = { ...building, state: "queued" } as const;
  for (const job of [queued, building]) {
    const mergeDeploys = stageMergeDeploys([{ name: "QA", deploys: [job] }]);
    const view = projectSitesStatus({ ...stageAlreadyServing, mergeDeploys });
    expect(view).toMatchObject({ tone: "busy", dot: "spinner", section: "stage:qa" });
    expect(view?.sentence).toContain(sidebarStageChange.title);
  }
  const completed = stageMergeDeploys([{ name: "QA", deploys: [{ ...building, state: "live" }] }]);
  expect(projectSitesStatus({ ...stageAlreadyServing, mergeDeploys: completed })).toBeUndefined();
  const setup = stageMergeDeploys([
    { name: "QA", deploys: [{ ...building, cause: "env_added", change: null }] },
  ]);
  expect(projectSitesStatus({ ...stageAlreadyServing, mergeDeploys: setup })).toBeUndefined();
});

// witness: apps/web/src/components/zerops/SidebarProjectSites.logic.ts | if (state.kind === "failed") return status("amber", words.title, words.line, section); → if (state.kind === "failed") return status("amber", words.title, words.title, section);
it("MN455: Sites shows which merged change a Stage did not take, with HQ's reason, while the previous version serves", () => {
  const { building, failed } = sidebarStageJobs;
  const mergeDeploys = stageMergeDeploys([
    { name: "Stage", deploys: [building] },
    { name: "QA", deploys: [failed] },
  ]);
  // A merge HQ named no change for (main moved on GitHub) says nothing.
  expect(
    projectSitesStatus({
      ...stageAlreadyServing,
      mergeDeploys: stageMergeDeploys([{ name: "QA", deploys: [{ ...failed, change: null }] }]),
    }),
  ).toBeUndefined();
  const view = projectSitesStatus({ ...stageAlreadyServing, mergeDeploys });
  expect(view).toMatchObject({ tone: "amber", dot: "attention", section: "stage:qa" });
  expect(view?.word).toContain(sidebarStageChange.title);
  expect(view?.sentence).toContain(failed.reason);
});

// witness: apps/web/src/components/zerops/SidebarProductionChip.logic.ts | merged: input.merged, → merged: undefined,
it("MN358: A failed Stage names the active change Sites shows or the one service its address reaches", () => {
  const merged = [sidebarStageChange, sidebarStagePreviousChange];
  const stop = {
    id: "sprig-stage",
    name: "Stage",
    state: "failed",
    source: "main",
    version: sidebarStageActive.version,
    addresses: [liveAddress("web", "https://sprig-stage.example.test")],
  } as const satisfies GroupFlowStop;
  const menu = (stageStop: GroupFlowStop, changes = merged) =>
    stageMenu({
      stages: [
        {
          projectId: stageStop.id,
          name: stageStop.name,
          stop: stageStop,
          chip: drawnChip(
            stageStopChip({
              stop: stageStop,
              serving: { kind: "serving" },
              releases: { kind: "answered", failure: undefined },
            }),
          ),
          down: [],
          routes: [],
        },
      ],
      creating: [],
      merged: changes,
      workRows,
      nowMs: Date.parse(AT),
    }).stops[0];
  const still = `${sidebarStagePreviousChange.title} is still serving.`;
  expect(menu(stop)?.note).toBe(`The last deploy failed. ${still}`);
  expect(menu(stop)?.fix?.ask).toContain(still);
  expect(menu(stop, [sidebarStageChange])?.note).toBe(
    "The last deploy failed. web is still serving.",
  );
  const second = liveAddress("api", "https://api.sprig-stage.example.test");
  expect(
    menu({ ...stop, addresses: [...stop.addresses, second] }, [sidebarStageChange])?.note,
  ).toBe("The last deploy failed. The previous version is still serving.");
});

// witness: packages/client-runtime/src/zerops/appAddresses.ts | const drafts = (yourApp?.history ?? []).filter((change) => isMateDraft(change, projectId)); → const drafts = yourApp?.history ?? [];
it("MN114: Sites keeps a pool workspace address only for a Draft HQ shows; breaks: an unrelated pool address appears in the site's list.", () => {
  const mate = {
    projectId: previewStageRead.project.id,
    routes: [previewRoute],
    hostnames: previewStageRead.snapshots.map(({ hostname }) => hostname),
    controlPlane: undefined,
    pools: [lease.pool],
    poolPairs: previewPairs,
    leases: [lease],
    repositories: [{ ...sitesDraftLiterals.repo, url: lease.repo! }],
    yourApp: {
      preview: undefined,
      changes: undefined,
      history: [
        { ...sitesDraftLiterals.change, branch: lease.branch, mateProjectId: "another-mate" },
      ],
    },
  };
  expect(readMate(mate).sites.map((row) => [row.service, row.url])).toEqual([
    [previewRoute.service, previewRoute.url],
  ]);
});

// witness: packages/client-runtime/src/zerops/appAddresses.ts | const stage = part.preview; → const stage = part.pooled ? part.preview : undefined;
it("MN135: Sites lists a Mate's paired build as Preview on its own address; breaks: the Draft and Preview addresses trade roles", () => {
  const dev = classicDevRead.routes[0]!;
  const preview = { ...previewRoute, service: "webstage" };
  const mate = {
    projectId: classicDevRead.project.id,
    routes: [dev, preview],
    hostnames: [dev.service, preview.service],
    controlPlane: undefined,
    pools: [],
    poolPairs: [],
    leases: [],
  };
  expect(readMate(mate).sites.map((row) => [row.service, row.kind])).toEqual([
    [preview.service, "preview"],
  ]);
});

// witness: packages/client-runtime/src/zerops/appAddresses.ts | answer.part === stage.service → answer.part === part.devService
it("MN185: Sites shows the HQ version of each Preview on its own stage only; breaks: a stage's version is lost when its workspace and stage have different names.", () => {
  const { sites } = readMate({
    projectId: previewStageRead.project.id,
    routes: [
      { service: "apistage", url: "https://api.example", host: "api.example", port: 443 },
      previewRoute,
    ],
    hostnames: [
      "apipool",
      "apistage",
      ...previewStageRead.snapshots.map(({ hostname }) => hostname),
    ],
    controlPlane: undefined,
    pools: ["apipool", lease.pool],
    poolPairs: [{ pool: "apipool", stages: [{ hostname: "apistage" }] }, ...previewPairs],
    leases: [],
    yourApp: {
      preview: [
        { ...standingLiterals.previewVersion, part: previewStageRead.placement.part },
        { ...standingLiterals.previewUnpassed, part: "apistage" },
      ],
      changes: [],
      history: undefined,
    },
  });
  expect(
    sites.map((row) => [
      row.service,
      row.kind,
      row.kind === "preview" && row.standing.kind === "version"
        ? row.standing.has?.version
        : undefined,
    ]),
  ).toEqual([
    ["apistage", "preview", undefined],
    [previewRoute.service, "preview", standingLiterals.previewVersion.version],
  ]);
});

const route = (service: string, host: string) => ({
  service,
  host,
  url: `https://${host}`,
  port: 443,
});

// witness: apps/web/src/components/zerops/SidebarProjectSites.logic.ts | address.place === "production" && offered(address) → address.place === "production"
it("MN459: The Sites globe has a direct shortcut only for a single offered Production address", () => {
  const place = {
    role: "production",
    projectId: production.project.id,
    name: undefined,
    addresses: production.routes,
    versionKey: undefined,
  } as const;
  const addresses = (
    place: AppAddressesInput["places"][number],
    services: AppAddressesInput["services"] = productionServices,
  ) => appAddresses({ places: [place], mates: [], services, formatMoment: () => undefined });
  expect(productionShortcut(addresses(place))?.url).toBe(productionRoute.url);
  for (const status of ["STOPPED", "READY_TO_DEPLOY"]) {
    const services = { [place.projectId]: [{ ...production.runtime, status }] };
    expect(productionShortcut(addresses(place, services))).toBeUndefined();
  }
  expect(
    productionShortcut(
      addresses({
        ...place,
        addresses: [...place.addresses, route("api", "api.sprig.example")],
      }),
    ),
  ).toBeUndefined();
});

const draftRepo = {
  ...sitesDraftLiterals.repo,
  name: previewStageRead.placement.repo,
  url: lease.repo!,
};
const mate: MateAddressFacts = {
  projectId: previewStageRead.project.id,
  routes: [previewRoute, route("mail", "mail.sprig.example")],
  hostnames: [...previewStageRead.snapshots.map(({ hostname }) => hostname), "mail"],
  controlPlane: undefined,
  pools: [lease.pool],
  poolPairs: previewPairs,
  leases: [lease],
  repositories: [draftRepo],
};

function rows(
  answer: {
    readonly preview?: HqPreview;
    readonly change: HqNavigationChange;
    readonly related?: ReadonlyArray<HqNavigationChange>;
  },
  withMate: Partial<MateAddressFacts> = {},
) {
  const prepared = readMate({
    ...mate,
    ...withMate,
    yourApp: {
      preview: answer.preview === undefined ? undefined : [answer.preview],
      changes: [answer.change, ...(answer.related ?? [])],
      history: [{ ...sitesDraftLiterals.change, repo: draftRepo.name, branch: lease.branch }],
    },
  });
  const services = prepared.sites;
  const preview = services.find((service) => service.kind === "preview");
  return { services, preview: preview?.kind === "preview" ? preview : undefined };
}

// witness: packages/client-runtime/src/zerops/appAddresses.ts | const draftUrl = url ?? reported?.[0]?.url; → const draftUrl = routes === undefined ? undefined : (url ?? reported?.[0]?.url);
it("MN279: Sites shows a running address matched to an open Draft while the platform routes are still being read", () => {
  const pendingRoutes = rows(L.version, { routes: undefined });
  expect(pendingRoutes.services).toMatchObject([{ kind: "draft", url: lease.devServers![0]!.url }]);
  expect(rows(L.version, { routes: undefined, leases: [] }).services).toEqual([]);
});

// witness: packages/client-runtime/src/zerops/yourAppHas.ts | ? "merged" → ? "dropped"
it("MN191: Sites distinguishes an unmerged, merged and dropped change on the Preview; breaks: a dropped change on the Preview reads as merged", () => {
  const { preview, services } = rows(L.version);
  expect(preview).toMatchObject({
    kind: "preview",
    service: "web",
    url: previewRoute.url,
    standing: {
      kind: "version",
      has: {
        version: L.version.preview.version,
        title: L.version.change.acceptedVersion.title,
        change: { disposition: "not-merged", earlierVersions: true, mainMoved: false },
      },
    },
  });
  expect(services.map(({ kind }) => kind).toSorted()).toEqual(["draft", "preview"]);

  const merged = rows({ ...L.version, change: { ...L.version.change, state: "merged" } });
  expect(merged.preview?.standing).toMatchObject({ has: { change: { disposition: "merged" } } });
  const dropped = rows({ ...L.version, change: { ...L.version.change, state: "closed" } });
  expect(dropped.preview?.standing).toMatchObject({ has: { change: { disposition: "dropped" } } });
});

// witness: packages/client-runtime/src/zerops/yourAppHas.ts | return { standing: { kind: preview?.kind ?? "unknown" } }; → return { standing: { kind: preview?.kind === "birth" ? "unknown" : (preview?.kind ?? "unknown") } };
it("MN192: A Mate's first Preview build has its own place standing; breaks: a Mate's first Preview build reads as an unknown Preview", () => {
  expect(rows(L.birth).preview?.standing).toEqual({ kind: "birth" });
});

// witness: packages/client-runtime/src/zerops/yourAppHas.ts | return { standing: { kind: "work", title: change?.title } }; → return { standing: { kind: "work", title: change?.acceptedVersion?.title } };
it("MN193: Sites names the change running on a work Preview for its author and a colleague without an Accepted version; breaks: a colleague's Preview loses the draft title", () => {
  const cases = [L.work, L.workColleague];
  for (const answer of cases) {
    const { preview } = rows(answer);
    expect(preview?.standing).toEqual({ kind: "work", title: answer.change.title });
    expect(preview?.url).toBe(previewRoute.url);
    expect(preview?.observation).toMatchObject({
      kind: "work",
      repo: answer.change.repo,
      number: answer.change.number,
    });
  }
});

// witness: packages/client-runtime/src/zerops/yourAppHas.ts | part.appVersionId === activeVersionId → part.appVersionId !== activeVersionId
it("MN194: An unpassed Preview can show only the failure recorded for the active deploy of that part; breaks: the Preview shows a failure recorded for another deploy of that part", () => {
  const { change } = L.unpassed;
  const part = { ...change.previewBuild.parts[0]!, reason: "The address returned HTTP 503" };
  const failed = {
    ...L.unpassed,
    change: { ...change, previewBuild: { ...change.previewBuild, parts: [part] } },
  };
  const withVersion = (id: string) => ({
    activeVersions: new Map([[part.part, { id }]]),
  });
  const matched = rows(failed, withVersion(part.appVersionId)).preview;
  expect(matched?.standing).toEqual({ kind: "unpassed", failed: true, at: part.probe.at });
  const unmatched = rows(failed, withVersion("other-active-deploy")).preview;
  expect(unmatched?.standing).toEqual({ kind: "unpassed" });
  const stopped = rows(
    {
      preview: L.unpassed.preview,
      change: {
        ...L.building.change,
        previewBuild: { ...L.building.change.previewBuild, state: "stopped" },
      },
    },
    withVersion("other-active-deploy"),
  ).preview;
  expect(stopped?.standing).toEqual({ kind: "unpassed" });
});

// witness: packages/client-runtime/src/zerops/yourAppHas.ts | return { standing: { kind: preview?.kind ?? "unknown" } }; → return { standing: { kind: preview?.kind === "unknown" ? "birth" : (preview?.kind ?? "birth") } };
it("MN195: An unknown or absent Preview answer leaves an address with no standing detail; breaks: an unread Preview reads as a Mate's first build", () => {
  const expected = { kind: "unknown" };
  expect(rows(L.unknown).preview).toMatchObject({ url: previewRoute.url, standing: expected });
  const unread = rows({ change: L.unknown.change }).preview;
  expect(unread?.standing).toEqual(expected);
  expect(
    rows(L.version, {
      hostnames: ["dev", "mail"],
      routes: [],
      poolPairs: [],
    }).preview,
  ).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/appAddresses.ts | previewParts: mate.yourApp?.preview, → previewParts: undefined,
it("MN246: Sites keeps the Preview HQ names when the Mate has no local part pair yet", () => {
  const { preview } = rows(L.version, {
    hostnames: [L.version.preview.part],
    routes: [previewRoute],
    pools: [],
    poolPairs: [],
    leases: [],
  });
  expect(preview).toMatchObject({
    url: previewRoute.url,
    standing: { kind: "version", has: { version: L.version.preview.version } },
  });
});

// witness: packages/client-runtime/src/zerops/appAddresses.ts | if (stage === undefined || routes === undefined) continue; → if (stage === undefined || routes === undefined || (part.pooled && !mate.leases?.length)) continue;
it("MN196: Sites keeps the Preview when a Draft's pool lease is released", () => {
  const running = rows(L.version);
  expect(running.services.map(({ kind }) => kind).toSorted()).toEqual(["draft", "preview"]);
  const stopped = {
    ...lease,
    devServers: lease.devServers!.map((server) => ({ ...server, status: "stopped" })),
  };
  for (const leases of [[], undefined, [stopped]]) {
    const freed = rows(L.version, { leases });
    expect(freed.services.map(({ kind }) => kind)).toEqual(["preview"]);
    expect(freed.preview).toEqual(running.preview);
  }
});

// witness: packages/client-runtime/src/zerops/appAddresses.ts | unsaved.fileCount > 0 || unsaved.unpushedCommits > 0 → unsaved.fileCount > 0 && unsaved.unpushedCommits > 0
it("MN197: Unsaved files or unpushed commits keep the running Draft in Sites; breaks: a Draft holding only unpushed commits leaves Sites", () => {
  for (const unsaved of [
    { fileCount: 1, unpushedCommits: 0 },
    { fileCount: 0, unpushedCommits: 1 },
  ]) {
    const kept = rows(L.version, { leases: [{ ...lease, unsaved }] });
    expect(kept.services.find(({ kind }) => kind === "draft")).toMatchObject({
      kind: "draft",
      url: lease.devServers![0]!.url,
      unsaved: true,
    });
    expect(kept.preview).toEqual(rows(L.version).preview);
  }
});
