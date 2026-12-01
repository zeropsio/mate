import { HqEnvironmentId, ProjectId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import {
  addressAt,
  appAddresses,
  appPlaceStops,
  appPlaceVersions,
  type AppAddressesInput,
  type AppPlaceAddressRead,
} from "./appAddresses.ts";
import { groupFlow } from "./groupFlow.ts";
import { deployedVersion } from "./groupRows.ts";

const at = "2026-12-01T08:03:00.000Z";
const addressTime: AppAddressesInput["addressTime"] = (at, prefix = "") =>
  at === undefined ? undefined : prefix + at.slice(11, 16);
const unreadServices = { services: {}, addressTime };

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
      target: { kind: "zerops", projectId: ProjectId.make("sprig-stage") },
    },
  ],
  merged: [
    { kind: "code", title: "The next merge", mergeCommitSha: incomingSha, mergedAt: at },
    {
      kind: "code",
      title: "Show notes by tag",
      mergeCommitSha: activeSha,
      mergedAt: "2026-12-01T14:02:00.000Z",
    },
  ],
};

// witness: packages/client-runtime/src/zerops/appAddresses.ts | const version = stop.state === "deploying" ? stop.activeWhileDeploying?.version : stop.version; → const version = stop.version;
it("ZV+1: A Stage building a new merge names the version its address still serves and uses its Zerops project for service evidence", () => {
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
        addresses: [{ service: "web", url: "https://stage.sprig.example" }],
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
  expect(appAddresses({ places, mates: [], ...unreadServices })).toMatchObject([
    {
      environmentId: "env-sprig-stage",
      projectId: "sprig-stage",
      versionKey: activeSha,
      line: ["Stage", "Show notes by tag", "merged 14:02"],
    },
  ]);
});

// witness: packages/client-runtime/src/zerops/appAddresses.ts | return [version.title?.trim() || "main", addressTime(version.at, "merged ")]; → return [version.title?.trim(), addressTime(version.at, "merged ")];
it("ZV+2: A Stage with an active commit and no matching merge says main even without a public address", () => {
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
            addresses: [],
          },
        ],
      },
      flow: undefined,
      productionSince: undefined,
    },
    () => "Stage",
  );
  expect(appPlaceVersions({ places, addressTime })).toMatchObject([{ line: ["Stage", "main"] }]);
  expect(appAddresses({ places, mates: [], ...unreadServices })).toEqual([]);
});

// witness: packages/client-runtime/src/zerops/appAddresses.ts | production.kind === "outside" → production.kind === "outside" && production.address !== null
it("ZV+3: Production outside Mate keeps its line with or without a declared address", () => {
  const url = "https://outside.sprig.example";
  for (const address of [url, null]) {
    const places = appPlaceStops(
      {
        groupFlow: { production: { kind: "outside", address }, stages: [] },
        flow: undefined,
        productionSince: undefined,
      },
      () => "Stage",
    );
    const line = ["Production", "outside Mate"];
    expect(appPlaceVersions({ places, addressTime })).toMatchObject([{ line }]);
    expect(appAddresses({ places, mates: [], ...unreadServices })).toMatchObject(
      address === null ? [] : [{ url: address, line }],
    );
  }
});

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
const wren: AppAddressesInput["mates"][number] = {
  projectId: "sprig-wren",
  name: "Wren",
  sites: [
    preview,
    {
      kind: "draft",
      service: "dev-8",
      url: "https://draft.sprig.example",
      change: { repo: "web", number: 8 },
      version: { role: "draft", title: "An extra page", number: 8 },
    },
  ],
  deployments: new Map([["web", "deploy-12"]]),
};

// witness: packages/client-runtime/src/zerops/appAddresses.ts | for (const kind of ["production", "stage"] as const) { → for (const kind of ["stage", "production"] as const) {
it("ZV419: Application addresses list Production, Stage, each Preview and each running Draft in that order with the version evidence for each address.", () => {
  const finch = {
    ...wren,
    projectId: "sprig-finch",
    name: "Finch",
    sites: [{ ...preview, url: "https://preview.finch.sprig.example" }],
  };
  const addresses = appAddresses({
    places: [stage, production],
    mates: [wren, finch],
    ...unreadServices,
  });
  expect(addresses.map(({ place, tab, host }) => [place, tab, host])).toEqual([
    ["production", "Production v1.8.0", "sprig.example"],
    ["stage", "Stage", "stage.sprig.example"],
    ["preview", "Preview · Wren v3", "preview.sprig.example"],
    ["preview", "Preview · Finch v3", "preview.finch.sprig.example"],
    ["draft", "Draft #8", "draft.sprig.example"],
  ]);
  expect(addresses[0]?.line).toEqual(["Production", "v1.8.0", "08:03"]);
  expect(addresses[1]?.line).toEqual(["Stage", "Add a guestbook", "merged 08:03"]);
  expect(addresses[2]?.line).toEqual([
    "Preview",
    "Polish the checkout",
    "version 3",
    "accepted 08:03",
  ]);
  expect(addresses[2]?.versionKey).toBe('["version","web",12,3,null,"deploy-12"]');
  expect(addresses[4]?.line).toEqual(["Draft", "An extra page", "#8", "temporary"]);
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
    expect(listed.map(({ place }) => place)).toEqual(["production", "preview", "draft"]);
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
