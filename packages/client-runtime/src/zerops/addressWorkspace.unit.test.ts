import { expect, it } from "vite-plus/test";

import {
  classicDevRead,
  knownCopies,
  pooledDraftRead,
  previewStageRead,
} from "./__fixtures__/addressFacts.ts";
import {
  appAddresses,
  mateAddressSites,
  type AppAddressesInput,
} from "../data/projections/place/appAddresses.ts";
import { mateCopiesRead } from "./serviceMap.ts";

type Mate = AppAddressesInput["mates"][number];

const { host, service, url, port } = classicDevRead.routes[0]!;
const classic = classicDevRead.value;
const wren: Mate = {
  projectId: classicDevRead.project.id,
  name: "Wren",
  sites: [],
  deployments: new Map(),
};
const addressesOf = (mate: Mate) =>
  appAddresses({ places: [], mates: [mate], services: {}, formatMoment: () => undefined });

// witness: packages/client-runtime/src/data/projections/place/appAddresses.ts | kind: site.kind, → kind: site.kind === "main" ? "draft" : site.kind,
it("ZV425: A Mate's main's preview route does not create a workspace address.", () => {
  const { project, route, snapshots } = previewStageRead;
  const copy = mateCopiesRead(knownCopies({ services: snapshots }));
  const main = {
    slot: "main",
    repo: "web",
    part: route.service,
    host: route.service,
    commit: null,
    address: route.url,
    state: "running",
  } as const;
  const { sites } = mateAddressSites({
    projectId: project.id,
    routes: [route],
    hostnames: snapshots.map(({ hostname }) => hostname),
    controlPlane: undefined,
    pools: [pooledDraftRead.value.pool],
    yourApp: { runs: [main], changes: undefined, history: undefined },
    ...copy,
  });
  expect(
    addressesOf({ ...wren, projectId: project.id, sites }).map(({ kind, host }) => ({
      kind,
      host,
    })),
  ).toEqual([{ kind: "main", host: route.host }]);
});

// witness: packages/client-runtime/src/data/projections/place/appAddresses.ts | versionKey: siteVersion(site, deployments.get(site.service)), → versionKey: site.kind === "draft" ? undefined : siteVersion(site, deployments.get(site.service)),
it("ZV453: A classic dev address on an open Draft's branch takes that Draft's identity while a pool Draft keeps its own address.", () => {
  const change = { repo: service, number: 8 };
  const title = "Add a guestbook";
  const { value: lease } = pooledDraftRead;
  const pooledUrl = lease.devServers![0]!.url!;
  const [address, pooled] = addressesOf({
    ...wren,
    copies: knownCopies({ devServices: [classic], leases: [lease] }),
    sites: [
      {
        kind: "draft",
        service,
        url,
        routePort: port,
        change,
        version: { role: "draft", title, number: change.number },
      },
      {
        kind: "draft",
        service: lease.alias,
        url: pooledUrl,
        change: { repo: service, number: 9 },
        version: { role: "draft", title: "Add a help page", number: 9 },
      },
    ],
  });
  expect(pooled).toMatchObject({
    kind: "draft",
    host: new URL(pooledUrl).hostname,
    answers: "serves",
  });
  expect(pooled?.line).toContain("temporary");
  expect(address).toMatchObject({ kind: "draft", place: "draft", host, url, change });
  expect(address?.tab).toContain("#8");
  expect(address?.versionKey).toBe(JSON.stringify([service, change.number, undefined]));
  expect(address?.line.slice(1)).toEqual([title, "#8", "temporary"]);
});
