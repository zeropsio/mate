import { expect, it } from "vite-plus/test";
import type { ZeropsMateCopies } from "@t3tools/contracts";
import type { HqChange } from "@t3tools/shared/hqChanges";

import { answersOf, offered } from "./addressAnswers.ts";
import {
  appAddresses,
  mateAddressSites,
  reviewAddresses,
  type AppAddressesInput,
} from "./appAddresses.ts";
import { draftAddress } from "./draftAddress.ts";
import type { AddressVersion } from "./mateAddresses.ts";
import { sitesCopyLiterals, sitesDraftLiterals, standingLiterals } from "./standingLiterals.ts";

const emptyInput: AppAddressesInput = {
  places: [],
  mates: [],
  services: {},
  addressTime: () => undefined,
};
const preview = {
  place: "preview",
  projectId: "sprig-wren",
  service: "webstage",
  host: "preview.sprig.example",
} as const;
const runtimeAddresses = [
  preview,
  { place: "stage", projectId: "sprig-stage", service: "web", host: "stage.sprig.example" },
  { place: "production", projectId: "sprig-prod", service: "web", host: "sprig.example" },
] as const;
const deployed = { id: "deploy-7", source: "CLI" };
type Runtime = Omit<NonNullable<AppAddressesInput["services"][string]>[number], "name">;

function runtimeAnswers(runtime: Runtime) {
  return runtimeAddresses.map((address) =>
    answersOf(address, {
      ...emptyInput,
      services: {
        [address.projectId]: [
          { name: "worker", status: "ACTIVE", activeAppVersion: deployed },
          { ...runtime, name: address.service },
        ],
      },
    }),
  );
}

// witness: packages/client-runtime/src/zerops/addressAnswers.ts | if (runtime === undefined) return "unknown"; → if (runtime === undefined) return "empty";
it("ZV424: An address whose service has not been read is unknown.", () => {
  for (const address of runtimeAddresses) {
    expect(answersOf(address, emptyInput)).toBe("unknown");
    expect(
      answersOf(address, {
        ...emptyInput,
        services: { [address.projectId]: [{ name: "worker", status: "STOPPED" }] },
      }),
    ).toBe("unknown");
  }
});

// witness: packages/client-runtime/src/zerops/addressAnswers.ts | return runtime.status === "ACTIVE" ? "serves" : "unknown"; → return "serves";
it("ZV456: A deployed Preview, Stage or Production runtime serves when it is active.", () => {
  expect(runtimeAnswers({ status: "ACTIVE", activeAppVersion: deployed })).toEqual([
    "serves",
    "serves",
    "serves",
  ]);
  expect(runtimeAnswers({ status: "STARTING", activeAppVersion: deployed })).toEqual([
    "unknown",
    "unknown",
    "unknown",
  ]);
});

// witness: packages/client-runtime/src/zerops/addressAnswers.ts | if (runtime.status === "READY_TO_DEPLOY") return "empty"; → if (runtime.status === "READY_TO_DEPLOY") return "unknown";
it("ZV457: A Preview, Stage or Production runtime waiting for its first deploy is empty.", () => {
  expect(runtimeAnswers({ status: "READY_TO_DEPLOY", activeAppVersion: deployed })).toEqual([
    "empty",
    "empty",
    "empty",
  ]);
});

// witness: packages/client-runtime/src/zerops/addressAnswers.ts | if (version == null || version.source === "NONE") return "empty"; → if (version == null) return "empty";
it("ZV458: An active runtime without a deployed version is empty.", () => {
  for (const runtime of [
    { status: "ACTIVE" },
    { status: "ACTIVE", activeAppVersion: null },
    { status: "ACTIVE", activeAppVersion: { id: "placeholder", source: "NONE" } },
  ]) {
    expect(runtimeAnswers(runtime)).toEqual(["empty", "empty", "empty"]);
  }
});

// witness: packages/client-runtime/src/zerops/addressAnswers.ts | if (runtime.status === "STOPPED") return "stopped"; → if (runtime.status === "STOPPED") return "empty";
it("ZV459: A stopped runtime reports that it is stopped regardless of its version.", () => {
  expect(runtimeAnswers({ status: "STOPPED", activeAppVersion: deployed })).toEqual([
    "stopped",
    "stopped",
    "stopped",
  ]);
  expect(runtimeAnswers({ status: "STOPPED", activeAppVersion: null })).toEqual([
    "stopped",
    "stopped",
    "stopped",
  ]);
});

const classic = {
  ...preview,
  place: "draft",
  service: "webdev",
  host: "dev.sprig.example",
} as const;
const pooled = { ...classic, service: "web-8", host: "draft.sprig.example" } as const;
const webServer = {
  name: "web",
  status: "running",
  url: "https://dev.sprig.example",
  readAt: "2026-12-01T08:03:00.000Z",
};

function copiesInput(value: ZeropsMateCopies): AppAddressesInput {
  return {
    ...emptyInput,
    mates: [
      {
        projectId: preview.projectId,
        name: "Wren",
        sites: [],
        deployments: new Map(),
        copies: {
          state: "known",
          value,
          asOf: { ordinal: 1, atMs: 1 },
          coverage: "complete",
          freshness: { kind: "live" },
        },
      },
    ],
  };
}

// witness: packages/client-runtime/src/zerops/addressAnswers.ts | const servers = lease === undefined ? devServersOf(service, copies) : lease.devServers; → const servers = devServersOf(service, copies);
it("ZV460: A dev address serves when its own copy reports a running server at that host.", () => {
  const input = copiesInput({
    devServices: [{ hostname: classic.service, devServers: [webServer] }],
    leases: [
      {
        alias: pooled.service,
        pool: "webpool",
        state: "held",
        devServers: [{ ...webServer, url: "https://draft.sprig.example" }],
      },
    ],
  });
  expect(answersOf(classic, input)).toBe("serves");
  expect(answersOf(pooled, input)).toBe("serves");
});

// witness: packages/client-runtime/src/zerops/addressAnswers.ts | if (matching.some(({ status }) => status === "running")) return "serves"; → if (matching.some(({ status }) => status !== "starting")) return "serves";
it("ZV461: A dev address with a known nonserving or absent listener is empty.", () => {
  for (const devServers of [
    [],
    [{ ...webServer, url: undefined }],
    ...["stopped", "crashed"].map((status) => [
      { ...webServer, status },
      { ...webServer, url: "https://dev.sprig.example.other.test" },
      { ...webServer, port: 4000, url: undefined },
    ]),
  ]) {
    expect(
      answersOf(classic, copiesInput({ devServices: [{ hostname: classic.service, devServers }] })),
    ).toBe("empty");
  }
});

// witness: packages/client-runtime/src/zerops/addressAnswers.ts | if (servers === undefined) return "unknown"; → if (servers === undefined) return "empty";
it("ZV462: A dev address is unknown while its listener or serving status is unreported.", () => {
  expect(answersOf(classic, emptyInput)).toBe("unknown");
  expect(answersOf(classic, copiesInput({ devServices: [{ hostname: classic.service }] }))).toBe(
    "unknown",
  );
  for (const server of [
    { ...webServer, port: 4000, url: undefined },
    { ...webServer, status: "unknown" },
  ]) {
    expect(
      answersOf(
        classic,
        copiesInput({ devServices: [{ hostname: classic.service, devServers: [server] }] }),
      ),
    ).toBe("unknown");
  }
});

// witness: packages/client-runtime/src/zerops/addressAnswers.ts | ? server.port === routePort → ? server.port === routePort && server.url !== undefined
it("ZV470: A Draft route to a running classic dev port is offered even without the same published host.", () => {
  const change = {
    appId: "sprig",
    repo: classic.service,
    number: 8,
    mateProjectId: classic.projectId,
    title: "Add a guestbook",
    body: "",
    state: "open",
    branch: "guestbook",
    head: "d".repeat(40),
    mergedSha: null,
    landedHead: null,
    openedAt: webServer.readAt,
    mergedAt: null,
    closedAt: null,
    updatedAt: webServer.readAt,
    mergeability: "clean",
    behind: false,
    comments: 0,
    ...standingLiterals.ready,
  } satisfies HqChange;
  const routes = [
    { service: classic.service, port: 4000, host: classic.host, url: `https://${classic.host}` },
    {
      service: classic.service,
      port: 4001,
      host: "admin.sprig.example",
      url: "https://admin.sprig.example",
    },
  ];
  for (const url of [undefined, "https://webdev-4000.sprig.zerops.app"]) {
    const input = copiesInput({
      devServices: [
        {
          hostname: classic.service,
          branch: change.branch,
          devServers: [
            { ...webServer, port: 4000, url },
            { ...webServer, port: 4001, status: "stopped", url: undefined },
          ],
        },
      ],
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
        yourApp: { history: [change], preview: undefined, changes: undefined },
      });
      return { ...mate, sites };
    });
    const addresses = appAddresses({ ...input, mates });
    expect(addresses.map(({ host, answers }) => ({ host, answers }))).toEqual([
      { host: classic.host, answers: "serves" },
      { host: "admin.sprig.example", answers: "empty" },
    ]);
    expect(reviewAddresses(addresses, change, { draft: true }).draft?.url).toBe(routes[0]?.url);
    const page = `https://${classic.host}/guestbook`;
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

// witness: packages/client-runtime/src/zerops/addressAnswers.ts | status === "stopped" || status === "crashed" → status === "starting" || status === "stopped" || status === "crashed"
it("ZV471: A held Draft's published address remains offered while its dev server is still reported as starting.", () => {
  const { repo } = sitesDraftLiterals;
  const change = { ...sitesDraftLiterals.change, ...standingLiterals.ready, number: 10 };
  const host = "webpool-abcd-4002.prg1.zerops.app";
  const url = `https://${host}`;
  const readAt = "2026-12-01T20:06:45.361709508Z";
  const lease = {
    ...sitesCopyLiterals.running[0]!,
    alias: "webpool-9",
    pool: "webpool",
    unverified: false,
    devServersReadAt: readAt,
    devServers: [{ name: "webpool", port: 3999, status: "starting", url, readAt }],
  };
  const input = copiesInput({ devServices: [], leases: [lease] });
  expect(answersOf({ ...pooled, service: lease.alias, host }, input)).toBe("unknown");

  const mates = input.mates.map((mate) => {
    const { sites } = mateAddressSites({
      ...mate,
      routes: [],
      hostnames: [lease.pool],
      controlPlane: undefined,
      pools: [lease.pool],
      leases: [lease],
      poolPairs: undefined,
      repositories: [repo],
      yourApp: { history: [change], preview: undefined, changes: undefined },
    });
    return { ...mate, sites };
  });
  const addresses = appAddresses({ ...input, mates });
  expect(reviewAddresses(addresses, change, { draft: true }).draft).toMatchObject({
    url,
    answers: "unknown",
  });
  expect(
    draftAddress({
      url,
      groupId: change.appId,
      addresses,
      handovers: new Map([[host, [{ change, at: Date.parse(readAt) }]]]),
      changes: [change],
    }),
  ).toMatchObject({ kind: "live", href: url });
});

const birth = { role: "preview", standing: { kind: "birth" } } as const;
const beforeAcceptance = ["Preview", "nothing accepted yet"];
const addressOnly = ["Preview"];

function firstPreview(
  runtime: Runtime | undefined,
  standing: Extract<AddressVersion, { role: "preview" }>["standing"] = birth.standing,
) {
  return appAddresses({
    ...emptyInput,
    mates: [
      {
        projectId: preview.projectId,
        name: "Wren",
        sites: [
          {
            kind: "preview",
            service: preview.service,
            url: `https://${preview.host}`,
            observation: undefined,
            standing,
          },
        ],
        deployments: new Map(),
      },
    ],
    services:
      runtime === undefined ? {} : { [preview.projectId]: [{ name: preview.service, ...runtime }] },
    addressTime: (at) => at?.slice(11, 16),
  });
}

// witness: packages/client-runtime/src/zerops/appAddresses.ts | kind === "birth" && answers === "serves" → kind === "birth" && answers === "unknown"
it("ZV463: The first deployed Preview is offered with a first-build line.", () => {
  const empty = firstPreview({ status: "READY_TO_DEPLOY", activeAppVersion: null });
  expect(empty.map(({ answers }) => answers)).toEqual(["empty"]);
  expect(empty.filter(offered)).toHaveLength(0);

  const active = firstPreview({ status: "ACTIVE", activeAppVersion: deployed }).filter(offered);
  expect(active.map(({ answers }) => answers)).toEqual(["serves"]);
  expect(active[0]?.line).toHaveLength(beforeAcceptance.length);
  expect(active[0]?.line[0]).toBe(addressOnly[0]);
  expect(active[0]?.line).not.toEqual(beforeAcceptance);
});

// witness: packages/client-runtime/src/zerops/appAddresses.ts | answers === "empty" && (kind === "birth" || kind === "unknown") → answers === "empty" && kind === "birth"
it("ZV464: An empty Preview before acceptance uses the same line whether HQ has a placement or not.", () => {
  const unplaced = { kind: "unknown" } as const;
  const empty = { status: "READY_TO_DEPLOY", activeAppVersion: null } as const;
  expect(firstPreview(empty)[0]?.line).toEqual(beforeAcceptance);
  expect(firstPreview(empty, unplaced)[0]?.line).toEqual(beforeAcceptance);
  expect(firstPreview(undefined, unplaced)[0]?.line).toEqual(addressOnly);
});

const placedPreviews = [
  [{ role: "preview", standing: { kind: "version", has: undefined } }, addressOnly],
  [
    { role: "preview", standing: { kind: "work", title: "Guestbook" } },
    ["Preview", "Guestbook", "built while working", "not accepted"],
  ],
  [
    { role: "preview", standing: { kind: "unpassed", failed: true, at: webServer.readAt } },
    ["Preview", "did not pass", "08:03"],
  ],
] as const satisfies ReadonlyArray<readonly [AddressVersion, ReadonlyArray<string>]>;

// witness: packages/client-runtime/src/zerops/appAddresses.ts | if (answers === "stopped") return [...line, "stopped"]; → if (answers === "stopped") return line;
it("ZV465: A stopped Preview keeps its placement line and adds its stopped state.", () => {
  for (const [version, line] of [[birth, beforeAcceptance], ...placedPreviews] as const) {
    const stopped = firstPreview({ status: "STOPPED" }, version.standing)[0]?.line;
    expect(stopped?.slice(0, -1)).toEqual(line);
    expect(stopped).toHaveLength(line.length + 1);
  }
});

// witness: packages/client-runtime/src/zerops/appAddresses.ts | kind === "birth" && answers === "serves" → answers === "serves"
it("ZV466: A serving Preview preserves the line for its accepted, working or unpassed version.", () => {
  for (const [version, line] of placedPreviews) {
    expect(
      firstPreview({ status: "ACTIVE", activeAppVersion: deployed }, version.standing)[0]?.line,
    ).toEqual(line);
  }
});
