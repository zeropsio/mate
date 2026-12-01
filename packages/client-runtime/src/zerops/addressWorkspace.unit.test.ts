import { expect, it } from "vite-plus/test";

import {
  classicDevRead,
  knownCopies,
  pooledDraftRead,
  previewStageRead,
} from "./__fixtures__/addressFacts.ts";
import { appAddresses, mateAddressSites, type AppAddressesInput } from "./appAddresses.ts";
import { mateCopiesRead } from "./serviceMap.ts";

type Mate = AppAddressesInput["mates"][number];

const { host, service, url, port } = classicDevRead.routes[0]!;
const classic = classicDevRead.value;
const wren: Mate = {
  projectId: classicDevRead.project.id,
  name: "Wren",
  sites: [{ kind: "service", service, url, routePort: port }],
  deployments: new Map(),
};
const addressesOf = (mate: Mate) =>
  appAddresses({ places: [], mates: [mate], services: {}, addressTime: () => undefined });

// witness: packages/client-runtime/src/zerops/appAddresses.ts | kind: site.kind, → kind: site.kind === "preview" ? "workspace" : site.kind,
it("ZV425: A Mate's Preview route does not create a workspace address.", () => {
  const { project, route, snapshots } = previewStageRead;
  const copy = mateCopiesRead(knownCopies({ services: snapshots }));
  const { sites } = mateAddressSites({
    projectId: project.id,
    routes: [route],
    hostnames: snapshots.map(({ hostname }) => hostname),
    controlPlane: undefined,
    pools: [pooledDraftRead.value.pool],
    ...copy,
  });
  expect(
    addressesOf({ ...wren, projectId: project.id, sites }).map(({ kind, host }) => ({
      kind,
      host,
    })),
  ).toEqual([{ kind: "preview", host: route.host }]);
});

// witness: packages/client-runtime/src/zerops/appAddresses.ts | if (site.kind === "draft" && branch === undefined) continue; → if (site.kind === "draft" && copies?.state !== "known") continue;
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
  expect(address?.line.slice(1)).toEqual([title, "#8"]);
});

// witness: packages/client-runtime/src/zerops/appAddresses.ts | line: branch === undefined ? [label, workingCopy] : [label, workingCopy, branch], → line: [label, workingCopy],
it("ZV454: A classic dev address without an open Draft offers the Mate's working copy with its reported checkout branch.", () => {
  const [address] = addressesOf({ ...wren, copies: knownCopies({ devServices: [classic] }) });
  expect(address).toMatchObject({
    kind: "workspace",
    place: "draft",
    key: host,
    host,
    url,
    mate: { projectId: wren.projectId, name: wren.name },
  });
  expect(address?.tab).toContain(wren.name);
  expect(address?.line).toContain("guestbook");
});

// witness: packages/client-runtime/src/zerops/appAddresses.ts | line: branch === undefined ? [label, workingCopy] : [label, workingCopy, branch], → line: [label, workingCopy, branch ?? "main"],
it("ZV455: The Mate's working copy is still an address when no checkout branch has been reported.", () => {
  const copies = knownCopies({ devServices: [{ ...classic, branch: null }] });
  for (const mate of [wren, { ...wren, copies }]) {
    const [address] = addressesOf(mate);
    expect(address).toMatchObject({ kind: "workspace", place: "draft", host });
    expect(address?.line).toHaveLength(2);
  }
});
