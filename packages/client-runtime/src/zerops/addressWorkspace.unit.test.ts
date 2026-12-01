import { expect, it } from "vite-plus/test";

import { workspaceAddresses } from "./addressWorkspace.ts";
import type { AppAddressesInput } from "./appAddresses.ts";

type Mate = AppAddressesInput["mates"][number];

const host = "appdev.sprig.example";
const service = "appdev";
const url = `https://${host}`;
const wren: Mate = {
  projectId: "sprig-wren",
  name: "Wren",
  sites: [{ kind: "service", service, url }],
  deployments: new Map(),
};
const addressesOf = (mate: Mate) =>
  workspaceAddresses({ places: [], mates: [mate], services: {}, addressTime: () => undefined });

const readCopy = (branch: string | null): Mate["copies"] => ({
  state: "known",
  value: { devServices: [{ hostname: service, branch }] },
  asOf: { ordinal: 1, atMs: 1 },
  coverage: "complete",
  freshness: { kind: "live" },
});

// witness: packages/client-runtime/src/zerops/addressWorkspace.ts | if (site.kind === "preview" || url === undefined || !isBrowsableUrl(url)) continue; → if (url === undefined || !isBrowsableUrl(url)) continue;
it("ZV425: A Mate's Preview route does not create a workspace address.", () => {
  expect(
    addressesOf({
      ...wren,
      sites: [
        {
          kind: "preview",
          service: "appstage",
          url: "https://appstage.sprig.example",
          observation: undefined,
          standing: { kind: "birth" },
        },
      ],
    }),
  ).toEqual([]);
});

// witness: packages/client-runtime/src/zerops/addressWorkspace.ts | if (site.kind === "draft" && branch === undefined) continue; → if (site.kind === "draft" && copies?.state !== "known") continue;
it("ZV+1: A classic dev address on an open Draft's branch takes that Draft's identity while a pool Draft keeps its own address.", () => {
  const change = { repo: service, number: 8 };
  const title = "Add a guestbook";
  const [address, ...others] = addressesOf({
    ...wren,
    copies: readCopy("guestbook"),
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
        service: "app-lease",
        url: "https://app-lease.sprig.example",
        change: { repo: service, number: 9 },
        version: { role: "draft", title: "Add a help page", number: 9 },
      },
    ],
  });
  expect(others).toEqual([]);
  expect(address).toMatchObject({ kind: "draft", place: "draft", host, url, change });
  expect(address?.tab).toContain("#8");
  expect(address?.line.slice(1)).toEqual([title, "#8"]);
});

// witness: packages/client-runtime/src/zerops/addressWorkspace.ts | line: branch === undefined ? [label, workingCopy] : [label, workingCopy, branch], → line: [label, workingCopy],
it("ZV+2: A classic dev address without an open Draft offers the Mate's working copy with its reported checkout branch.", () => {
  const branch = "develop";
  const [address] = addressesOf({ ...wren, copies: readCopy(branch) });
  expect(address).toMatchObject({
    kind: "workspace",
    place: "draft",
    key: host,
    host,
    url,
    mate: { projectId: wren.projectId, name: wren.name },
  });
  expect(address?.tab).toContain(wren.name);
  expect(address?.line).toContain(branch);
});

// witness: packages/client-runtime/src/zerops/addressWorkspace.ts | line: branch === undefined ? [label, workingCopy] : [label, workingCopy, branch], → line: [label, workingCopy, branch ?? "main"],
it("ZV+3: The Mate's working copy is still an address when no checkout branch has been reported.", () => {
  for (const mate of [wren, { ...wren, copies: readCopy(null) }]) {
    const [address] = addressesOf(mate);
    expect(address).toMatchObject({ kind: "workspace", place: "draft", host });
    expect(address?.line).toHaveLength(2);
  }
});
