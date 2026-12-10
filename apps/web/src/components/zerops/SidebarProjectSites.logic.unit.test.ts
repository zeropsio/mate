import { mateAddressSites, type MateAddressFacts } from "@t3tools/client-runtime/data";
import {
  knownCopies,
  pooledDraftRead,
  previewStageRead,
} from "@t3tools/client-runtime/zerops/__fixtures__/addressFacts";
import { poolPairsOf } from "@t3tools/client-runtime/zerops/serviceMap";
import {
  changeRepoLiteral,
  sitesDraftLiterals,
  sitesStandingLiterals as L,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import type { HqRun } from "@t3tools/shared/hqChanges";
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
      runs: undefined,
      changes: undefined,
      history: [
        { ...sitesDraftLiterals.change, branch: lease.branch, mateProjectId: "another-mate" },
      ],
    },
  };
  expect(readMate(mate).sites.map((row) => [row.service, row.url])).toEqual([]);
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
    readonly run?: HqRun;
    readonly change: HqNavigationChange;
    readonly related?: ReadonlyArray<HqNavigationChange>;
  },
  withMate: Partial<MateAddressFacts> = {},
) {
  const prepared = readMate({
    ...mate,
    ...withMate,
    yourApp: {
      runs: answer.run === undefined ? undefined : [answer.run],
      changes: [answer.change, ...(answer.related ?? [])],
      history: [
        {
          ...sitesDraftLiterals.change,
          repos: [changeRepoLiteral(draftRepo.name, null)],
          branch: lease.branch,
        },
      ],
    },
  });
  const services = prepared.sites;
  const preview = services.find((service) => service.kind === "preview");
  return { services, preview: preview?.kind === "preview" ? preview : undefined };
}

// witness: packages/client-runtime/src/data/projections/place/appAddresses.ts | const draftUrl = url ?? reported?.[0]?.url ?? asleep?.address; → const draftUrl = mate.routes === undefined ? undefined : (url ?? reported?.[0]?.url ?? asleep?.address);
it("MN279: The project's addresses show a running address matched to an open Draft while the platform routes are still being read", () => {
  const { change } = L.version;
  const pendingRoutes = rows({ change }, { routes: undefined });
  expect(pendingRoutes.services).toMatchObject([{ kind: "draft", url: lease.devServers![0]!.url }]);
  expect(rows({ change }, { routes: undefined, leases: [] }).services).toEqual([]);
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
