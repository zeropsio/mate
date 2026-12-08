import { mateAddressSites, type MateAddressFacts } from "@t3tools/client-runtime/data";
import {
  classicDevRead,
  knownCopies,
  pooledDraftRead,
  previewStageRead,
} from "@t3tools/client-runtime/zerops/__fixtures__/addressFacts";
import { poolPairsOf } from "@t3tools/client-runtime/zerops/serviceMap";
import {
  sitesDraftLiterals,
  standingLiterals,
  sitesStandingLiterals as L,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import type { HqPreview } from "@t3tools/shared/hqChanges";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";

import { expect, it } from "vite-plus/test";

const { value: lease } = pooledDraftRead;
const previewRoute = previewStageRead.route;
const previewPairs = poolPairsOf(knownCopies({ services: previewStageRead.snapshots }));
function readMate(mate: MateAddressFacts) {
  return mateAddressSites({
    ...mate,
    copies: mate.copies ?? knownCopies({ leases: mate.leases ?? [] }),
  });
}

// witness: packages/client-runtime/src/data/projections/place/appAddresses.ts | const drafts = (yourApp?.history ?? []).filter((change) => isMateDraft(change, projectId)); → const drafts = yourApp?.history ?? [];
it("MN114: The project's addresses keep a pool workspace address only for a Draft HQ shows; breaks: an unrelated pool address appears among them.", () => {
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

// witness: packages/client-runtime/src/data/projections/place/appAddresses.ts | const stage = part.preview; → const stage = part.pooled ? part.preview : undefined;
it("MN135: The project's addresses list a Mate's paired build as Preview on its own address; breaks: the Draft and Preview addresses trade roles", () => {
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

// witness: packages/client-runtime/src/data/projections/place/appAddresses.ts | answer.part === stage.service → answer.part === part.devService
it("MN185: The project's addresses show the HQ version of each Preview on its own stage only; breaks: a stage's version is lost when its workspace and stage have different names.", () => {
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

// witness: packages/client-runtime/src/data/projections/place/appAddresses.ts | const draftUrl = url ?? reported?.[0]?.url; → const draftUrl = routes === undefined ? undefined : (url ?? reported?.[0]?.url);
it("MN279: The project's addresses show a running address matched to an open Draft while the platform routes are still being read", () => {
  const pendingRoutes = rows(L.version, { routes: undefined });
  expect(pendingRoutes.services).toMatchObject([{ kind: "draft", url: lease.devServers![0]!.url }]);
  expect(rows(L.version, { routes: undefined, leases: [] }).services).toEqual([]);
});

// witness: packages/client-runtime/src/zerops/yourAppHas.ts | ? "merged" → ? "dropped"
it("MN191: The project's addresses distinguish an unmerged, merged and dropped change on the Preview; breaks: a dropped change on the Preview reads as merged", () => {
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
it("MN193: The project's addresses name the change running on a work Preview for its author and a colleague without an Accepted version; breaks: a colleague's Preview loses the draft title", () => {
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

// witness: packages/client-runtime/src/data/projections/place/appAddresses.ts | previewParts: mate.yourApp?.preview, → previewParts: undefined,
it("MN246: The project's addresses keep the Preview HQ names when the Mate has no local part pair yet", () => {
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

// witness: packages/client-runtime/src/data/projections/place/appAddresses.ts | if (stage === undefined || routes === undefined) continue; → if (stage === undefined || routes === undefined || (part.pooled && !mate.leases?.length)) continue;
it("MN196: The project's addresses keep the Preview when a Draft's pool lease is released", () => {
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

// witness: packages/client-runtime/src/data/projections/place/appAddresses.ts | unsaved.fileCount > 0 || unsaved.unpushedCommits > 0 → unsaved.fileCount > 0 && unsaved.unpushedCommits > 0
it("MN197: Unsaved files or unpushed commits keep the running Draft among the project's addresses; breaks: a Draft holding only unpushed commits leaves them", () => {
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
