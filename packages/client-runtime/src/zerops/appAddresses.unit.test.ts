import { expect, it } from "vite-plus/test";

import { addressAt, appAddresses, type AppAddressesInput } from "./appAddresses.ts";

const at = "2026-12-01T08:03:00.000Z";
const addressTime: AppAddressesInput["addressTime"] = (at, prefix = "") =>
  at === undefined ? undefined : prefix + at.slice(11, 16);
const unreadServices = { services: {}, addressTime };
const production = {
  role: "production",
  projectId: "sprig-production",
  name: undefined,
  addresses: [{ service: "web", url: "https://sprig.example" }],
  release: "v1.8.0",
  at,
  versionKey: "v1.8.0",
} as const;
const stage = {
  role: "stage",
  projectId: "sprig-stage",
  name: undefined,
  addresses: [{ service: "web", url: "https://stage.sprig.example" }],
  title: "Add a guestbook",
  at,
  versionKey: "0ca11ab",
} as const;
const preview = {
  kind: "preview",
  service: "web",
  url: "https://preview.sprig.example",
  observation: { repo: "web", part: "web", kind: "version", number: 12, version: 3 },
  standing: {
    kind: "version",
    has: {
      phraseKey: "preview-version",
      title: "Polish the checkout",
      at,
      version: 3,
      change: {
        repo: "web",
        number: 12,
        disposition: "not-merged",
        mainMoved: false,
        earlierVersions: false,
        build: undefined,
      },
    },
  },
} as const;
const draft = {
  kind: "draft",
  service: "dev-8",
  url: "https://draft.sprig.example",
  change: { repo: "web", number: 8 },
  version: { role: "draft", title: "An extra page", number: 8 },
} as const;
const wren: AppAddressesInput["mates"][number] = {
  projectId: "sprig-wren",
  name: "Wren",
  sites: [preview, draft],
  deployments: new Map([["web", "deploy-12"]]),
};

// witness: packages/client-runtime/src/zerops/appAddresses.ts | mine === true ? index : index + input.mates.length → index
it("ZV+1: Application addresses run from Draft through Production with the reader's Mates first within each place.", () => {
  const finch = {
    ...wren,
    projectId: "sprig-finch",
    name: "Finch",
    sites: [
      { ...preview, url: "https://preview.finch.sprig.example" },
      {
        ...draft,
        url: "https://draft.finch.sprig.example",
        change: { repo: "web", number: 9 },
        version: { role: "draft", title: "Another page", number: 9 },
      } as const,
    ],
  };
  const addresses = appAddresses({
    places: [production, stage],
    mates: [finch, { ...wren, mine: true }],
    ...unreadServices,
  });
  expect(addresses.map(({ place, tab, host }) => [place, tab, host])).toEqual([
    ["draft", "Draft #8", "draft.sprig.example"],
    ["draft", "Draft #9", "draft.finch.sprig.example"],
    ["preview", "Preview · Wren v3", "preview.sprig.example"],
    ["preview", "Preview · Finch v3", "preview.finch.sprig.example"],
    ["stage", "Stage", "stage.sprig.example"],
    ["production", "Production v1.8.0", "sprig.example"],
  ]);
  expect(addresses[0]?.line).toEqual(["Draft", "An extra page", "#8", "temporary"]);
  expect(addresses[2]?.line).toEqual([
    "Preview",
    "Polish the checkout",
    "version 3",
    "accepted 08:03",
  ]);
  expect(addresses[2]?.versionKey).toBe('["version","web",12,3,null,"deploy-12"]');
  expect(addresses[4]?.line).toEqual(["Stage", "Add a guestbook", "merged 08:03"]);
  expect(addresses[5]?.line).toEqual(["Production", "v1.8.0", "08:03"]);
});

// witness: packages/client-runtime/src/zerops/addressFirst.ts | address.host === host → host.startsWith(address.host)
it("ZV420: An explicit hostname resolves only to the exact known application address.", () => {
  const addresses = appAddresses({ places: [production], mates: [], ...unreadServices });
  expect(addressAt(addresses, "sprig.example")?.url).toBe("https://sprig.example");
  for (const host of ["sprig.example.other.test", "https://sprig.example", ""]) {
    expect(addressAt(addresses, host)).toBeUndefined();
  }
});

// witness: packages/client-runtime/src/zerops/appAddresses.ts | isBrowsableUrl(url) ? new URL(url).hostname : undefined → URL.parse(url)?.hostname
it("ZV421: Stage contributes an application address only when it has a public web address.", () => {
  for (const addresses of [[], [{ service: "web", url: "ftp://stage.sprig.example" }]]) {
    const listed = appAddresses({
      places: [{ ...stage, addresses }, production],
      mates: [wren],
      ...unreadServices,
    });
    expect(listed.some(({ place }) => place === "stage")).toBe(false);
  }
});

// witness: packages/client-runtime/src/zerops/appAddresses.ts | (tabCounts.get(address.tab) ?? 0) > 1 → (tabCounts.get(address.tab) ?? 0) > 2
it("ZV423: Addresses with the same short tab label include their hostnames so people can distinguish them.", () => {
  const addresses = appAddresses({
    places: [
      {
        ...production,
        addresses: [...production.addresses, { service: "api", url: "https://api.sprig.example" }],
      },
    ],
    mates: [],
    ...unreadServices,
  });
  expect(addresses.map(({ tab }) => tab)).toEqual([
    "Production v1.8.0 · sprig.example",
    "Production v1.8.0 · api.sprig.example",
  ]);
});
