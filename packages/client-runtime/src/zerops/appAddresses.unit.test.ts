import { HqEnvironmentId, ProjectId } from "@t3tools/contracts";
import type { HqPreview } from "@t3tools/shared/hqChanges";
import { expect, it } from "vite-plus/test";

import {
  addressAt,
  addressAtUrl,
  appAddresses,
  appPlaceStops,
  appPlaceVersions,
  reviewAddresses,
  type AppAddressesInput,
  type AppPlaceAddressRead,
} from "./appAddresses.ts";
import { groupFlow } from "./groupFlow.ts";
import { deployedVersion } from "./groupRows.ts";
import { runVersionLiterals as L } from "./standingLiterals.ts";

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
it("ZV448: Production outside Mate keeps its line with or without a declared address", () => {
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

// witness: packages/client-runtime/src/zerops/appAddresses.ts | placed.number === look.version?.number → placed.number !== look.version?.number
it("ZV433: An accepted version's review opens only the Preview serving that version of its change on its Mate.", () => {
  const variant = (label: string, placement: Partial<HqPreview>) => ({
    ...preview,
    url: `https://${label}.sprig.example`,
    observation: { ...preview.observation, ...placement },
  });
  const addresses = appAddresses({
    places: [],
    mates: [
      {
        ...wren,
        sites: [
          preview,
          variant("newer", { version: 4 }),
          variant("other-change", { number: 13 }),
          variant("other-repo", { repo: "api" }),
          { ...variant("failed", {}), observation: { ...preview.observation, kind: "unpassed" } },
        ],
      },
      {
        ...wren,
        projectId: "sprig-finch",
        sites: [variant("finch", {})],
      },
    ],
    ...unreadServices,
  });
  const change = { mateProjectId: wren.projectId, repo: "web", number: 12 };
  const review = reviewAddresses(addresses, change, { draft: false, version: { number: 3 } });
  expect(review.previews.map(({ host }) => host)).toEqual(["preview.sprig.example"]);
  expect(review.draft).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/appAddresses.ts | offered(address) && → !offered(address) &&
it("ZV434: A first version offers its Draft site and work-built Preview only while each address is offered.", () => {
  const change = { mateProjectId: wren.projectId, repo: "web", number: 8 };
  const addresses = appAddresses({
    places: [],
    mates: [
      {
        ...wren,
        sites: [
          ...wren.sites,
          {
            ...preview,
            url: "https://work.sprig.example",
            observation: { repo: "web", part: "web", kind: "work", number: 8 },
            standing: { kind: "work", title: "An extra page" },
          },
        ],
      },
    ],
    ...unreadServices,
  });
  const review = reviewAddresses(addresses, change, { draft: true });
  expect(review.draft?.host).toBe("draft.sprig.example");
  expect(review.previews.map(({ host }) => host)).toEqual(["work.sprig.example"]);

  const refused = addresses.map((address) => ({
    ...address,
    answers: address.kind === "draft" ? ("stopped" as const) : ("empty" as const),
  }));
  expect(reviewAddresses(refused, change, { draft: true })).toEqual({
    draft: undefined,
    previews: [],
  });
});

// witness: packages/client-runtime/src/zerops/addressFirst.ts | return addressAt(list, new URL(url).hostname); → return addressAt(list, new URL(url).host);
it("ZV41: A web link resolves to the listed application address with its host, whatever its path, port or scheme", () => {
  const outside = {
    role: "production",
    projectId: undefined,
    name: undefined,
    addresses: production.addresses,
    outside: true,
    versionKey: undefined,
  } as const;
  const mailpit = {
    kind: "tool",
    service: "mailpit",
    url: "https://mailpit.sprig.example",
  } as const;
  const addresses = appAddresses({
    places: [outside],
    mates: [{ ...wren, sites: [...wren.sites, mailpit] }],
    ...unreadServices,
  });
  expect(addressAtUrl(addresses, "http://sprig.example:444/shop?a=1#top")?.kind).toBe("production");
  expect(addressAtUrl(addresses, "https://preview.sprig.example/mate/")?.kind).toBe("preview");
  expect(addressAtUrl(addresses, "https://draft.sprig.example/settings")?.kind).toBe("draft");
  expect(addressAtUrl(addresses, "https://mailpit.sprig.example/inbox")?.kind).toBe("tool");
});

// witness: packages/client-runtime/src/zerops/addressFirst.ts | if (!isBrowsableUrl(url)) return undefined; → if (URL.parse(url) === null) return undefined;
it("ZV42: A link with credentials, outside HTTP or to an unlisted host resolves to no application address", () => {
  const addresses = appAddresses({ places: [production], mates: [], ...unreadServices });
  for (const url of [
    "https://user:pass@sprig.example/",
    "ftp://sprig.example/",
    "https://sprig.example.other.test/",
    "invalid",
  ]) {
    expect(addressAtUrl(addresses, url)).toBeUndefined();
  }
  expect(addressAtUrl([], "https://sprig.example/")).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/appAddresses.ts | Number(right.mine === true) - Number(left.mine === true) → Number(left.mine === true) - Number(right.mine === true)
it("ZV432: Application addresses run from Draft through Production with the reader's Mates first within each place.", () => {
  const workspace = {
    kind: "service",
    service: "appdev",
    url: "https://appdev.sprig.example",
  } as const;
  const otherHost = { ...preview, service: "apistage", url: "https://api.sprig.example" };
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
    mates: [finch, { ...wren, mine: true, sites: [...wren.sites, workspace, otherHost] }],
    ...unreadServices,
  });
  expect(addresses.map(({ place, tab, host }) => [place, tab, host])).toEqual([
    ["draft", "Draft #8", "draft.sprig.example"],
    ["draft", "Draft · Wren", "appdev.sprig.example"],
    ["draft", "Draft #9", "draft.finch.sprig.example"],
    ["preview", "Preview · Wren v3 · preview.sprig.example", "preview.sprig.example"],
    ["preview", "Preview · Wren v3 · api.sprig.example", "api.sprig.example"],
    ["preview", "Preview · Finch v3", "preview.finch.sprig.example"],
    ["stage", "Stage", "stage.sprig.example"],
    ["production", "Production v1.8.0", "sprig.example"],
  ]);
  expect(addresses[0]?.line).toEqual(["Draft", "An extra page", "#8", "temporary"]);
  expect(addresses[3]?.line).toEqual([
    "Preview",
    "Polish the checkout",
    "version 3",
    "accepted 08:03",
  ]);
  expect(addresses[3]?.versionKey).toBe('["version","web",12,3,null,"deploy-12"]');
  expect(addresses[6]?.line).toEqual(["Stage", "Add a guestbook", "merged 08:03"]);
  expect(addresses[7]?.line).toEqual(["Production", "v1.8.0", "08:03"]);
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

// witness: packages/client-runtime/src/zerops/appAddresses.ts | const version = acceptedVersionOfRun(run, projectId, input.runVersions ?? []); → const version = input.runVersions?.[0]?.acceptedVersion;
it("ZV437: A running host stays open while HQ reads the accepted version and only the matching built tree supplies its name.", () => {
  const mate = { ...wren, projectId: L.change.mateProjectId, runs: [L.running] };
  const otherRepo = {
    ...L.change,
    repo: "other",
    acceptedVersion: { ...L.version, builtTree: "e".repeat(40), title: "Other version" },
  };
  const addresses = (runVersions: AppAddressesInput["runVersions"]) =>
    appAddresses({ places: [], mates: [mate], runVersions, ...unreadServices });
  const host = "colours.sprig.example";
  const before = addressAt(addresses(undefined), host);
  const after = addressAt(addresses([otherRepo, L.change]), host);
  expect(addresses(undefined).map(({ kind }) => kind)).toEqual(["running", "draft", "preview"]);
  expect(before).toMatchObject({
    kind: "running",
    url: L.running.parts[0]?.address,
    answers: "serves",
    versionKey: L.running.id,
  });
  expect(before?.line.join(" ")).not.toContain(L.version.title);
  expect(after?.line.join(" ")).toContain(L.version.title);
  expect([after?.key, after?.versionKey, after?.url]).toEqual([
    before?.key,
    before?.versionKey,
    before?.url,
  ]);
});
