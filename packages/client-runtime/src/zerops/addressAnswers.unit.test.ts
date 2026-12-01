import { expect, it } from "vite-plus/test";
import type { ZeropsMateCopies } from "@t3tools/contracts";

import { answersOf, offered } from "./addressAnswers.ts";
import { appAddresses, type AppAddressesInput } from "./appAddresses.ts";
import type { AddressVersion } from "./mateAddresses.ts";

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

// witness: packages/client-runtime/src/zerops/addressAnswers.ts | status === "running" && → status !== "starting" &&
it("ZV461: A dev address with a read and no running server on its host is empty.", () => {
  for (const devServers of [
    [],
    [
      { ...webServer, status: "stopped" },
      { ...webServer, url: "https://dev.sprig.example.other.test" },
    ],
  ]) {
    expect(
      answersOf(classic, copiesInput({ devServices: [{ hostname: classic.service, devServers }] })),
    ).toBe("empty");
  }
});

// witness: packages/client-runtime/src/zerops/addressAnswers.ts | if (servers === undefined) return "unknown"; → if (servers === undefined) return "empty";
it("ZV462: A dev address stays unknown until zcp has read its dev servers.", () => {
  expect(answersOf(classic, emptyInput)).toBe("unknown");
  expect(answersOf(classic, copiesInput({ devServices: [{ hostname: classic.service }] }))).toBe(
    "unknown",
  );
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
