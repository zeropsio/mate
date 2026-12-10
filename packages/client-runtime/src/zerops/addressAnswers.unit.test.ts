import { expect, it } from "vite-plus/test";
import type { ZeropsMateCopies } from "@t3tools/contracts";
import type { HqChange, HqRun } from "@t3tools/shared/hqChanges";

import {
  classicDevRead,
  draft10Read,
  knownCopies,
  pooledDraftRead,
  previewStageRead,
  runtimeRead,
} from "./__fixtures__/addressFacts.ts";
import { answersOf } from "../data/projections/place/addressAnswers.ts";
import {
  appAddresses,
  mateAddressSites,
  type AddressVersion,
  type AppAddressesInput,
} from "../data/projections/place/appAddresses.ts";
import { draftAddress, reviewAddresses } from "./draftAddress.ts";
import { PHASE_WORDS } from "./phaseWords.ts";
import { sitesDraftLiterals, standingLiterals } from "./standingLiterals.ts";

const emptyInput: AppAddressesInput = {
  places: [],
  mates: [],
  services: {},
  formatMoment: () => undefined,
};
const preview = {
  place: "preview",
  projectId: previewStageRead.project.id,
  ...previewStageRead.route,
} as const;
const runtimeAddresses = [
  { address: preview, runtime: previewStageRead.runtime },
  {
    address: {
      place: "stage",
      projectId: runtimeRead.stage.project.id,
      ...runtimeRead.stage.routes[0]!,
    },
    runtime: runtimeRead.stage.runtime,
  },
  {
    address: {
      place: "production",
      projectId: runtimeRead.production.project.id,
      ...runtimeRead.production.routes[0]!,
    },
    runtime: runtimeRead.production.runtime,
  },
] as const;
type Runtime = NonNullable<AppAddressesInput["services"][string]>[number];

function runtimeAnswers(read: (runtime: Runtime) => Runtime) {
  return runtimeAddresses.map(({ address, runtime }) =>
    answersOf(address, {
      ...emptyInput,
      services: { [address.projectId]: [classicDevRead.runtime, read(runtime)] },
    }),
  );
}

// witness: packages/client-runtime/src/data/projections/place/addressAnswers.ts | if (runtime === undefined) return "unknown"; → if (runtime === undefined) return "empty";
it("ZV424: An address whose service has not been read is unknown.", () => {
  for (const { address } of runtimeAddresses) {
    expect(answersOf(address, emptyInput)).toBe("unknown");
    expect(
      answersOf(address, {
        ...emptyInput,
        services: { [address.projectId]: [classicDevRead.runtime] },
      }),
    ).toBe("unknown");
  }
});

// witness: packages/client-runtime/src/data/projections/place/addressAnswers.ts | return runtime.status === "ACTIVE" ? "serves" : "unknown"; → return "serves";
it("ZV456: A deployed Preview, Stage or Production runtime serves when it is active.", () => {
  expect(runtimeAnswers((runtime) => runtime)).toEqual(["serves", "serves", "serves"]);
  expect(runtimeAnswers((runtime) => ({ ...runtime, status: "STARTING" }))).toEqual([
    "unknown",
    "unknown",
    "unknown",
  ]);
});

// witness: packages/client-runtime/src/data/projections/place/addressAnswers.ts | if (runtime.status === "READY_TO_DEPLOY") return "empty"; → if (runtime.status === "READY_TO_DEPLOY") return "unknown";
it("ZV457: A Preview, Stage or Production runtime waiting for its first deploy is empty.", () => {
  expect(runtimeAnswers((runtime) => ({ ...runtime, status: "READY_TO_DEPLOY" }))).toEqual([
    "empty",
    "empty",
    "empty",
  ]);
});

// witness: packages/client-runtime/src/data/projections/place/addressAnswers.ts | if (version == null) return "empty"; → if (version == null) return "unknown";
it("ZV458: An active runtime with no app version is empty.", () => {
  expect(runtimeAnswers((runtime) => ({ ...runtime, activeAppVersion: null }))).toEqual([
    "empty",
    "empty",
    "empty",
  ]);
  expect(runtimeAnswers(({ name, status }) => ({ name, status }))).toEqual([
    "empty",
    "empty",
    "empty",
  ]);
});

// witness: packages/client-runtime/src/data/projections/place/addressAnswers.ts | if (runtime.status === "STOPPED") return "stopped"; → if (runtime.status === "STOPPED") return "empty";
it("ZV459: A stopped runtime reports that it is stopped regardless of its version.", () => {
  expect(runtimeAnswers((runtime) => ({ ...runtime, status: "STOPPED" }))).toEqual([
    "stopped",
    "stopped",
    "stopped",
  ]);
  expect(
    runtimeAnswers((runtime) => ({ ...runtime, status: "STOPPED", activeAppVersion: null })),
  ).toEqual(["stopped", "stopped", "stopped"]);
});

const [classicRoute, otherClassicRoute] = classicDevRead.routes;
const classic = { ...classicRoute!, place: "draft", projectId: classicDevRead.project.id } as const;
const classicCopy = classicDevRead.value;
const classicServer = classicCopy.devServers![0]!;

function copiesInput(value: ZeropsMateCopies, projectId = classic.projectId): AppAddressesInput {
  return {
    ...emptyInput,
    mates: [
      {
        projectId,
        name: "Wren",
        sites: [],
        deployments: new Map(),
        copies: knownCopies(value),
      },
    ],
  };
}

// witness: packages/client-runtime/src/data/projections/place/addressAnswers.ts | const servers = lease === undefined ? devServersOf(service, copies) : lease.devServers; → const servers = devServersOf(service, copies);
it("ZV460: A dev address serves when its own copy reports a running server at that host.", () => {
  expect(answersOf(classic, copiesInput({ devServices: [classicCopy] }))).toBe("serves");
  const { value: lease } = pooledDraftRead;
  const host = new URL(lease.devServers![0]!.url!).hostname;
  const pooled = {
    place: "draft",
    projectId: preview.projectId,
    service: lease.alias,
    host,
  } as const;
  expect(answersOf(pooled, copiesInput({ leases: [lease] }, pooled.projectId))).toBe("serves");
});

// witness: packages/client-runtime/src/data/projections/place/addressAnswers.ts | if (matching.some(({ status }) => status === "running")) return "serves"; → if (matching.some(({ status }) => status !== "starting")) return "serves";
it("ZV461: A dev address with a known nonserving or absent listener is empty.", () => {
  for (const devServers of [
    [],
    [{ ...classicServer, port: undefined, url: undefined }],
    ...["stopped", "crashed"].map((status) => [
      { ...classicServer, status },
      { ...classicServer, url: `https://${classic.host}.other.test` },
      { ...classicServer, status, url: undefined },
    ]),
  ]) {
    expect(answersOf(classic, copiesInput({ devServices: [{ ...classicCopy, devServers }] }))).toBe(
      "empty",
    );
  }
});

// witness: packages/client-runtime/src/data/projections/place/addressAnswers.ts | if (servers === undefined) return "unknown"; → if (servers === undefined) return "empty";
it("ZV462: A dev address is unknown while its listener or serving status is unreported.", () => {
  expect(answersOf(classic, emptyInput)).toBe("unknown");
  const input = copiesInput({ devServices: [classicCopy] });
  const mate = input.mates[0]!;
  if (mate.copies?.state !== "known") throw new Error("Missing recorded copy");
  expect(
    answersOf(classic, {
      ...input,
      mates: [
        {
          ...mate,
          copies: {
            ...mate.copies,
            freshness: { kind: "stale", reason: { kind: "invalidated" }, sinceMs: 1 },
          },
        },
      ],
    }),
  ).toBe("unknown");
  expect(
    answersOf(classic, copiesInput({ devServices: [{ ...classicCopy, devServers: undefined }] })),
  ).toBe("unknown");
  for (const server of [
    { ...classicServer, url: undefined },
    { ...classicServer, status: "unknown" },
  ]) {
    expect(
      answersOf(classic, copiesInput({ devServices: [{ ...classicCopy, devServers: [server] }] })),
    ).toBe("unknown");
  }
});

// witness: packages/client-runtime/src/data/projections/place/addressAnswers.ts | ? server.port === routePort → ? server.port === routePort && server.url !== undefined
it("ZV470: A Draft route to a running classic dev port is offered even without the same published host.", () => {
  const change = {
    appId: "sprig",
    repos: [
      {
        repo: classic.service,
        head: "d".repeat(40),
        mergedSha: null,
        landedHead: null,
        mergeability: "clean",
        behind: false,
      },
    ],
    number: 8,
    mateProjectId: classic.projectId,
    title: "Add a guestbook",
    body: "",
    state: "open",
    branch: classicCopy.branch,
    openedAt: classicServer.readAt,
    mergedAt: null,
    closedAt: null,
    updatedAt: classicServer.readAt,
    comments: 0,
    ...standingLiterals.ready,
  } satisfies HqChange;
  const custom = { ...classicRoute!, host: "dev.sprig.example", url: "https://dev.sprig.example" };
  const routes = [custom, otherClassicRoute!];
  for (const server of [classicServer, { ...classicServer, url: undefined }]) {
    const input = copiesInput({
      devServices: [{ ...classicCopy, devServers: [server] }],
    });
    const mates = input.mates.map((mate) => {
      const { sites } = mateAddressSites({
        ...mate,
        routes,
        hostnames: [classic.service],
        controlPlane: undefined,
        pools: undefined,
        leases: undefined,
        poolPairs: undefined,
        yourApp: { history: [change], runs: undefined, changes: undefined },
      });
      return { ...mate, sites };
    });
    const addresses = appAddresses({ ...input, mates });
    expect(addresses.map(({ host, answers }) => ({ host, answers }))).toEqual([
      { host: custom.host, answers: "serves" },
    ]);
    expect(reviewAddresses(addresses, change, { draft: true }).draft?.url).toBe(custom.url);
    const page = `${custom.url}/guestbook`;
    expect(
      draftAddress({
        url: page,
        groupId: change.appId,
        addresses,
        handovers: new Map(),
        changes: [change],
      }),
    ).toMatchObject({ kind: "live", href: page });
  }
});

// witness: packages/client-runtime/src/data/projections/place/appAddresses.ts | if (place === "draft" && !isListed(stands)) return; → if (place === "draft" && stands.answers === "empty") return;
it("ZV471: A held Draft's published address stays out of the list until its dev server serves.", () => {
  const { value: lease } = draft10Read;
  const { repo } = sitesDraftLiterals;
  const change = {
    ...sitesDraftLiterals.change,
    ...standingLiterals.ready,
    number: 10,
    branch: lease.branch,
  };
  const url = lease.devServers![0]!.url!;
  const host = new URL(url).hostname;
  const input = copiesInput({ devServices: [], leases: [lease] }, change.mateProjectId);
  expect(
    answersOf(
      { place: "draft", projectId: change.mateProjectId, service: lease.alias, host },
      input,
    ),
  ).toBe("unknown");

  // The incident extract kept the server read. The review also needs a checkout identity.
  const checkout = { ...lease, acquiredAt: change.openedAt, repo: repo.url };
  const mates = input.mates.map((mate) => {
    const { sites } = mateAddressSites({
      ...mate,
      routes: [],
      hostnames: [lease.pool],
      controlPlane: undefined,
      pools: [lease.pool],
      leases: [checkout],
      poolPairs: undefined,
      repositories: [repo],
      yourApp: { history: [change], runs: undefined, changes: undefined },
    });
    return { ...mate, sites };
  });
  const addresses = appAddresses({ ...input, mates });
  expect(addresses).toEqual([]);
  expect(reviewAddresses(addresses, change, { draft: true }).draft).toBeUndefined();
  expect(
    draftAddress({
      url,
      groupId: change.appId,
      addresses,
      handovers: new Map([[host, [{ change, at: Date.parse(lease.devServersReadAt!) }]]]),
      changes: [change],
    }),
  ).toMatchObject({ kind: "unavailable" });
});

// witness: packages/client-runtime/src/data/projections/place/appAddresses.ts | const draftUrl = url ?? reported?.[0]?.url ?? asleep?.address; → const draftUrl = url ?? reported?.[0]?.url;
it("ZV598: A Draft whose dev copy's pool sleeps, of a Mate that wakes dev copies, stays listed asleep or waking by its dev run at the address it last served, not open, and is what its review opens; a Mate that cannot wake dev copies lists no asleep Draft; breaks: a person cannot open an asleep Draft to wake it, or opens its address before it runs and meets an error page", () => {
  const { value: held } = draft10Read;
  const { repo } = sitesDraftLiterals;
  const change = {
    ...sitesDraftLiterals.change,
    ...standingLiterals.ready,
    number: 10,
    branch: held.branch,
  };
  const url = held.devServers![0]!.url!;
  // A slept pool's copy is parked: it publishes no address of its own.
  const lease = { ...held, state: "parked" as const, acquiredAt: change.openedAt, repo: repo.url };
  const input = copiesInput({ devServices: [], leases: [lease] }, change.mateProjectId);
  const listed = (state: HqRun["state"], wakesDevCopies: boolean) => {
    const run: HqRun = {
      slot: "dev",
      repo: repo.name,
      part: "web",
      host: lease.alias,
      branch: change.branch,
      commit: null,
      address: url,
      state,
    };
    const mates = input.mates.map((mate) => ({
      ...mate,
      sites: mateAddressSites({
        ...mate,
        routes: [],
        hostnames: [lease.pool],
        controlPlane: undefined,
        pools: [lease.pool],
        leases: [lease],
        poolPairs: undefined,
        repositories: [repo],
        yourApp: { history: [change], runs: [run], changes: undefined },
        wakesDevCopies,
      }).sites,
    }));
    const addresses = appAddresses({ ...input, mates });
    return {
      addresses: addresses.map(({ url, place, open, sleep }) => ({ url, place, open, sleep })),
      opens: reviewAddresses(addresses, change, { draft: true }).draft?.url,
    };
  };
  expect({
    asleep: listed("asleep", true),
    waking: listed("waking", true),
    cannotWake: listed("asleep", false),
  }).toStrictEqual({
    asleep: {
      addresses: [{ url, place: "draft", open: false, sleep: "asleep" }],
      opens: url,
    },
    waking: {
      addresses: [{ url, place: "draft", open: false, sleep: "waking" }],
      opens: url,
    },
    cannotWake: { addresses: [], opens: undefined },
  });
});

function firstPreview(runtime: Runtime | undefined, version: AddressVersion) {
  const site =
    version.role === "main"
      ? ({ kind: "main" } as const)
      : ({ kind: "preview", change: 7, has: undefined } as const);
  return appAddresses({
    ...emptyInput,
    mates: [
      {
        projectId: preview.projectId,
        name: "Wren",
        sites: [{ ...site, service: preview.service, url: preview.url }],
        deployments: new Map(),
      },
    ],
    services: runtime === undefined ? {} : { [preview.projectId]: [runtime] },
    formatMoment: (at) => at?.slice(11, 16),
  });
}

const activePreview = previewStageRead.runtime;
const placedPreviews = [
  [{ role: "preview", has: undefined }, [PHASE_WORDS.preview]],
  [{ role: "main" }, [PHASE_WORDS.main]],
] as const satisfies ReadonlyArray<readonly [AddressVersion, ReadonlyArray<string>]>;

// witness: packages/client-runtime/src/data/projections/place/appAddresses.ts | ? [...line, "stopped"] → ? line
it("ZV465: A stopped Preview keeps its placement line and adds its stopped state.", () => {
  for (const [version, line] of placedPreviews) {
    const stopped = firstPreview({ ...activePreview, status: "STOPPED" }, version)[0]?.line;
    expect(stopped?.slice(0, -1)).toEqual(line);
    expect(stopped).toHaveLength(line.length + 1);
  }
});
