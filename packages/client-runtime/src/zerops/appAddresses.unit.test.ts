import { HqEnvironmentId, ProjectId } from "@t3tools/contracts";
import type { HqOpen, HqRun } from "@t3tools/shared/hqChanges";
import { changeWorkKey } from "@t3tools/shared/hqWork";
import { expect, it } from "vite-plus/test";

import {
  knownCopies,
  pooledDraftRead,
  previewStageRead,
  runtimeRead,
} from "./__fixtures__/addressFacts.ts";
import {
  appAddresses,
  appPlaceStops,
  mateAddressSites,
  type AppAddressesInput,
  type AppPlaceAddressRead,
} from "../data/projections/place/appAddresses.ts";
import { addressAt, addressAtUrl } from "./addressFirst.ts";
import { draftAddress } from "./draftAddress.ts";
import { groupFlow } from "./groupFlow.ts";
import { deployedVersion } from "./groupRows.ts";
import { PHASE_WORDS, PLACE_STOP } from "./phaseWords.ts";
import { isListed } from "./placeAddresses.ts";
import {
  changeRepoLiteral,
  navigationStandingLiteral,
  sitesDraftLiterals,
  standingLiterals,
} from "./standingLiterals.ts";
import { placeVersionLines } from "../data/projections/place/placeVersion.ts";

const at = "2026-12-01T08:03:00.000Z";
const formatMoment: AppAddressesInput["formatMoment"] = (at, prefix = "") =>
  at === undefined ? undefined : prefix + at.slice(11, 16);
const unreadServices = { services: {}, formatMoment };
const { stage: stageRead, production: productionRead } = runtimeRead;
const stageRoute = stageRead.routes[0]!;
const productionRoute = productionRead.routes[0]!;
/** A place's doors over its recorded routes: routed live, its service running its deploy, open. */
const servedDoors = (routes: ReadonlyArray<{ readonly service: string; readonly url: string }>) =>
  routes.map((route) => ({
    ...route,
    state: "live" as const,
    answers: "serves" as const,
    open: true,
  }));

const activeSha = "13d1c00000000000000000000000000000000000";
const incomingSha = "e112af0000000000000000000000000000000000";
const commitVersion = (sha: string) => ({
  ...deployedVersion(sha),
  sha,
});
const stageId = HqEnvironmentId.make("env-sprig-stage");
const stageEvidence: AppPlaceAddressRead["flow"] = {
  environments: [
    {
      id: stageId,
      target: { kind: "zerops", projectId: ProjectId.make(stageRead.project.id) },
    },
  ],
  merged: [
    {
      repos: [{ repo: "web", mergedSha: incomingSha }],
      number: 2,
      mergedAt: at,
      work: {
        key: changeWorkKey(2),
        title: "The next merge",
        state: "merged",
        stands: null,
      },
    },
    {
      repos: [{ repo: "web", mergedSha: activeSha }],
      number: 1,
      mergedAt: "2026-12-01T14:02:00.000Z",
      work: {
        key: changeWorkKey(1),
        title: "Show notes by tag",
        state: "merged",
        stands: null,
      },
    },
  ],
};

// witness: packages/client-runtime/src/zerops/groupFlow.ts | served: stop.state === "deploying" ? stop.activeWhileDeploying?.version : stop.version, → served: stop.version,
it("ZV446: A Stage building a new merge names the version its address still serves and uses its Zerops project for service evidence", () => {
  const building = groupFlow({
    groupId: "sprig",
    mates: [],
    pullRequests: [],
    merged: [],
    stops: [
      {
        id: stageId,
        name: "stage",
        tier: "stage",
        row: undefined,
        addresses: stageRead.routes.map((route) => ({
          ...route,
          serviceId: route.serviceId ?? route.service,
          ownDomain: false,
          state: "live" as const,
          answers: "serves" as const,
          open: true,
        })),
        deployment: {
          state: "known",
          value: {
            kind: "deploying",
            version: commitVersion(incomingSha),
            previous: { kind: "running", version: commitVersion(activeSha), activatedAt: at },
          },
          asOf: { ordinal: 1, atMs: 0 },
          coverage: "complete",
          freshness: { kind: "live" },
        },
      },
    ],
    release: {
      gate: { allowed: true },
      suggestion: "v1.8.0",
      waiting: 0,
      waitingAtLeast: false,
      untold: [],
    },
    mainHasCode: true,
    mainHead: incomingSha,
    pending: [],
  });
  const places = appPlaceStops(
    {
      groupFlow: building,
      flow: stageEvidence,
      productionSince: undefined,
    },
    () => "Stage",
  );
  const services = { [stageRead.project.id]: [stageRead.runtime] };
  expect(appAddresses({ places, mates: [], services, formatMoment })).toMatchObject([
    {
      environmentId: "env-sprig-stage",
      projectId: stageRead.project.id,
      answers: "serves",
      versionKey: activeSha,
      line: ["main", "Show notes by tag", "merged 14:02"],
    },
  ]);
});

// witness: packages/client-runtime/src/data/projections/place/placeVersion.ts | : ["main", version.label, formatMoment(version.at, "merged ")]; → : [title, version.label, formatMoment(version.at, "merged ")];
it("ZV447: A Stage with an active commit and no matching merge says main even without a public address", () => {
  const places = appPlaceStops(
    {
      groupFlow: {
        production: { kind: "absent" },
        stages: [
          {
            id: stageId,
            name: "stage",
            source: "main",
            state: "deployed",
            version: commitVersion(activeSha),
            served: commitVersion(activeSha),
            addresses: [],
          },
        ],
      },
      flow: undefined,
      productionSince: undefined,
    },
    () => "Stage",
  );
  expect(placeVersionLines(places, formatMoment)).toMatchObject([
    { line: ["Stage", "main", "13d1c00"] },
  ]);
  expect(appAddresses({ places, mates: [], ...unreadServices })).toEqual([]);
});

// witness: packages/client-runtime/src/data/projections/place/appAddresses.ts | if (stop.state === "empty") return []; → if (stop.git !== undefined || stop.state === "empty") return [];
it("ZV579: A Stage that delivers to a Git branch stands with the version it serves wherever the application's places stand, like any Stage; breaks: the Browser, the pill and the panel skip a Git Stage that Places lists", () => {
  const places = appPlaceStops(
    {
      groupFlow: {
        production: { kind: "absent" },
        stages: [
          {
            id: stageId,
            name: "stage",
            source: "main",
            state: "deployed",
            version: commitVersion(activeSha),
            served: commitVersion(activeSha),
            addresses: [],
            git: {
              kind: "git",
              standing: "pushed",
              line: "Pushed to main",
              version: activeSha,
              activeVersion: activeSha,
              queuedVersion: undefined,
              previousVersion: undefined,
              repositories: [],
              remotes: [],
              pushed: 1,
              total: 1,
              lastPushed: new Map(),
              nextActor: "none",
              nextAction: "",
              blocked: false,
              recheck: false,
              release: { allowed: false, reason: undefined, actions: [] },
            },
          },
        ],
      },
      flow: undefined,
      productionSince: undefined,
    },
    () => "Stage",
  );
  expect(placeVersionLines(places, formatMoment)).toMatchObject([
    { line: ["Stage", "main", "13d1c00"] },
  ]);
});

// witness: packages/client-runtime/src/data/projections/place/appAddresses.ts | production.kind === "outside" → production.kind === "outside" && production.addresses.length > 0
it("ZV448: Production outside Mate keeps its line with or without a declared address", () => {
  const url = "https://outside.sprig.example";
  const door = {
    service: "main",
    url,
    host: "outside.sprig.example",
    ownDomain: true,
    state: "live",
    answers: "unknown",
    open: true,
  } as const;
  for (const address of [url, null]) {
    const places = appPlaceStops(
      {
        groupFlow: {
          production: { kind: "outside", addresses: address === null ? [] : [door] },
          stages: [],
        },
        flow: undefined,
        productionSince: undefined,
      },
      () => "Stage",
    );
    const line = ["Production", "outside Mate"];
    expect(placeVersionLines(places, formatMoment)).toMatchObject([
      { line: ["Production", "outside Mate"] },
    ]);
    expect(appAddresses({ places, mates: [], ...unreadServices })).toMatchObject(
      address === null ? [] : [{ url: address, line }],
    );
  }
});

const production = {
  role: "production",
  projectId: productionRead.project.id,
  name: undefined,
  addresses: servedDoors(productionRead.routes),
  label: "v1.8.0",
  at,
  versionKey: "v1.8.0",
} as const;
const stage = {
  role: "stage",
  projectId: stageRead.project.id,
  name: undefined,
  addresses: servedDoors(stageRead.routes),
  title: "Add a guestbook",
  at,
  versionKey: "0ca11ab",
} as const;
const previewRoute = previewStageRead.route;
const { repo, part, appVersionId } = previewStageRead.placement;
const preview = {
  kind: "preview",
  service: previewRoute.service,
  url: previewRoute.url,
  change: 12,
  part,
  has: { title: "Polish the checkout", at, version: 3 },
} as const;
const { value: lease } = pooledDraftRead;
const draftUrl = lease.devServers![0]!.url!;
const draftHost = new URL(draftUrl).hostname;
const draft = {
  kind: "draft",
  service: lease.alias,
  url: draftUrl,
  change: 8,
  version: { role: "draft", title: "An extra page", number: 8 },
} as const;
const wren: AppAddressesInput["mates"][number] = {
  projectId: previewStageRead.project.id,
  name: "Wren",
  sites: [preview, draft],
  copies: knownCopies({ leases: [lease] }),
  deployments: new Map([[part, appVersionId!]]),
};

// witness: packages/client-runtime/src/zerops/mateParts.ts | if (lease.unverified === true) → if (lease.unverified !== false)
it("ZV-COPYKEPT: A Draft keeps its address when the Mate retains a confirmed copy after zcp cannot reach it; breaks: a wake clears the warning but the address stays hidden", () => {
  const { repo, change } = sitesDraftLiterals;
  const { unverified: _, ...held } = lease;
  const listed = (unverified: boolean | undefined) => {
    const checkout = {
      ...held,
      repo: repo.url,
      ...(unverified === undefined ? {} : { unverified }),
    };
    const { sites } = mateAddressSites({
      projectId: change.mateProjectId,
      routes: [],
      hostnames: [lease.pool],
      controlPlane: undefined,
      pools: [lease.pool],
      leases: [checkout],
      poolPairs: undefined,
      repositories: [repo],
      yourApp: {
        history: [{ ...change, ...standingLiterals.ready, branch: lease.branch }],
        runs: undefined,
        changes: undefined,
      },
    });
    const mate = {
      ...wren,
      projectId: change.mateProjectId,
      sites,
      copies: knownCopies({ leases: [checkout] }),
    };
    return appAddresses({ places: [], mates: [mate], ...unreadServices })
      .filter(({ open }) => open)
      .map(({ url }) => url);
  };
  expect([false, undefined, true].map(listed)).toEqual([[draftUrl], [draftUrl], []]);
});

const site = "https://shop.example";
const routed = (service: string, path: string) =>
  appAddresses({
    places: [{ ...stage, addresses: servedDoors([{ service, url: site + path }]) }],
    mates: [],
    ...unreadServices,
  })[0]!;

// witness: packages/client-runtime/src/zerops/addressFirst.ts | address.key.length > match.key.length → address.key.length < match.key.length
it("ZV-ROUTED-LINK: A link on a shared domain names the service with the longest matching public path.", () => {
  const web = routed("web", "/");
  const api = routed("api", "/api");
  for (const list of [
    [api, web],
    [web, api],
  ]) {
    expect(addressAtUrl(list, site)).toBe(web);
    expect(addressAtUrl(list, site + "/api")).toBe(api);
    expect(addressAtUrl(list, site + "/api/orders?limit=1#top")).toBe(api);
    expect(addressAtUrl(list, site + "/shop?next=/api")).toBe(web);
    expect(addressAt(list, "shop.example")).toBe(web);
  }
  expect(addressAtUrl([api], site)).toBeUndefined();
  expect(addressAt([api], "shop.example")).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/draftAddress.ts | addressAtUrl(input.addresses, input.url) → addressAtUrl(input.addresses, new URL(input.url).origin)
it("ZV-CHAT-ROUTE: A conversation link to a stopped API stays unavailable while the site on the same host runs.", () => {
  const web = routed("web", "/");
  const api = { ...routed("api", "/api"), answers: "stopped" as const, open: false, listed: false };
  for (const addresses of [
    [web, api],
    [api, web],
  ]) {
    expect(
      draftAddress({ url: site + "/api/orders", groupId: "shop", addresses, handovers: new Map() }),
    ).toEqual({ kind: "unavailable", address: api });
  }
});

// witness: packages/client-runtime/src/zerops/addressFirst.ts | hostname: host, pathname → host, pathname
it("ZV41: A root route serves pages on its host regardless of the link’s port or scheme.", () => {
  const outside = {
    role: "production",
    projectId: undefined,
    name: undefined,
    addresses: production.addresses,
    outside: true,
    versionKey: undefined,
  } as const;
  const addresses = appAddresses({
    places: [outside],
    mates: [wren],
    ...unreadServices,
  });
  expect(addressAtUrl(addresses, `http://${productionRoute.host}:444/shop?a=1#top`)?.kind).toBe(
    "production",
  );
  expect(addressAtUrl(addresses, `${previewRoute.url}/mate/`)?.kind).toBe("preview");
  expect(addressAtUrl(addresses, `${draftUrl}/settings`)?.kind).toBe("draft");
});

// witness: packages/client-runtime/src/zerops/addressFirst.ts | if (!isBrowsableUrl(url)) return undefined; → if (URL.parse(url) === null) return undefined;
it("ZV42: A link with credentials, outside HTTP or to an unlisted host resolves to no application address", () => {
  const addresses = appAddresses({ places: [production], mates: [], ...unreadServices });
  for (const url of [
    `https://user:pass@${productionRoute.host}/`,
    `ftp://${productionRoute.host}/`,
    `https://${productionRoute.host}.other.test/`,
    "invalid",
  ]) {
    expect(addressAtUrl(addresses, url)).toBeUndefined();
  }
  expect(addressAtUrl([], productionRoute.url)).toBeUndefined();
});

// witness: packages/client-runtime/src/data/projections/place/appAddresses.ts | Number(right.mine === true) - Number(left.mine === true) → Number(left.mine === true) - Number(right.mine === true)
it("ZV432: Application addresses use the phase names in ladder order with the reader's Mates first within each place.", () => {
  const otherHost = { ...preview, service: "apistage", url: "https://api.sprig.example" };
  const finch = {
    ...wren,
    projectId: "sprig-finch",
    name: "Finch",
    copies: knownCopies({
      leases: [
        {
          ...lease,
          devServers: lease.devServers!.map((server) => ({
            ...server,
            url: "https://draft.finch.sprig.example",
          })),
        },
      ],
    }),
    sites: [
      { ...preview, url: "https://preview.finch.sprig.example" },
      {
        ...draft,
        url: "https://draft.finch.sprig.example",
        change: 9,
        version: { role: "draft", title: "Another page", number: 9 },
      } as const,
    ],
  };
  const input: AppAddressesInput = {
    places: [production, stage],
    mates: [
      finch,
      {
        ...wren,
        mine: true,
        sites: [...wren.sites, otherHost],
        copies: knownCopies({ leases: [lease] }),
      },
    ],
    services: {
      [previewStageRead.project.id]: [previewStageRead.runtime],
      [stageRead.project.id]: [stageRead.runtime],
      [productionRead.project.id]: [productionRead.runtime],
    },
    formatMoment,
  };
  const addresses = appAddresses(input);
  expect(addresses.filter(isListed)).toEqual(addresses);
  expect(addresses.map(({ place, tab, host }) => [place, tab, host])).toEqual([
    ["draft", `${PHASE_WORDS.draft} #8`, draftHost],
    ["draft", `${PHASE_WORDS.draft} #9`, "draft.finch.sprig.example"],
    ["preview", `${PHASE_WORDS.preview} #12 v3 · ${previewRoute.host}`, previewRoute.host],
    ["preview", `${PHASE_WORDS.preview} #12 v3 · api.sprig.example`, "api.sprig.example"],
    [
      "preview",
      `${PHASE_WORDS.preview} #12 v3 · preview.finch.sprig.example`,
      "preview.finch.sprig.example",
    ],
    ["stage", PHASE_WORDS.stage, stageRoute.host],
    ["production", `${PHASE_WORDS.production} v1.8.0`, productionRoute.host],
  ]);
  expect(addresses.filter(({ answers }) => answers === "serves").map(({ host }) => host)).toEqual([
    draftHost,
    "draft.finch.sprig.example",
    previewRoute.host,
    stageRoute.host,
    productionRoute.host,
  ]);
  expect(addresses[0]?.line).toEqual([PHASE_WORDS.draft, "An extra page", "#8", "temporary"]);
  expect(addresses[2]?.line).toEqual([
    PHASE_WORDS.preview,
    "Polish the checkout",
    "version 3",
    "accepted 08:03",
  ]);
  expect(addresses[2]?.versionKey).toBe('["preview",12,3,"deploy-preview"]');
  expect(addresses[5]?.line).toEqual([PHASE_WORDS.stage, "Add a guestbook", "merged 08:03"]);
  expect(addresses[6]?.line).toEqual([PHASE_WORDS.production, "v1.8.0", "08:03"]);
  const changed = appAddresses({
    ...input,
    services: {
      ...input.services,
      [wren.projectId]: [
        { ...previewStageRead.runtime, status: "READY_TO_DEPLOY" },
        { ...previewStageRead.runtime, name: otherHost.service, status: "STOPPED" },
      ],
    },
  });
  expect(
    changed
      .filter(({ place }) => place === "preview")
      .map(({ host, answers, listed }) => [host, answers, listed]),
  ).toEqual([
    [previewRoute.host, "empty", false],
    ["api.sprig.example", "stopped", false],
    ["preview.finch.sprig.example", "unknown", true],
  ]);
});

// witness: packages/client-runtime/src/data/projections/place/appAddresses.ts | if (run.address === undefined || run.slot === "dev") continue; → if (run.address === undefined) continue;
it("ZV589: A Mate's runs give its changes' previews and its main's previews their addresses: a change's preview at In review with its change and latest Accepted version, a main's preview at Merged as Stage is, and never a dev copy or a run serving no address; breaks: a change card opens a dev copy as its preview, or main's preview stands at In review", () => {
  const run = {
    repo,
    part: "webstage",
    commit: null,
    state: "running",
  } as const satisfies Partial<HqRun>;
  const runs: ReadonlyArray<HqRun> = [
    {
      ...run,
      slot: "preview",
      host: "webc12",
      change: 12,
      role: "changed",
      address: "https://webc12.sprig.example",
    },
    { ...run, slot: "preview", host: "apic12", change: 12, role: "caller" },
    {
      ...run,
      slot: "dev",
      host: "webpool-2",
      branch: "colours",
      change: 12,
      address: "https://webpool-2.sprig.example",
    },
    { ...run, slot: "main", host: "webstage", address: "https://webstage.sprig.example" },
  ];
  const accepted = {
    number: 3,
    title: "Polish the checkout",
    heads: { [repo]: "a".repeat(40) },
    acceptedAt: at,
  };
  const { sites } = mateAddressSites({
    projectId: wren.projectId,
    routes: [],
    hostnames: [],
    controlPlane: undefined,
    pools: [],
    leases: [],
    poolPairs: [],
    yourApp: {
      runs,
      changes: [
        {
          ...navigationStandingLiteral(12, accepted.title, standingLiterals.mergeableReader),
          repos: [{ repo, hasHead: true }],
          mateProjectId: wren.projectId,
          acceptedVersion: accepted,
        },
      ],
      history: undefined,
    },
  });
  const addresses = appAddresses({
    places: [],
    mates: [{ ...wren, sites }],
    ...unreadServices,
  });
  expect(addresses.map(({ host, place, change }) => [host, place, change])).toEqual([
    [
      "webc12.sprig.example",
      "preview",
      { number: 12, preview: { kind: "version", number: 3 }, part: "webstage" },
    ],
    ["webstage.sprig.example", "main", undefined],
  ]);
  expect(PLACE_STOP.main).toBe(PLACE_STOP.stage);
});

// witness: packages/client-runtime/src/data/projections/place/appAddresses.ts | ...(mate.wakesPreviews === true ? { run: run.state } : {}), → run: run.state,
it("ZV596: A preview of a Mate that wakes previews stands by its run: asleep or waking it stays listed and not open, and running it opens while the platform still reads its service stopped; a stopped preview of a Mate that cannot wake is not listed; breaks: a person cannot open an asleep preview to wake it, opens one before it runs, or is offered a wake its Mate never relays", () => {
  const runAt = (host: string, state: HqRun["state"]): HqRun => ({
    slot: "preview",
    repo,
    part: "webstage",
    host,
    change: 12,
    role: "changed",
    commit: null,
    address: `https://${host}.sprig.example`,
    state,
  });
  const mate = (
    projectId: string,
    name: string,
    wakesPreviews: boolean,
    runs: ReadonlyArray<HqRun>,
  ) => ({
    projectId,
    name,
    sites: mateAddressSites({
      projectId,
      routes: [],
      hostnames: [],
      controlPlane: undefined,
      pools: [],
      leases: [],
      poolPairs: [],
      yourApp: { runs, changes: [], history: undefined },
      wakesPreviews,
    }).sites,
    deployments: new Map<string, string>(),
  });
  const stopped = (name: string) => ({
    ...previewStageRead.runtime,
    name,
    status: "STOPPED" as const,
  });
  const addresses = appAddresses({
    places: [],
    mates: [
      mate("wakes", "Wren", true, [
        runAt("webc12", "asleep"),
        runAt("webc13", "waking"),
        runAt("webc14", "running"),
      ]),
      mate("sleeps", "Ash", false, [runAt("webc15", "asleep")]),
    ],
    services: {
      wakes: [stopped("webc12"), stopped("webc13"), stopped("webc14")],
      sleeps: [stopped("webc15")],
    },
    formatMoment,
  });
  expect(addresses.map(({ host, open, sleep }) => [host, open, sleep])).toEqual([
    ["webc12.sprig.example", false, "asleep"],
    ["webc13.sprig.example", false, "waking"],
    ["webc14.sprig.example", true, undefined],
    ["webc15.sprig.example", false, undefined],
  ]);
  expect(addresses.filter(isListed).map(({ host }) => host)).toEqual([
    "webc12.sprig.example",
    "webc13.sprig.example",
    "webc14.sprig.example",
  ]);
});

// witness: packages/client-runtime/src/data/projections/place/appAddresses.ts | if (sleeps && standsOnRun(change?.open, run) === false) continue; → if (sleeps && change === undefined) continue;
it("ZV-PREVIEWLEFT: A preview its change no longer stands on, newer work pushed past its accepted version, is not listed asleep, while one the change still stands on is; breaks: a pushed Draft offers Wake it on the version before, and the press never wakes anything", () => {
  const run = (change: number): HqRun => ({
    slot: "preview",
    repo,
    part: "webstage",
    host: `webc${change}`,
    change,
    role: "changed",
    commit: null,
    address: `https://webc${change}.sprig.example`,
    state: "asleep",
  });
  const change = (number: number, runs: NonNullable<HqOpen["runs"]>) => ({
    ...navigationStandingLiteral(number, "Checkout", standingLiterals.mergeableReader),
    repos: [{ repo, hasHead: true }],
    mateProjectId: wren.projectId,
    open: { slot: null, address: null, state: null, runs },
  });
  const { sites } = mateAddressSites({
    projectId: wren.projectId,
    routes: [],
    hostnames: [],
    controlPlane: undefined,
    pools: [],
    leases: [],
    poolPairs: [],
    yourApp: {
      runs: [run(12), run(13)],
      changes: [
        change(12, [{ repo, part: "webstage", setup: "webstage", host: "webpool-1", branch: "a" }]),
        change(13, [{ repo, part: "webstage", setup: "webstage", host: "webc13", change: 13 }]),
      ],
      history: undefined,
    },
    wakesPreviews: true,
  });
  expect(sites.map(({ service }) => service)).toEqual(["webc13"]);
});

// witness: packages/client-runtime/src/data/projections/place/appAddresses.ts |               if (stopped === true) return { answers: "stopped", open: false }; →               if (stopped === false) return { answers: "stopped", open: false };
it("ZV-MATESTOPPED: A stopped Mate's previews and main's preview are closed and wake nothing, whatever its last runs report said, and name their Mate stopped; breaks: a stopped Mate's Preview offers a wake that never comes, or opens a page nothing serves", () => {
  const runAt = (slot: "preview" | "main", host: string, state: HqRun["state"]): HqRun => ({
    slot,
    repo,
    part: "webstage",
    host,
    ...(slot === "preview" ? { change: 12, role: "changed" as const } : {}),
    commit: null,
    address: `https://${host}.sprig.example`,
    state,
  });
  const sites = mateAddressSites({
    projectId: "lark",
    routes: [],
    hostnames: [],
    controlPlane: undefined,
    pools: [],
    leases: [],
    poolPairs: [],
    yourApp: {
      runs: [runAt("preview", "webc12", "asleep"), runAt("main", "webstage", "running")],
      changes: [],
      history: undefined,
    },
    wakesPreviews: true,
  }).sites;
  const addresses = appAddresses({
    places: [],
    mates: [{ projectId: "lark", name: "Lark", stopped: true, sites, deployments: new Map() }],
    services: {},
    formatMoment,
  });
  expect(
    addresses.map(({ host, open, sleep, mate }) => [host, open, sleep, mate?.stopped]),
  ).toEqual([
    ["webc12.sprig.example", false, undefined, true],
    ["webstage.sprig.example", false, undefined, true],
  ]);
  expect(addresses.filter(isListed)).toEqual([]);
});

// witness: packages/client-runtime/src/data/projections/place/appAddresses.ts | input.services[projectId]?.find(({ name }) => name === service)?.base → input.services[projectId]?.[0]?.base
it("ZV488: A Preview, Stage or Production address carries the type of the service its route names.", () => {
  const addresses = appAddresses({
    places: [production, stage],
    mates: [wren],
    services: {
      [previewStageRead.project.id]: [{ ...previewStageRead.runtime, base: "alpine/nginx@1.26" }],
      [stageRead.project.id]: [
        { ...stageRead.runtime, name: "api" },
        { ...stageRead.runtime, base: "alpine/static" },
      ],
      [productionRead.project.id]: [{ ...productionRead.runtime, base: "ubuntu/nginx@latest" }],
    },
    formatMoment,
  });
  expect(
    [previewRoute, stageRoute, productionRoute].map(
      ({ host }) => addressAt(addresses, host)?.serviceType,
    ),
  ).toEqual(["alpine/nginx@1.26", "alpine/static", "ubuntu/nginx@latest"]);
});

// witness: packages/client-runtime/src/data/projections/place/appAddresses.ts | standsAt: () => ({ answers: source.answers, open: source.open }), → standsAt: () => ({ answers: source.answers, open: true }),
it("ZV556: A Stage or Production address whose routing does not serve yet answers nothing, however its service runs, and stays out of the open addresses; breaks: a switch just turned on opens a place at an address that answers nothing", () => {
  const services = {
    [stageRead.project.id]: [stageRead.runtime],
    [productionRead.project.id]: [productionRead.runtime],
  };
  const addresses = appAddresses({
    places: [
      production,
      {
        ...stage,
        addresses: stage.addresses.map((address) => ({
          ...address,
          state: "pending" as const,
          open: false,
        })),
      },
    ],
    mates: [],
    services,
    formatMoment,
  });
  expect(addresses.map(({ place, state, answers }) => [place, state, answers])).toEqual([
    ["stage", "pending", "serves"],
    ["production", "live", "serves"],
  ]);
  expect(addresses.filter(isListed).map(({ place }) => place)).toEqual(["production"]);
});

// witness: packages/client-runtime/src/zerops/addressFirst.ts | address.key === key → key.startsWith(address.key)
it("ZV420: An explicit hostname resolves only to the exact known application address.", () => {
  const addresses = appAddresses({ places: [production], mates: [], ...unreadServices });
  expect(addressAt(addresses, productionRoute.host)?.url).toBe(productionRoute.url);
  for (const host of [`${productionRoute.host}.other.test`, productionRoute.url, ""]) {
    expect(addressAt(addresses, host)).toBeUndefined();
  }
});

// witness: packages/client-runtime/src/zerops/addressFirst.ts | if (!isBrowsableUrl(url)) return undefined; → if (URL.parse(url) === null) return undefined;
it("ZV421: Stage contributes an application address only when it has a public web address.", () => {
  for (const addresses of [[], servedDoors([{ ...stageRoute, url: `ftp://${stageRoute.host}` }])]) {
    const listed = appAddresses({
      places: [{ ...stage, addresses }, production],
      mates: [wren],
      ...unreadServices,
    });
    expect(listed.some(({ place }) => place === "stage")).toBe(false);
  }
});

// witness: packages/client-runtime/src/data/projections/place/appAddresses.ts | (tabCounts.get(address.tab) ?? 0) > 1 → (tabCounts.get(address.tab) ?? 0) > 2
it("ZV423: Addresses with the same short tab label include their hostnames so people can distinguish them.", () => {
  const addresses = appAddresses({
    places: [
      {
        ...production,
        // In the place's order (`applicationPlaces`): its own domain first.
        addresses: [
          ...servedDoors([{ service: "api", url: "https://api.sprig.example" }]).map((door) => ({
            ...door,
            ownDomain: true,
          })),
          ...production.addresses,
        ],
      },
    ],
    mates: [],
    ...unreadServices,
  });
  expect(addresses.map(({ tab }) => tab)).toEqual([
    "Production v1.8.0 · api.sprig.example",
    `Production v1.8.0 · ${productionRoute.host}`,
  ]);
});

// witness: packages/client-runtime/src/zerops/phaseWords.ts | stage: WORK_PHASE_WORDS[PLACE_STOP.stage], → stage: "Stage",
it("ZV557: A place row and its listed addresses use the same ladder word, with main for Stage [d_db1637e1]", () => {
  const addresses = appAddresses({
    places: [stage, production],
    mates: [
      {
        ...wren,
        sites: [
          ...wren.sites,
          { kind: "main", service: "webstage", url: "https://main.example.test" },
        ],
        drafts: [{ number: draft.change, repos: [changeRepoLiteral(repo, null)] }],
        crewCopies: [
          {
            key: "crew.example.test",
            host: "crew.example.test",
            url: "https://crew.example.test",
            place: "draft",
            kind: "crew",
            change: { number: draft.change },
            mate: { projectId: wren.projectId, name: wren.name },
            state: "live",
            answers: "serves",
            open: true,
            listed: true,
            tab: "Draft · Crew",
            line: ["Draft", "Crew"],
            versionKey: undefined,
          },
        ],
      },
    ],
    services: {
      [previewStageRead.project.id]: [previewStageRead.runtime],
      [stageRead.project.id]: [stageRead.runtime],
      [productionRead.project.id]: [productionRead.runtime],
    },
    formatMoment,
  });
  const listed = addresses.filter(isListed);
  expect(listed.map(({ place, kind, line }) => [place, kind, line[0]])).toEqual([
    ["draft", "draft", "Draft"],
    ["draft", "crew", "Draft"],
    ["preview", "preview", "Pull request"],
    ["main", "main", "main"],
    ["stage", "stage", "main"],
    ["production", "production", "Production"],
  ]);
  // The Overview's place rows name their stop by PHASE_WORDS[kind] (settingsNext PlacesView's PlaceMark).
  expect([PHASE_WORDS.stage, PHASE_WORDS.production]).toEqual(["main", "Production"]);
});

// witness: packages/client-runtime/src/data/projections/place/appAddresses.ts |       ...(run.state === "building" ? { building: true as const } : {}), →       ...{},
it("ZV-ADDRESSBUILDING: A main's preview whose run builds a newer version stands building at its address, the page there being the version before, and one that runs stands as it is; breaks: the browser frames a Stage's old placeholder while main rebuilds as if it were the final page", () => {
  const addressOf = (state: HqRun["state"]) => {
    const { sites } = mateAddressSites({
      projectId: wren.projectId,
      routes: [],
      hostnames: [],
      controlPlane: undefined,
      pools: [],
      leases: [],
      poolPairs: [],
      yourApp: {
        runs: [
          {
            repo,
            part: "webstage",
            commit: null,
            state,
            slot: "main",
            host: "webstage",
            address: "https://webstage.sprig.example",
          },
        ],
        changes: [],
        history: undefined,
      },
    });
    return appAddresses({ places: [], mates: [{ ...wren, sites }], ...unreadServices })[0]
      ?.building;
  };
  expect([addressOf("building"), addressOf("running")]).toEqual([true, undefined]);
});
