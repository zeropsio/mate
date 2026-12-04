import type { HqOperation } from "@t3tools/client-runtime/zerops/hq";
import {
  appAddresses,
  baseNoteWords,
  mateAddressSites,
  offered,
  type MateAddressFacts,
  type AppAddress,
  type AppAddressesInput,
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
  baseStandingLiterals,
  runVersionLiterals as R,
  sitesDraftLiterals,
  standingLiterals,
  sitesStandingLiterals as L,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import type { HqPreview } from "@t3tools/shared/hqChanges";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import { renderToStaticMarkup } from "react-dom/server";
import {
  sidebarStageActive,
  sidebarStageChange,
  sidebarStageJobs,
  sidebarStagePreviousChange,
} from "../../design/sidebar-stage.fixtures.ts";
import sites from "../../design/sites.flow.tsx";
import { stateElement } from "../../design/mount.tsx";
import { namedAddress } from "../../zerops/useAppAddresses";
import { expect, it } from "vite-plus/test";
import {
  drawnChip,
  outsideProductionMenu,
  stageMenu,
  stageStopChip,
  type ChipMenuStop,
} from "./SidebarProductionChip.logic.ts";
import {
  applicationSetupOf,
  mateAddressRows,
  mateSitesRows,
  projectSitesStatus,
  productionShortcut,
  sitesRows,
  stageMergeDeploys,
  type SitesMateFacts,
} from "./SidebarProjectSites.logic.ts";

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
type MateFacts = Omit<SitesMateFacts, "read"> &
  MateAddressFacts & {
    readonly versionRuns?: AppAddressesInput["mates"][number]["runs"];
  };

function readMate(mate: MateFacts) {
  const copies = knownCopies({ leases: mate.leases ?? [] });
  const result = mateAddressSites({ ...mate, copies: mate.copies ?? copies });
  return {
    ...mate,
    ...result,
    mine: mate.mine ?? false,
    read: {
      sites: result.sites,
      yourApp: mate.yourApp,
      routesRead: mate.routes !== undefined,
      runs: mate.versionRuns,
    },
    copies: mate.copies ?? copies,
    runs: mate.versionRuns,
    deployments: new Map(
      [...(mate.activeVersions ?? [])].flatMap(([service, version]) =>
        version.id === undefined ? [] : [[service, version.id] as const],
      ),
    ),
  };
}

const lapsed = { step: "grants", code: "token_expired", at: AT, origin: "zerops" };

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
  const changes = [sidebarStageChange];
  const queued = { ...building, state: "queued" } as const;
  for (const job of [queued, building]) {
    const mergeDeploys = stageMergeDeploys([{ name: "QA", deploys: [job] }]);
    const view = projectSitesStatus({ ...stageAlreadyServing, mergeDeploys, changes });
    expect(view).toMatchObject({ tone: "busy", dot: "spinner", section: "stage:qa" });
    expect(view?.sentence).toContain(sidebarStageChange.title);
  }
  const completed = stageMergeDeploys([{ name: "QA", deploys: [{ ...building, state: "live" }] }]);
  expect(
    projectSitesStatus({ ...stageAlreadyServing, mergeDeploys: completed, changes }),
  ).toBeUndefined();
  const setup = stageMergeDeploys([{ name: "QA", deploys: [{ ...building, cause: "env_added" }] }]);
  expect(
    projectSitesStatus({ ...stageAlreadyServing, mergeDeploys: setup, changes }),
  ).toBeUndefined();
});

// witness: apps/web/src/components/zerops/SidebarProjectSites.logic.ts | if (state.kind === "failed") return status("amber", words.title, words.line, section); → if (state.kind === "failed") return status("amber", words.title, words.title, section);
it("MN455: Sites shows which merged change a Stage did not take, with HQ's reason, while the previous version serves", () => {
  const { building, failed } = sidebarStageJobs;
  const mergeDeploys = stageMergeDeploys([
    { name: "Stage", deploys: [building] },
    { name: "QA", deploys: [failed] },
  ]);
  const input = { ...stageAlreadyServing, mergeDeploys, changes: [sidebarStageChange] };
  expect(projectSitesStatus({ ...input, changes: undefined })).toBeUndefined();
  const view = projectSitesStatus(input);
  expect(view).toMatchObject({ tone: "amber", dot: "attention", section: "stage:qa" });
  expect(view?.word).toContain(sidebarStageChange.title);
  expect(view?.sentence).toContain(failed.reason);
});

// witness: apps/web/src/components/zerops/SidebarProductionChip.logic.ts | const title = stageAddressVersion(version?.sha, input.merged).title; → const title = stageAddressVersion(undefined, input.merged).title;
it("MN358: A failed Stage names the active change Sites shows or the one service its address reaches", () => {
  const merged = [sidebarStageChange, sidebarStagePreviousChange];
  const stop = {
    id: "sprig-stage",
    name: "Stage",
    state: "failed",
    source: "main",
    version: sidebarStageActive.version,
    addresses: [{ service: "web", url: "https://sprig-stage.example.test" }],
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
      nowMs: Date.parse(AT),
    }).stops[0];
  const still = `${sidebarStagePreviousChange.title} is still serving.`;
  expect(menu(stop)?.note).toBe(`The last deploy failed. ${still}`);
  expect(menu(stop)?.fix?.ask).toContain(still);
  expect(menu(stop, [sidebarStageChange])?.note).toBe(
    "The last deploy failed. web is still serving.",
  );
  const second = { service: "api", url: "https://api.sprig-stage.example.test" };
  expect(
    menu({ ...stop, addresses: [...stop.addresses, second] }, [sidebarStageChange])?.note,
  ).toBe("The last deploy failed. The previous version is still serving.");
});

// witness: packages/client-runtime/src/zerops/appAddresses.ts | const drafts = (yourApp?.history ?? []).filter((change) => isMateDraft(change, projectId)); → const drafts = yourApp?.history ?? [];
it("MN114: Sites keeps a pool workspace address only for a Draft HQ shows; breaks: an unrelated pool address appears in the site's list.", () => {
  const mate = {
    projectId: previewStageRead.project.id,
    name: "Mate",
    owner: undefined,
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
  expect(mateSitesRows(readMate(mate)).map((row) => [row.service, row.url])).toEqual([
    [previewRoute.service, previewRoute.url],
  ]);
});

// witness: apps/web/src/components/zerops/SidebarProjectSites.logic.ts | if (kind !== "draft" && kind !== "crew" && kind !== "preview") return []; → if (kind !== "crew" && kind !== "preview") return [];
it("MN189: Both application Sites doors list and count the same Preview, open Draft and shared environment addresses; breaks: an open Draft's address is missing from All sites.", () => {
  const markup = renderToStaticMarkup(stateElement(sites, "all-sites-with-drafts"));
  const rows = [
    ...markup.matchAll(
      /<a\b[^>]*data-zerops-surface="sidebar-project-sites-link"[^>]*>(.*?)<\/a>/gsu,
    ),
  ];
  for (const host of [
    "preview.sprig.example",
    "draft-8.sprig.example",
    "draft-9.sprig.example",
    "draft-10.sprig.example",
    "stage.sprig.example",
  ]) {
    const row = rows.find(([html]) => html.includes(`href="https://${host}"`));
    expect(row?.[1]).toContain(host);
  }
  expect(rows).toHaveLength(5);
  const heading = markup.match(/<header\b[^>]*data-slot="section-header"[^>]*>.*?<\/header>/su);
  expect(heading?.[0]).toMatch(/>5\b/u);
});

// witness: apps/web/src/components/zerops/SidebarProjectSites.logic.ts | return sectionOrder.flatMap((place) => sections[place]); → return [...sections.production, ...sections.stage, ...sections.draft, ...sections.preview, ...sections.tools];
it("MN335: Sites shows every Draft before Preview, Stage and Production, with the reader's Mate first within each place", () => {
  const markup = renderToStaticMarkup(stateElement(sites, "D-all"));
  const hosts = [
    ...markup.matchAll(/<a\b[^>]*data-zerops-surface="sidebar-project-sites-link"[^>]*>/gu),
  ].map(([tag]) => tag.match(/href="https:\/\/([^"]+)"/u)?.[1]);
  expect(hosts).toEqual([
    "draft.sprig.example",
    "preview.sprig.example",
    "appstage-finch.sprig.example",
    "stage.sprig.example",
    "sprig.example",
  ]);
});

// witness: packages/client-runtime/src/zerops/appAddresses.ts | const stage = part.preview; → const stage = part.pooled ? part.preview : undefined;
it("MN135: Sites lists a Mate's paired build as Preview on its own address; breaks: the Draft and Preview addresses trade roles", () => {
  const dev = classicDevRead.routes[0]!;
  const preview = { ...previewRoute, service: "webstage" };
  const mate = {
    projectId: classicDevRead.project.id,
    name: "Abel",
    owner: undefined,
    routes: [dev, preview],
    hostnames: [dev.service, preview.service],
    controlPlane: undefined,
    pools: [],
    poolPairs: [],
    leases: [],
  };
  expect(mateSitesRows(readMate(mate)).map((row) => [row.service, row.kind])).toEqual([
    [preview.service, "preview"],
  ]);
});

// witness: apps/web/src/components/zerops/SidebarProjectSites.logic.ts | addressLine: primary?.address.line ?? input.placeVersions?.find(belongs)?.line, → addressLine: input.placeVersions?.find(belongs)?.line,
it("MN303: Production's Sites row keeps the active release's time and distinguishes an outside address", () => {
  const outside = outsideProductionMenu("https://outside.sprig.example");
  const live: ChipMenuStop = {
    name: "production",
    projectId: production.project.id,
    dot: "ok",
    word: "Running",
    tone: "muted",
    version: "v9.9.9",
    routes: production.routes,
    note: undefined,
    fix: undefined,
  };
  const rows = (stops: ReadonlyArray<ChipMenuStop>, places: AppAddressesInput["places"]) =>
    sitesRows({
      answering: true,
      production: { stops },
      productionUnread: false,
      stages: undefined,
      unreadStages: [],
      addresses: appAddresses({
        places,
        mates: [],
        services: productionServices,
        formatMoment: (at) => at?.slice(11, 16),
      }).map(namedAddress),
      mates: [],
    });
  expect(
    rows(
      [live],
      [
        {
          role: "production",
          projectId: live.projectId,
          name: undefined,
          release: "v1.4.0",
          at: AT,
          addresses: production.routes,
          versionKey: "v1.4.0",
        },
      ],
    )[0],
  ).toMatchObject({
    addressLine: ["Production", "v1.4.0", "10:00"],
    links: [{ url: productionRoute.url }],
  });
  expect(
    rows(outside.stops, [
      {
        role: "production",
        outside: true,
        projectId: undefined,
        name: undefined,
        addresses: [{ service: "site", url: "https://outside.sprig.example" }],
        versionKey: undefined,
      },
    ])[0],
  ).toMatchObject({
    addressLine: ["Production", "outside Mate"],
    links: [{ url: "https://outside.sprig.example" }],
  });
});

// witness: packages/client-runtime/src/zerops/appAddresses.ts | answer.part === stage.service → answer.part === part.devService
it("MN185: Sites shows the HQ version of each Preview on its own stage only; breaks: a stage's version is lost when its workspace and stage have different names.", () => {
  const sites = mateSitesRows(
    readMate({
      projectId: previewStageRead.project.id,
      name: "Mate",
      owner: undefined,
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
    }),
  );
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

// witness: apps/web/src/components/zerops/SidebarProjectSites.logic.ts | if (kind !== "draft" && kind !== "crew" && kind !== "preview") return []; → if (kind !== "draft" && kind !== "preview") return [];
it("MN333: Sites opens the same Draft and crew hosts offered by the shared address list", () => {
  const draft: AppAddress = {
    key: "draft-8.example",
    host: "draft-8.example",
    url: "https://draft-8.example",
    kind: "draft",
    place: "draft",
    tab: "Draft #8",
    line: ["Draft", "Sort the results", "#8", "temporary"],
    answers: "serves",
    versionKey: undefined,
  };
  const crew: AppAddress = {
    key: "appdev.example",
    host: "appdev.example",
    url: "https://appdev.example",
    kind: "crew",
    place: "draft",
    tab: "Draft · Rin",
    line: ["Draft", "Rin", "for #8"],
    answers: "serves",
    versionKey: undefined,
  };
  const addresses = [draft, crew];
  expect(mateAddressRows(addresses, []).map(({ url }) => url)).toEqual(
    addresses.filter(offered).map(({ url }) => url),
  );
});

// witness: apps/web/src/components/zerops/SidebarProjectSites.logic.ts | url: offered(address) ? address.url : undefined, → url: address.url,
it("MN334: Sites keeps a Preview row when the owner says it is empty or stopped and takes away its link", () => {
  const preview: AppAddress = {
    key: previewRoute.host,
    host: previewRoute.host,
    url: previewRoute.url,
    kind: "preview",
    place: "preview",
    tab: "Preview · Wren",
    line: ["Preview", "nothing accepted yet"],
    answers: "empty",
    versionKey: undefined,
  };
  for (const answers of ["serves", "empty", "stopped"] as const) {
    expect(mateAddressRows([{ ...preview, answers }], [])).toMatchObject([
      {
        kind: "preview",
        host: preview.host,
        tab: preview.tab,
        line: preview.line,
        url: answers === "serves" ? preview.url : undefined,
      },
    ]);
  }
});

const draftRepo = {
  ...sitesDraftLiterals.repo,
  name: previewStageRead.placement.repo,
  url: lease.repo!,
};
const mate: MateFacts = {
  projectId: previewStageRead.project.id,
  name: "Wren",
  owner: undefined,
  routes: [previewRoute, route("mail", "mail.sprig.example")],
  hostnames: [...previewStageRead.snapshots.map(({ hostname }) => hostname), "mail"],
  controlPlane: undefined,
  pools: [lease.pool],
  poolPairs: previewPairs,
  leases: [lease],
  repositories: [draftRepo],
};

const stop = (name: string, read: typeof runtimeRead.stage): ChipMenuStop => ({
  name,
  dot: "ok",
  tone: "muted",
  word: "Healthy",
  routes: read.routes,
  projectId: read.project.id,
  version: undefined,
  note: undefined,
  fix: undefined,
});

const application = {
  production: { stops: [stop("production", production)] },
  productionUnread: false,
  stages: { stops: [stop("stage", runtimeRead.stage)] },
  unreadStages: [],
  addresses: [],
};

function rows(
  answer: {
    readonly preview?: HqPreview;
    readonly change: HqNavigationChange;
    readonly related?: ReadonlyArray<HqNavigationChange>;
  },
  { viewerId, ...withMate }: Partial<MateFacts> & { readonly viewerId?: string } = {},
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
  const addresses = appAddresses({
    places: [],
    mates: [prepared],
    services: {},
    runVersions: prepared.runVersions,
    formatMoment: () => undefined,
  });
  const sections = sitesRows({ ...application, addresses, mates: [prepared], viewerId });
  const mateSections = sections.filter((section) => section.kind === "mate");
  const services = mateSections.flatMap((section) => section.services);
  const preview = services.find((service) => service.kind === "preview");
  return {
    sections,
    places: sections.map((section) => section.place),
    services,
    links: mateSections.some(({ links }) => links === undefined)
      ? undefined
      : mateSections.flatMap(({ links }) => links ?? []),
    preview: preview?.kind === "preview" ? preview.preview : undefined,
  };
}

// witness: packages/client-runtime/src/zerops/appAddresses.ts | const draftUrl = url ?? reported?.[0]?.url; → const draftUrl = routes === undefined ? undefined : (url ?? reported?.[0]?.url);
it("MN279: Sites shows a running address matched to an open Draft while the platform routes are still being read", () => {
  const pendingRoutes = rows(L.version, { routes: undefined, owner: "Dana" });
  expect(pendingRoutes.services).toMatchObject([{ kind: "draft", url: lease.devServers![0]!.url }]);
  expect(pendingRoutes.sections.filter(({ kind }) => kind === "mate")).toMatchObject([
    { place: "draft", manage: true },
  ]);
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
  const cases = [
    { answer: L.work, owner: undefined },
    { answer: L.workColleague, owner: "Dana" },
  ];
  for (const { answer, owner } of cases) {
    const { preview } = rows(answer, { owner });
    expect(preview?.standing).toEqual({ kind: "work", title: answer.change.title });
    expect(preview?.progress).toBeUndefined();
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
  expect(matched?.progress?.status.build).toMatchObject({
    kind: "failed",
    step: { part: part.part, phase: part.phase },
    reason: part.reason,
  });
  const unmatched = rows(failed, withVersion("other-active-deploy")).preview;
  expect(unmatched?.standing).toEqual({ kind: "unpassed" });
  expect(unmatched?.progress).toBeUndefined();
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
  expect(stopped?.progress?.status.build).toEqual({ kind: "stopped" });
});

// witness: packages/client-runtime/src/zerops/yourAppHas.ts | return { standing: { kind: preview?.kind ?? "unknown" } }; → return { standing: { kind: preview?.kind === "unknown" ? "birth" : (preview?.kind ?? "birth") } };
it("MN195: An unknown or absent Preview answer leaves an address with no standing detail; breaks: an unread Preview reads as a Mate's first build", () => {
  const expected = { kind: "unknown" };
  expect(rows(L.unknown).preview).toMatchObject({ url: previewRoute.url, standing: expected });
  const unread = rows({ change: L.unknown.change }).preview;
  expect(unread?.standing).toEqual(expected);
  expect(unread?.progress).toBeUndefined();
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

// witness: apps/web/src/components/zerops/SidebarProjectSites.logic.ts | if (input.answering && kind === "production" && addresses?.length === 0) return []; → if (input.answering && addresses?.length === 0) return [];
it("MN247: Sites keeps a declared Stage visible while its addresses are unread or empty", () => {
  const base = {
    answering: true,
    production: undefined,
    productionUnread: false,
    stages: undefined,
    unreadStages: ["Stage"],
    addresses: [],
    mates: [],
  };
  expect(sitesRows(base)).toMatchObject([{ kind: "place", title: "Stage", links: undefined }]);
  expect(
    sitesRows({
      ...base,
      stages: { stops: [{ ...stop("Stage", runtimeRead.stage), routes: [], empty: true }] },
    }),
  ).toMatchObject([{ kind: "place", title: "Stage", links: [] }]);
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
    expect(freed.places).toEqual(running.places.filter((place) => place !== "draft"));
    expect(freed.links).toEqual(running.links);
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

// witness: apps/web/src/components/zerops/SidebarProjectSites.logic.ts | for (const run of runs) { → for (const run of runs.filter(() => false)) {
it("MN198: Accepting a new version moves the Preview and leaves the Running version row; breaks: the Running version row leaves Sites once a new version is accepted", () => {
  const facts = { versionRuns: [R.running], runVersions: [R.change], viewerId: R.running.person };
  const before = rows(L.version, facts);
  const after = rows(L.next, facts);
  expect(before.services.map(({ kind }) => kind).toSorted()).toEqual([
    "draft",
    "preview",
    "running-version",
  ]);
  expect(before.services.find(({ kind }) => kind === "running-version")).toMatchObject({
    kind: "running-version",
    site: { addresses: [{ kind: "running", host: "colours.sprig.example" }] },
    stop: R.running.id,
  });
  const other = rows(L.next, { ...facts, viewerId: R.otherRun.person });
  expect(other.services.find(({ kind }) => kind === "running-version")).toMatchObject({
    kind: "running-version",
    site: { addresses: [{ kind: "running", host: "colours.sprig.example" }] },
    stop: null,
  });
  expect(after.preview?.standing).toMatchObject({
    has: { version: L.next.preview.version, title: L.next.change.acceptedVersion.title },
  });
  expect(after.services.filter(({ kind }) => kind !== "preview")).toEqual(
    before.services.filter(({ kind }) => kind !== "preview"),
  );
  expect(after.links).toEqual(before.links);
  expect(after.sections.filter(({ kind }) => kind === "place")).toEqual(
    before.sections.filter(({ kind }) => kind === "place"),
  );
});

// witness: apps/web/src/components/zerops/SidebarProjectSites.logic.ts | baseNoteWords(has.change.notes, → baseNoteWords([],
it("MN213: The Preview's version names its change's base and the accepted work excluded from it; breaks: the Sites row hides a change the Preview leaves out", () => {
  const { layout } = baseStandingLiterals;
  const titleOf = (number: number) => (number === layout.number ? layout.title : undefined);
  for (const [answer, kind] of [
    [L.builtOn, "built-on"],
    [L.without, "without"],
  ] as const) {
    const relations = [{ kind, numbers: [layout.number] }];
    const { preview } = rows(answer);
    expect(preview?.standing).toMatchObject({
      kind: "version",
      has: {
        version: answer.preview.version,
        change: { number: answer.change.number, notes: relations },
      },
      note: baseNoteWords(relations, titleOf),
    });
  }
  expect(rows(L.version).preview?.standing).not.toHaveProperty("note");
});

// witness: packages/client-runtime/src/zerops/yourAppHas.ts | (part) => part.part === preview.part && part.appVersionId === activeVersionId, → (part) => part.part === preview.part,
it("MN217: A work build draws progress while active and reports a failure at the Preview only when that address serves its failed attempt; breaks: another version's address is marked failed", () => {
  const running = rows(L.workBuilding).preview;
  expect(running?.progress).toMatchObject({
    title: L.workBuilding.change.title,
    status: {
      kind: "building",
      build: {
        step: { part: "web", phase: "deploy" },
        progress: { number: 2, total: 3 },
      },
    },
  });

  const { change } = L.workBuilding;
  const queued = rows({
    ...L.workBuilding,
    change: { ...change, previewBuild: { ...change.previewBuild, state: "queued", steps: [] } },
  }).preview;
  expect(queued?.progress?.status.build).toEqual({ kind: "waiting", reason: { kind: "queued" } });

  const part = L.workFailed.change.previewBuild.parts[0]!;
  const failed = rows(L.workFailed, {
    activeVersions: new Map([[part.part, { id: part.appVersionId }]]),
  }).preview;
  expect(failed?.standing).toMatchObject({ kind: "unpassed", failed: true });
  expect(failed?.progress?.status.kind).toBe("failed");
  const unrelated = rows(L.workFailed, {
    activeVersions: new Map([[part.part, { id: "another-version" }]]),
  }).preview;
  expect(unrelated?.standing).toEqual({ kind: "unpassed" });
  expect(unrelated?.progress).toBeUndefined();
});
