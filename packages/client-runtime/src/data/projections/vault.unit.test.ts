import { expect, it } from "vite-plus/test";

import heldAnswers from "../__fixtures__/heldAnswers.json" with { type: "json" };
import { membershipInputs } from "../__fixtures__/membership.ts";
import {
  liveServices,
  liveZerops,
  ORG,
  processValue,
  zeropsVersion,
} from "../__fixtures__/account.ts";
import { placementsScope } from "../families/hqNavigation.ts";
import { historyScope, runningScope } from "../families/process.ts";
import { projectVariablesFamily, projectVariablesScope } from "../families/projectVariables.ts";
import { projectsServicesScope } from "../families/service.ts";
import { serviceVariableFamily, serviceVariablesScope } from "../families/serviceVariables.ts";
import type { ServiceStatus } from "../../zerops/platformStatus.ts";
import { emptyAccount, type AccountState, type ScopeKey } from "../model.ts";
import { reduceAccount, type AccountInput, type Row } from "../reducer.ts";
import { readsOfState } from "../store.ts";
import { vault } from "./vault.ts";
import {
  vaultChangesSince,
  vaultImpact,
  vaultNote,
  vaultRemoval,
  vaultRestarts,
} from "./vaultChanges.ts";
import type { VaultView } from "./vaultModel.ts";

const PROJECT = "p1";
const SHARED_SCOPE = projectVariablesScope(ORG, PROJECT);
const SERVICES_SCOPE = serviceVariablesScope(ORG, PROJECT);

const runtime = (id: string, name: string) => ({
  id,
  projectId: PROJECT,
  name,
  serviceStackTypeInfo: { serviceStackTypeCategory: "USER" },
  base: "ubuntu/nodejs@22",
});
const SERVICES = [
  runtime("s-app", "appdev"),
  runtime("s-stage", "appstage"),
  {
    id: "s-db",
    projectId: PROJECT,
    name: "db",
    serviceStackTypeInfo: { serviceStackTypeCategory: "STANDARD" },
    base: "postgresql@17",
  },
  {
    id: "s-zcp",
    projectId: PROJECT,
    name: "zcp",
    serviceStackTypeInfo: { serviceStackTypeCategory: "USER" },
    base: "zcp@1",
  },
  {
    id: "s-build",
    projectId: PROJECT,
    name: "buildappdevv1790258582",
    status: "STOPPED" as const,
    serviceStackTypeInfo: { serviceStackTypeCategory: "BUILD" },
  },
];

const T = (hour: number) => `2026-10-07T${String(hour).padStart(2, "0")}:00:00Z`;

/** Finished processes: appdev deployed at 10, appstage restarted at 12; the project's newest deploy at 10. */
const PROCESSES = [
  {
    id: "deploy",
    projectId: PROJECT,
    status: "FINISHED" as const,
    actionName: "stack.build",
    serviceStackIds: ["s-app"],
    finished: T(10),
  },
  {
    id: "restart",
    projectId: PROJECT,
    status: "FINISHED" as const,
    actionName: "stack.restart",
    serviceStackIds: ["s-stage"],
    finished: T(12),
  },
  {
    id: "failed-restart",
    projectId: PROJECT,
    status: "FAILED" as const,
    actionName: "stack.restart",
    serviceStackIds: ["s-app"],
    finished: T(14),
  },
  {
    id: "variables",
    projectId: PROJECT,
    status: "FINISHED" as const,
    actionName: "stack.updateUserData",
    serviceStackIds: ["s-app"],
    finished: T(15),
  },
];

let rowId = 0;
const env = (
  key: string,
  content: string | null,
  patch: Readonly<Record<string, unknown>> = {},
) => ({
  id: `e-${(rowId += 1)}`,
  key,
  content,
  type: "USER",
  editable: true,
  sensitive: false,
  created: T(8),
  lastUpdate: T(8),
  ...patch,
});
const userData = (
  serviceStackId: string,
  key: string,
  content: string | null,
  patch: Readonly<Record<string, unknown>> = {},
) => ({ ...env(key, content, patch), serviceStackId });
const entry = (serviceStackId: string, key: string, template: string) =>
  userData(serviceStackId, key, template, { editable: false });
const system = (serviceStackId: string, key: string, content: string | null, sensitive = false) =>
  userData(serviceStackId, key, content, { type: "SYSTEM", editable: false, sensitive });

const SHARED_ROWS = [
  env("LOG_LEVEL", "info", { lastUpdate: T(11) }),
  env("STRIPE_KEY", "REDACTED", { sensitive: true, created: T(11), lastUpdate: T(11) }),
  env("OLD_FLAG", "1"),
  env("zeropsSubdomainHost", "abc.zerops.app", { type: "SYSTEM", editable: false }),
];
const RESOLVED_ROWS = [
  system("s-app", "hostname", "appdev"),
  system("s-app", "PATH", "/usr/bin"),
  userData("s-app", "API_TOKEN", null, { sensitive: true, lastUpdate: T(9) }),
  entry("s-app", "LOG", "${LOG_LEVEL}"),
  entry("s-app", "TOKEN", "${API_TOKEN}"),
  entry("s-app", "DB_PASS", "${db_password}"),
  entry("s-app", "HOST", "${hostname}"),
  entry("s-app", "CONTAINER_HOST", "${zcp_hostname}"),
  entry("s-stage", "LOG", "${LOG_LEVEL}"),
  system("s-db", "password", "REDACTED", true),
  system("s-db", "user", "db"),
  system("s-db", "projectId", PROJECT),
  system("s-db", "ZEROPS_DEBUG_X", "1"),
  system("s-zcp", "hostname", "zcp"),
  userData("s-zcp", "ZCP_SECRET", "plain"),
  system("s-build", "hostname", "build"),
];

const SERVICE_ROWS = [
  ...RESOLVED_ROWS,
  entry("s-app", "SELF", "${SELF}"),
  entry("s-app", "GONE", "${NOPE}"),
];

const event = (key: string, streamEvent: object): AccountInput =>
  ({ kind: "stream", key, now: 0, event: streamEvent }) as AccountInput;

/** A demanded scope answered once with these rows, committed whole. */
const committed = (scope: ScopeKey, rows: ReadonlyArray<Row>): ReadonlyArray<AccountInput> => [
  event(scope, { kind: "demand", demanded: true }),
  event(scope, { kind: "attempt" }),
  event(scope, { kind: "handshake" }),
  { kind: "baseline-begin", scope, generation: 1 },
  {
    kind: "baseline-commit",
    scope,
    generation: 1,
    via: "zerops-realtime",
    members: rows.map((row) => row.id),
    rows,
  },
  event(scope, { kind: "baseline-committed" }),
];

/** A vault scope answered: its rows decoded as the adapter decodes them. */
const answered = (
  scope: ScopeKey,
  family: "projectVariables" | "serviceVariable",
  items: ReadonlyArray<unknown>,
): ReadonlyArray<AccountInput> => {
  const decode = (family === "projectVariables" ? projectVariablesFamily : serviceVariableFamily)
    .zeropsReads!.decode;
  return committed(
    scope,
    items.flatMap((item): Row[] => {
      const row = decode(item);
      return row === null
        ? []
        : [
            {
              family,
              id: row.id,
              value: row.value,
              revision: { kind: "zerops", version: null },
            } as Row,
          ];
    }),
  );
};

const viewOf = (...inputs: ReadonlyArray<ReadonlyArray<AccountInput>>): VaultView => {
  const state = inputs
    .flat()
    .reduce<AccountState>((current, input) => reduceAccount(current, input).state, emptyAccount);
  return vault.derive(readsOfState(state), { orgId: ORG, projectId: PROJECT });
};

const base = [
  ...liveZerops({ running: [], projects: [{ id: PROJECT }], services: SERVICES }),
  ...membershipInputs("ADMIN"),
  ...committed(
    historyScope(ORG, PROJECT),
    PROCESSES.map((process): Row => ({
      family: "process",
      id: process.id,
      value: processValue(process),
      revision: { kind: "zerops", version: 1 },
    })),
  ),
];
const sharedAnswer = answered(SHARED_SCOPE, "projectVariables", [
  { id: PROJECT, items: SHARED_ROWS },
]);
const servicesAnswer = answered(SERVICES_SCOPE, "serviceVariable", SERVICE_ROWS);

const valueOf = (view: VaultView, id: string, key: string) =>
  view.scopes.find((each) => each.id === id)!.values.find((each) => each.key === key)!;

// witness: packages/client-runtime/src/data/projections/vault.ts | : coverage.includes("unknown") || shared === "unknown" → : coverage.includes("unknown")
it("PJ-VAULTUNREAD: A project whose shared values are not read leaves the vault unread; breaks: the vault says ready and shows the project as holding no shared values", () => {
  const view = viewOf(base, committed(SHARED_SCOPE, []), servicesAnswer);
  expect(view.status).toBe("unread");
  expect(view.complete).toBe(false);
});

// witness: packages/client-runtime/src/data/projections/vault.ts | servicesComplete; → true;
it("PJ-VAULTWITHHELD: A withheld service variable leaves the vault incomplete and keeps its other values visible; breaks: a hidden row reads as a missing variable", () => {
  const row = userData("s-app", "API_TOKEN", null, { sensitive: true });
  const listed = answered(SERVICES_SCOPE, "serviceVariable", [row]);
  const before = viewOf(base, sharedAnswer, listed);
  expect(before.complete).toBe(true);
  const after = viewOf(base, sharedAnswer, listed, [
    { kind: "access", family: "serviceVariable", id: row.id, access: "denied" },
  ]);
  expect(after.complete).toBe(false);
  expect(valueOf(after, "shared", "LOG_LEVEL").value).toBe("info");
});

// witness: packages/client-runtime/src/data/projections/vault.ts | `${holder?.ref.hostname ?? ""}:${key}` → key
it("PJ-VAULTLEFT: An empty value HQ keeps as left empty says so, a service's under its own name and in any case, where one nobody left empty, another service's and one given since do not; breaks: the vault asks for a value a person said stays empty, or no longer asks for one that is missing", () => {
  const placed: Row = {
    family: "placement",
    id: PROJECT,
    revision: { kind: "hq", version: 1 },
    value: {
      projectId: PROJECT,
      appId: "shop",
      name: "Shop production",
      kind: "production",
      mate: null,
      person: {},
      leftEmpty: ["blank_shared", "GIVEN_SINCE", "appdev:BLANK_OWN"],
    },
  } as unknown as Row;
  const view = viewOf(
    base,
    committed(placementsScope(ORG), [placed]),
    answered(SHARED_SCOPE, "projectVariables", [
      {
        id: PROJECT,
        items: [env("BLANK_SHARED", ""), env("GIVEN_SINCE", "1"), env("FORGOTTEN", "")],
      },
    ]),
    answered(SERVICES_SCOPE, "serviceVariable", [
      ...SERVICE_ROWS,
      userData("s-app", "BLANK_OWN", ""),
      userData("s-stage", "BLANK_OWN", ""),
      userData("s-stage", "BLANK_SHARED", ""),
    ]),
  );
  expect(
    view.scopes.flatMap(({ id, values }) =>
      values.filter((value) => value.leftEmpty).map(({ key }) => [id, key]),
    ),
  ).toEqual([
    ["shared", "BLANK_SHARED"],
    ["s-app", "BLANK_OWN"],
  ]);
});

// witness: packages/client-runtime/src/data/projections/vault.ts | ? { leftEmpty: true } → ? {}
it("PJ-VAULTHELD: The Vault shows of every place HQ's recorded answers name what HQ answers: a value a person gave or references, one left empty as left so, one missing as no value, and what Zerops or the recipe holds in no value's row; breaks: the Vault asks for a value HQ says is there, or HQ asks for one the Vault shows", () => {
  interface Recorded {
    readonly place: string;
    readonly unread?: boolean;
    readonly shared?: ReadonlyArray<object>;
    readonly services?: Readonly<Record<string, ReadonlyArray<object>>>;
    readonly asks: ReadonlyArray<{
      readonly service?: string;
      readonly key: string;
      readonly answer: {
        readonly state: string;
        readonly by?: string;
        readonly shared?: boolean;
        readonly empty?: boolean;
        readonly as?: string;
        readonly noService?: boolean;
      };
    }>;
  }
  const places = heldAnswers.places as ReadonlyArray<Recorded>;
  const shown = (place: Recorded) => {
    const rows = (list: ReadonlyArray<object> | undefined) =>
      (list ?? []).map((row) => {
        const { empty, refs, ...rest } = row as { empty?: boolean; refs?: ReadonlyArray<string> };
        const content = refs === undefined ? "x" : refs.map((ref) => `\${${ref}}`).join("");
        return { ...env("", empty === true ? "" : content), ...rest };
      });
    const services = Object.entries(place.services ?? {}).map(([name, list]) => ({
      name,
      list: rows(list),
    }));
    // HQ tells the Vault which names stand empty on purpose, a person's word and the recipe's.
    const leftEmpty = place.asks
      .filter(({ answer }) => answer.state === "left_empty")
      .map((ask) => (ask.service === undefined ? ask.key : `${ask.service}:${ask.key}`));
    const placed = {
      family: "placement",
      id: PROJECT,
      revision: { kind: "hq", version: 1 },
      value: { projectId: PROJECT, appId: "shop", kind: "production", person: {}, leftEmpty },
    } as unknown as Row;
    return viewOf(
      liveZerops({
        running: [],
        projects: [{ id: PROJECT }],
        services: services.map(({ name }) => runtime(`s-${name}`, name)),
      }),
      membershipInputs("ADMIN"),
      committed(placementsScope(ORG), [placed]),
      ...(place.unread === true
        ? []
        : [
            answered(SHARED_SCOPE, "projectVariables", [
              { id: PROJECT, items: rows(place.shared) },
            ]),
            answered(
              SERVICES_SCOPE,
              "serviceVariable",
              services.flatMap(({ name, list }) =>
                list.map((row) => ({ ...row, serviceStackId: `s-${name}` })),
              ),
            ),
          ]),
    );
  };
  for (const place of places) {
    const view = shown(place);
    if (place.unread === true) {
      expect(view.status).toBe("unread");
      continue;
    }
    for (const { key, answer, service } of place.asks) {
      if (answer.noService === true) continue;
      const scope = service !== undefined && answer.shared !== true ? `s-${service}` : "shared";
      const row = view.scopes
        .find(({ id }) => id === scope)
        ?.values.find((value) => value.key === (answer.as ?? key));
      const said =
        row === undefined
          ? "no row"
          : row.value !== ""
            ? "value"
            : row.leftEmpty === true
              ? "left empty"
              : "empty";
      const wanted =
        answer.state === "left_empty"
          ? "left empty"
          : answer.empty === true
            ? "empty"
            : answer.state === "held" && (answer.by === "person" || answer.by === "reference")
              ? "value"
              : "no row";
      expect([place.place, scope, key, said]).toEqual([place.place, scope, key, wanted]);
    }
  }
});

// witness: packages/client-runtime/src/data/projections/vault.ts | === "complete" ? {} : { leftEmpty: "unread" } → === "complete" ? {} : {}
it("PJ-VAULTLEFTUNREAD: An empty value whose project HQ has not answered for says its word is unread, and one HQ does not place has no word; breaks: the vault asks for a value a person left empty until HQ answers", () => {
  const blank = answered(SHARED_SCOPE, "projectVariables", [
    { id: PROJECT, items: [env("BLANK_SHARED", "")] },
  ]);
  const word = (view: VaultView) => valueOf(view, "shared", "BLANK_SHARED").leftEmpty;
  expect(word(viewOf(base, blank, servicesAnswer))).toBe("unread");
  expect(
    word(viewOf(base, committed(placementsScope(ORG), []), blank, servicesAnswer)),
  ).toBeUndefined();
});

// witness: packages/client-runtime/src/data/projections/services.ts | read.covering(projectsServicesPrefix(orgId), projectId) !== null → false
it("PJ-VAULTSET: A project whose services one listing of several projects holds has its vault ready, its own listing unasked; breaks: the vault of an application's place loads for good beside the menu", () => {
  const view = viewOf(
    liveZerops({ running: [], projects: [{ id: PROJECT }] }),
    membershipInputs("ADMIN"),
    committed(
      projectsServicesScope(ORG, [PROJECT, "p2"]),
      SERVICES.map(
        (value) =>
          ({
            family: "service",
            id: value.id,
            value: { status: "ACTIVE", ...value },
            revision: { kind: "zerops", version: 1 },
          }) as Row,
      ),
    ),
    sharedAnswer,
    servicesAnswer,
  );
  expect(view.status).toBe("ready");
  expect(valueOf(view, "s-app", "API_TOKEN")).toMatchObject({ sensitive: true });
});

// witness: packages/client-runtime/src/data/families/projectVariables.ts | const sensitive = row.sensitive === true; → const sensitive = row.sensitive === false;
it("PJ54: The vault never holds a sensitive value", () => {
  const ready = viewOf(base, sharedAnswer, servicesAnswer);
  expect(valueOf(ready, "shared", "STRIPE_KEY")).toMatchObject({ sensitive: true, value: null });
});

// witness: packages/client-runtime/src/data/projections/vault.ts | key === "GIT_TOKEN"; → key === "GITHUB_TOKEN";
it("PJ55: The vault never lists the Mate's own keys as a value", () => {
  const view = viewOf(
    base,
    answered(SHARED_SCOPE, "projectVariables", [
      {
        id: PROJECT,
        items: [
          ...SHARED_ROWS,
          env("ZCP_API_KEY", "admin-token", { created: T(13), lastUpdate: T(13) }),
          env("GIT_TOKEN", "git-token", { created: T(13), lastUpdate: T(13) }),
          env("GITEA_URL", "https://gitea", { created: T(13), lastUpdate: T(13) }),
        ],
      },
    ]),
    answered(SERVICES_SCOPE, "serviceVariable", [
      ...SERVICE_ROWS,
      userData("s-app", "MATE_SETUP", "x", { created: T(13), lastUpdate: T(13) }),
      entry("s-app", "ADMIN", "${ZCP_API_KEY}"),
    ]),
  );
  const keys = view.scopes.flatMap((each) => each.values.map((one) => one.key));
  for (const key of ["ZCP_API_KEY", "GIT_TOKEN", "GITEA_URL", "MATE_SETUP"]) {
    expect(keys).not.toContain(key);
    expect(JSON.stringify(view.notLive)).not.toContain(key);
  }
});

// witness: packages/client-runtime/src/data/projections/vault.ts | editable: ref.kind === "runtime" && canOperate, → editable: ref.kind === "runtime",
it("PJ56: Vault editing follows the person's current permission on the target project after a signed-in downgrade", () => {
  const view = viewOf(base, sharedAnswer, servicesAnswer, membershipInputs("READ_ONLY", false, 2));
  expect(view.scopes.map(({ editable }) => editable)).toEqual([false, false, false, false, false]);
});

/** A value the person gave the Mate for itself, written after the project's newest deploy. */
const MATES_VALUE = userData("s-zcp", "TEST_ACCOUNTS", "REDACTED", {
  sensitive: true,
  created: T(13),
  lastUpdate: T(13),
});

// witness: packages/client-runtime/src/data/projections/vault.ts | notLive: notLiveOf(apps, deployedAt, whole, historyRead), → notLive: notLiveOf([...apps, ...mate], deployedAt, whole, historyRead),
it("PJ78: A value in a Mate's own vault is listed there and is never said to be unread or to wait on a restart", () => {
  // Read by no app and written after the newest deploy: an app's value would be unread.
  const view = viewOf(
    base,
    sharedAnswer,
    answered(SERVICES_SCOPE, "serviceVariable", [...SERVICE_ROWS, MATES_VALUE]),
  );
  expect(view.complete).toBe(true);
  expect(
    view.scopes
      .filter((each) => each.kind === "mate")
      .map(({ id, editable, values, reads }) => ({
        id,
        editable,
        keys: values.map((value) => value.key),
        reads,
      })),
  ).toEqual([{ id: "s-zcp", editable: true, keys: ["TEST_ACCOUNTS"], reads: [] }]);
  expect(JSON.stringify(view.notLive)).not.toContain("TEST_ACCOUNTS");
});

// witness: packages/client-runtime/src/data/projections/vaultReferences.ts | if (host.kind === "other") → if (host.kind === "managed")
it("PJ79: A write to a Mate's own vault restarts no app, though an app's deploy config names that value", () => {
  const view = viewOf(
    base,
    sharedAnswer,
    answered(SERVICES_SCOPE, "serviceVariable", [
      ...RESOLVED_ROWS,
      entry("s-app", "ACCOUNTS", "${zcp_TEST_ACCOUNTS}"),
    ]),
  );
  expect(
    vaultRestarts(view, [
      {
        scope: { kind: "service", serviceId: "s-zcp" },
        write: { kind: "add", key: "TEST_ACCOUNTS", value: "x", sensitive: true },
      },
    ]),
  ).toEqual({ restart: [], notRunning: [], deploying: [] });
});

// witness: packages/client-runtime/src/data/projections/vaultChanges.ts | own: valuesOf(serviceRef(service.serviceId), service.own), → own: valuesOf(serviceRef(service.serviceId), new Map()),
it("PJ-VAULTADDCHAIN: Adding a value restarts an app whose run entry reads it through a plain value with a default", () => {
  const view = viewOf(
    base,
    sharedAnswer,
    answered(SERVICES_SCOPE, "serviceVariable", [
      entry("s-app", "URL", "${ENDPOINT}"),
      userData("s-app", "ENDPOINT", "${appstage_TOKEN:-x}"),
    ]),
  );
  const scope = { kind: "service", serviceId: "s-stage" } as const;
  const write = { kind: "add", key: "TOKEN", value: "new", sensitive: false } as const;
  const app = { serviceId: "s-app", hostname: "appdev" };
  const stage = { serviceId: "s-stage", hostname: "appstage" };
  expect(vaultRestarts(view, [{ scope, write }]).restart).toEqual([app, stage]);
  expect(vaultRestarts(view, [{ scope, write }], [], { byName: false }).restart).toEqual([app]);
});

// witness: packages/client-runtime/src/data/projections/vaultChanges.ts | return servicesOf(readers.filter((reader) => byName || throughEntry(view, reader))); → return servicesOf(readers.filter((reader) => throughEntry(view, reader)));
it("PJ-HOLDERSRESTART: A save to a Shared value one app's deploy config references restarts every running app that has it, so none is left running the old value", () => {
  const view = viewOf(
    base,
    sharedAnswer,
    answered(SERVICES_SCOPE, "serviceVariable", [
      ...RESOLVED_ROWS,
      entry("s-app", "FLAG", "${OLD_FLAG}"),
    ]),
  );
  const { id } = valueOf(view, "shared", "OLD_FLAG");
  expect(
    vaultRestarts(view, [
      {
        scope: { kind: "shared" },
        write: { kind: "update", id, key: "OLD_FLAG", value: "2", sensitive: false, from: null },
      },
    ]),
  ).toEqual({
    restart: [
      { serviceId: "s-app", hostname: "appdev" },
      { serviceId: "s-stage", hostname: "appstage" },
    ],
    notRunning: [],
    deploying: [],
  });
});

// witness: packages/client-runtime/src/data/projections/vaultChanges.ts | services: world.services.map((service) => ({ → services: world.services.filter((service) => scopeIn(view, serviceRef(service.serviceId))).map((service) => ({
it("PJ-VAULTPLATFORM: A build container outside the vault resolves its hostname but leaves an unknown variable missing", () => {
  for (const [reference, missing] of [
    ["${buildappdevv1790258582_hostname}", []],
    ["${buildappdevv1790258582_UNKNOWN}", [["appdev", "buildappdevv1790258582_UNKNOWN"]]],
  ] as const) {
    const view = viewOf(
      base,
      sharedAnswer,
      answered(SERVICES_SCOPE, "serviceVariable", [
        ...RESOLVED_ROWS,
        entry("s-app", "OTHER_HOST", reference),
      ]),
    );
    const { id, key } = valueOf(view, "shared", "LOG_LEVEL");
    const { blocked = [] } = vaultImpact(
      view,
      { kind: "shared" },
      { kind: "update", id, key, value: "debug", sensitive: false, from: null },
    );
    expect(blocked.map((service) => [service.hostname, ...service.missing])).toEqual(missing);
  }
});

// witness: packages/client-runtime/src/data/projections/vault.ts | ["running", "changing"].includes(serviceStands(service.status)) → serviceStands(service.status) === "running"
it("PJ-VAULTCHANGING: A save restarts a reader that is just restarting, whose containers may have started before it; breaks: the app keeps the old value while the save says it is done", () => {
  const plan = (status: ServiceStatus) => {
    const view = viewOf(
      liveZerops({
        running: [],
        projects: [{ id: PROJECT }],
        services: SERVICES.map((each) => (each.id === "s-app" ? { ...each, status } : each)),
      }),
      membershipInputs("ADMIN"),
      sharedAnswer,
      answered(SERVICES_SCOPE, "serviceVariable", RESOLVED_ROWS),
    );
    const { id, key } = valueOf(view, "shared", "LOG_LEVEL");
    const { restart, notRunning } = vaultRestarts(view, [
      {
        scope: { kind: "shared" },
        write: { kind: "update", id, key, value: "debug", sensitive: false, from: null },
      },
    ]);
    return {
      restart: restart.map((each) => each.hostname),
      notRunning: notRunning.map((each) => each.hostname),
    };
  };
  expect(plan("RESTARTING")).toEqual({ restart: ["appdev", "appstage"], notRunning: [] });
  expect(plan("STOPPED")).toEqual({ restart: ["appstage"], notRunning: ["appdev"] });
});

// witness: packages/client-runtime/src/data/projections/vault.ts | bareStatus(service.status) === "STARTING" → bareStatus(service.status) === "RESTARTING"
it("PJ-VAULTSTARTING: A save restarts a reader that is starting and skips one still being created; breaks: an app that already read its environment keeps the old value", () => {
  const start = {
    id: "start",
    projectId: PROJECT,
    actionName: "stack.start",
    serviceStackIds: ["s-app"],
    started: T(16),
  };
  const readers = answered(SERVICES_SCOPE, "serviceVariable", [
    entry("s-app", "LOG", "${LOG_LEVEL}"),
    entry("s-stage", "LOG", "${LOG_LEVEL}"),
  ]);
  for (const [starting, creating] of [
    ["STARTING", "NEW"],
    ["STARTING", "CREATING"],
    ["SERVICE_STARTING", "SERVICE_CREATING"],
  ] as const) {
    const view = viewOf(
      liveZerops({
        running: [start],
        projects: [{ id: PROJECT }],
        services: [
          { ...runtime("s-app", "appdev"), status: starting },
          { ...runtime("s-stage", "appstage"), status: creating },
        ],
      }),
      membershipInputs("ADMIN"),
      sharedAnswer,
      readers,
    );
    const { id, key } = valueOf(view, "shared", "LOG_LEVEL");
    expect(
      vaultRestarts(view, [
        {
          scope: { kind: "shared" },
          write: { kind: "update", id, key, value: "debug", sensitive: false, from: null },
        },
      ]),
    ).toEqual({
      restart: [{ serviceId: "s-app", hostname: "appdev" }],
      notRunning: [{ serviceId: "s-stage", hostname: "appstage" }],
      deploying: [],
    });
  }
});

// witness: packages/client-runtime/src/data/projections/vault.ts | deployments.service(ref.serviceId).kind → deployments.project.kind
it("PJ-VAULTDEPLOY: A Vault save defers a running reader's restart only while its own build or deploy runs", () => {
  const app = { serviceId: "s-app", hostname: "appdev" };
  const stage = { serviceId: "s-stage", hostname: "appstage" };
  const scope = runningScope(ORG);
  for (const actionName of ["stack.deploy", "stack.build"]) {
    const process = processValue({
      id: "next",
      projectId: PROJECT,
      created: T(16),
      actionName,
      serviceStackIds: [app.serviceId],
    });
    const row = {
      family: "process",
      id: process.id,
      value: process,
      revision: zeropsVersion(1),
    } as const;
    const left: AccountInput = {
      kind: "membership",
      scope,
      generation: 1,
      delta: { add: [], remove: [process.id] },
    };
    const finished = processValue({ ...process, status: "FINISHED", finished: T(17) });
    const ended: AccountInput = {
      kind: "rows",
      scope,
      generation: 1,
      method: "push",
      via: "zerops-realtime",
      rows: [{ ...row, value: finished, revision: zeropsVersion(2) }],
    };
    const plan = (...events: AccountInput[]) => {
      const view = viewOf(
        liveServices(ORG, SERVICES),
        membershipInputs("ADMIN"),
        committed(historyScope(ORG, PROJECT), [row]),
        sharedAnswer,
        answered(SERVICES_SCOPE, "serviceVariable", RESOLVED_ROWS),
        events,
      );
      const { id, key } = valueOf(view, "shared", "LOG_LEVEL");
      return vaultRestarts(view, [
        {
          scope: { kind: "shared" },
          write: { kind: "update", id, key, value: "debug", sensitive: false, from: null },
        },
      ]);
    };
    const running = committed(scope, [row]);
    const deferred = { restart: [stage], deploying: [app], notRunning: [] };
    expect(plan()).toEqual(deferred);
    expect(plan(...running)).toEqual(deferred);
    for (const events of [[left], [ended], [left, ended], [ended, left]]) {
      expect(plan(...running, ...events)).toEqual({
        restart: [app, stage],
        deploying: [],
        notRunning: [],
      });
    }
  }
});

// witness: packages/client-runtime/src/data/projections/vault.ts | historyRead || state === "live" ? state : "unknown" → historyRead ? state : "unknown"
it("PJ-VAULTDEPLOYEDSINCE: Before a project's process history is read, a value older than its reader's running deploy is live and a newer one is not known; breaks: a conversation reads the history only to learn that nothing waits", () => {
  const view = viewOf(
    [
      ...liveZerops({
        running: [],
        projects: [{ id: PROJECT }],
        services: SERVICES.map((service) =>
          service.id === "s-app"
            ? { ...service, activeAppVersion: { id: "v1", activationDate: T(10) } }
            : service,
        ),
      }),
      ...membershipInputs("ADMIN"),
    ],
    sharedAnswer,
    servicesAnswer,
  );
  const stateAt = (scope: string, key: string) =>
    valueOf(view, scope, key).readers.find((reader) => reader.serviceId === "s-app")?.state;
  expect(stateAt("s-app", "API_TOKEN")).toBe("live");
  expect(stateAt("shared", "LOG_LEVEL")).toBe("unknown");
});

// witness: packages/client-runtime/src/data/projections/vault.ts | (process.started ?? process.finished) → process.finished
it("PJ-VAULTMIDRESTART: A value saved while the app that reads it is restarting waits for one more restart; breaks: the vault says it is live and the app runs the value it replaced", () => {
  const during = (started: string): VaultView =>
    viewOf(
      liveZerops({ running: [], projects: [{ id: PROJECT }], services: SERVICES }),
      membershipInputs("ADMIN"),
      committed(historyScope(ORG, PROJECT), [
        {
          family: "process",
          id: "again",
          value: processValue({
            id: "again",
            projectId: PROJECT,
            status: "FINISHED",
            actionName: "stack.restart",
            serviceStackIds: ["s-stage"],
            started,
            finished: T(18),
          }),
          revision: { kind: "zerops", version: 1 },
        } as Row,
      ]),
      answered(SHARED_SCOPE, "projectVariables", [
        { id: PROJECT, items: [env("LOG_LEVEL", "debug", { lastUpdate: T(17) })] },
      ]),
      servicesAnswer,
    );
  const stage = (view: VaultView) =>
    view.notLive.some((fact) => fact.kind === "restart" && fact.serviceId === "s-stage");
  expect(stage(during(T(16)))).toBe(true);
  expect(stage(during(T(17)))).toBe(false);
});

// witness: packages/client-runtime/src/data/projections/vaultChanges.ts | else if (!throughEntry(view, reader)) after.absent.push(reader); → else if (false) after.absent.push(reader);
it("PJ-REMOVALSTARTS: Removing a Shared value leaves an app whose deploy config references it on the literal text and an app that only has it by its name without it, never both on the literal text", () => {
  const view = viewOf(
    base,
    sharedAnswer,
    answered(SERVICES_SCOPE, "serviceVariable", [
      ...SERVICE_ROWS,
      entry("s-app", "FLAG", "${OLD_FLAG}"),
    ]),
  );
  expect(
    vaultRemoval(view, { kind: "shared" }, valueOf(view, "shared", "OLD_FLAG").id),
  ).toMatchObject({
    literal: [{ serviceId: "s-app", hostname: "appdev" }],
    absent: [{ serviceId: "s-stage", hostname: "appstage" }],
    shared: [],
  });
});

// witness: packages/client-runtime/src/data/projections/vaultChanges.ts | { absent: servicesOf(absent) } → { literal: servicesOf([...literal, ...absent]) }
it("PJ-REMOVALNOTE: The agent hears which app starts without the variable and which gets literal text", () => {
  const view = viewOf(
    base,
    sharedAnswer,
    answered(SERVICES_SCOPE, "serviceVariable", [entry("s-app", "FLAG", "${OLD_FLAG}")]),
  );
  const scope = { kind: "shared" } as const;
  const { id, key } = valueOf(view, "shared", "OLD_FLAG");
  const impact = vaultImpact(view, scope, { kind: "remove", id, key, from: null });
  const stage = { serviceId: "s-stage", hostname: "appstage" };
  for (const restarted of [[], [stage]]) {
    const note = vaultNote([
      {
        scope,
        key,
        kind: "removed",
        hostname: null,
        sensitive: false,
        at: T(16),
        impact,
        restarted,
      },
    ]);
    expect(note).toContain("appstage starts without the OLD_FLAG variable");
    expect(note).toContain(
      "appdev reads it — it gets the literal text ${OLD_FLAG} on the next start",
    );
  }
});

// witness: packages/client-runtime/src/data/projections/vault.ts | if (ref.kind === "missing" && ref.defaulted !== true && whole) → if (ref.kind === "missing" && whole)
it("PJ-VAULTDEFAULTED: An entry naming what nothing has waits as literal text only where it states no default; breaks: the vault says an app reads the text of a name while it runs on its default", () => {
  const view = viewOf(
    base,
    sharedAnswer,
    answered(SERVICES_SCOPE, "serviceVariable", [
      ...SERVICE_ROWS,
      entry("s-stage", "SEARCH", "${NOPE:-x}"),
    ]),
  );
  expect(
    view.notLive.flatMap((fact) => (fact.kind === "missing" ? [[fact.hostname, fact.entry]] : [])),
  ).toEqual([["appdev", "GONE"]]);
});

// witness: packages/client-runtime/src/data/projections/vaultChanges.ts | return servicesOf([...shared, ...defaulted, ...(byName ? absent : [])]); → return servicesOf([...shared, ...(byName ? absent : [])]);
it("PJ-REMOVALDEFAULT: Removing a value restarts the app whose every reference to it states a default and never says it gets the literal text, and spares one with a reference that states none; breaks: an app runs on with a removed value, or starts on the text of its name", () => {
  const view = viewOf(
    base,
    sharedAnswer,
    answered(SERVICES_SCOPE, "serviceVariable", [
      ...RESOLVED_ROWS,
      entry("s-app", "FLAG", "${OLD_FLAG:-off}"),
      entry("s-app", "FLAG_TEXT", "flag=${FLAG}"),
      entry("s-stage", "FLAG", "${OLD_FLAG:-off}"),
      entry("s-stage", "FLAG_UPPER", "${OLD_FLAG|upper}"),
    ]),
  );
  const shared = { kind: "shared" } as const;
  const { id } = valueOf(view, "shared", "OLD_FLAG");
  const write = { kind: "remove", id, key: "OLD_FLAG", from: "1" } as const;
  const app = { serviceId: "s-app", hostname: "appdev" };
  const stage = { serviceId: "s-stage", hostname: "appstage" };
  const { restart, notRunning, deploying } = vaultRestarts(view, [{ scope: shared, write }], [], {
    byName: false,
  });
  expect([...restart, ...notRunning, ...deploying]).toEqual([app]);
  expect(vaultRemoval(view, shared, id)).toMatchObject({
    literal: [stage],
    absent: [],
    defaulted: [app],
  });
  expect(vaultImpact(view, shared, write)).toMatchObject({ literal: [stage], defaulted: [app] });
});

// witness: packages/client-runtime/src/data/projections/vaultReferences.ts | into.set(id, defaulted && before !== false); → into.set(id, before ?? defaulted);
it("PJ-REMOVALEVERYREFERENCE: A removal counts an app as getting a default only when every way the value reaches it states one, through an entry, a saved value or another service's; breaks: an app restarts on the literal text of a removed value", () => {
  const removalFor = (rows: ReadonlyArray<ReturnType<typeof entry>>) => {
    const view = viewOf(
      base,
      sharedAnswer,
      answered(SERVICES_SCOPE, "serviceVariable", [...SERVICE_ROWS, ...rows]),
    );
    return vaultRemoval(view, { kind: "shared" }, valueOf(view, "shared", "OLD_FLAG").id);
  };
  const app = { serviceId: "s-app", hostname: "appdev" };
  const onText = [
    [entry("s-app", "A", "${OLD_FLAG:-off}${OLD_FLAG}")],
    [entry("s-app", "A", "${OLD_FLAG:-off}"), userData("s-app", "URL", "x${OLD_FLAG}")],
    [
      entry("s-app", "A", "${OLD_FLAG:-off} ${appstage_URL}"),
      userData("s-stage", "URL", "x${OLD_FLAG}"),
    ],
    [
      entry("s-app", "F", "${OLD_FLAG:-off}"),
      entry("s-app", "A", "${F} ${appstage_URL}"),
      userData("s-stage", "URL", "x${OLD_FLAG}"),
    ],
  ];
  for (const rows of onText) expect(removalFor(rows).literal).toEqual([app]);
  const defaulted = [
    entry("s-app", "A", "${appstage_URL}"),
    userData("s-stage", "URL", "x${OLD_FLAG:-off}"),
  ];
  expect(removalFor(defaulted).literal).toEqual([]);
});

// witness: packages/client-runtime/src/data/projections/vaultChanges.ts | if (fallsBack && reader.serviceId === ref.serviceId) after.shared.push(reader); → if (fallsBack) after.shared.push(reader);
it("PJ-REMOVALTOSHARED: Removing a service's own value that Shared has too gives Shared's to that service alone, and another reader its default or the literal text; breaks: another app restarts on the literal text and the person reads that it gets Shared's", () => {
  const appOwn = { kind: "service", serviceId: "s-app" } as const;
  const app = { serviceId: "s-app", hostname: "appdev" };
  const stage = { serviceId: "s-stage", hostname: "appstage" };
  const removed = (template: string) => {
    const view = viewOf(
      base,
      sharedAnswer,
      answered(SERVICES_SCOPE, "serviceVariable", [
        ...RESOLVED_ROWS,
        userData("s-app", "OLD_FLAG", "2"),
        entry("s-stage", "A", template),
      ]),
    );
    const { id } = valueOf(view, "s-app", "OLD_FLAG");
    const write = { kind: "remove", id, key: "OLD_FLAG", from: "2" } as const;
    const { restart, notRunning, deploying } = vaultRestarts(view, [{ scope: appOwn, write }]);
    const restarted = [...restart, ...notRunning, ...deploying];
    const note = vaultNote([
      {
        kind: "removed",
        key: "OLD_FLAG",
        hostname: "appdev",
        scope: appOwn,
        sensitive: false,
        at: T(16),
        impact: vaultImpact(view, appOwn, write),
        restarted,
      },
    ]);
    return { ...vaultRemoval(view, appOwn, id), restarted, note };
  };
  expect(removed("${appdev_OLD_FLAG|upper}")).toMatchObject({
    shared: [app],
    literal: [stage],
    restarted: [app],
    note: expect.stringContaining(
      "restarted appdev; appdev now runs Shared's OLD_FLAG; appstage reads it — it gets the literal text ${OLD_FLAG} on the next start. Stop using it",
    ),
  });
  expect(removed("${appdev_OLD_FLAG:-off}")).toMatchObject({
    shared: [app],
    literal: [],
    restarted: [app, stage],
    note: expect.stringContaining(
      "restarted appdev, appstage; appdev now runs Shared's OLD_FLAG; appstage reads it with a default — it gets the default at startup",
    ),
  });
});

// witness: packages/client-runtime/src/data/projections/vaultChanges.ts | ]).filter(({ serviceId }) => !onText.has(serviceId)); → ]);
it("PJ-REMOVALBATCH: Of two values removed at once, one with a default and one without, the app that reads both is not restarted; breaks: it starts on the literal text of the other", () => {
  const view = viewOf(
    base,
    sharedAnswer,
    answered(SERVICES_SCOPE, "serviceVariable", [
      ...RESOLVED_ROWS,
      entry("s-app", "FLAG", "${OLD_FLAG:-off}"),
      entry("s-app", "PAY", "${STRIPE_KEY}"),
    ]),
  );
  const removing = (key: string) => ({
    scope: { kind: "shared" } as const,
    write: { kind: "remove", id: valueOf(view, "shared", key).id, key, from: null } as const,
  });
  const restarted = (...keys: string[]) => {
    const { restart, notRunning, deploying } = vaultRestarts(view, keys.map(removing), [], {
      byName: false,
    });
    return [...restart, ...notRunning, ...deploying].map((each) => each.hostname);
  };
  expect(restarted("OLD_FLAG")).toEqual(["appdev"]);
  expect(restarted("OLD_FLAG", "STRIPE_KEY")).toEqual([]);
});

// witness: packages/client-runtime/src/data/projections/vaultChanges.ts | onText.has(serviceId)) → onText.size === 0)
it("PJ-REMOVALMIXED: An app a removal leaves on literal text restarts neither for another value saved with it nor because a caller names it, while every other reader does; breaks: a key deleted and another added in one save start the app on the text ${STRIPE_KEY}", () => {
  const view = viewOf(
    base,
    sharedAnswer,
    answered(SERVICES_SCOPE, "serviceVariable", [
      ...RESOLVED_ROWS,
      entry("s-app", "PAY", "${STRIPE_KEY}"),
    ]),
  );
  const shared = { kind: "shared" } as const;
  const add = {
    scope: shared,
    write: { kind: "add", key: "ORIGIN_URL", value: "x", sensitive: false } as const,
  };
  const remove = {
    scope: shared,
    write: {
      kind: "remove",
      id: valueOf(view, "shared", "STRIPE_KEY").id,
      key: "STRIPE_KEY",
      from: null,
    } as const,
  };
  const app = { serviceId: "s-app", hostname: "appdev" };
  const restarted = (
    writes: Parameters<typeof vaultRestarts>[1],
    named: Array<typeof app> = [],
  ) => {
    const { restart, notRunning, deploying } = vaultRestarts(view, writes, named, { byName: true });
    return [...restart, ...notRunning, ...deploying].map((each) => each.hostname);
  };
  const added = restarted([add]);
  expect(added).toContain("appdev");
  expect(added.length).toBeGreaterThan(1);
  expect(restarted([add, remove]).toSorted()).toEqual(
    added.filter((hostname) => hostname !== "appdev").toSorted(),
  );
  expect(restarted([remove], [app])).not.toContain("appdev");
});

// witness: packages/client-runtime/src/data/projections/vaultChanges.ts | `${at}\u0000${name}` → name
it("PJ-REMOVALELSEWHERE: An app whose own value is removed restarts for no other value saved with it, also where another app it reads lacks a value of the same name; breaks: a mixed save starts the app on the address http://appstage:${PORT_NUMBER}", () => {
  const view = viewOf(
    base,
    sharedAnswer,
    answered(SERVICES_SCOPE, "serviceVariable", [
      ...RESOLVED_ROWS,
      userData("s-app", "PORT_NUMBER", "3000"),
      entry("s-app", "BACKEND", "http://appstage:${PORT_NUMBER}"),
      entry("s-app", "ORIGIN", "${ORIGIN_URL}"),
      entry("s-app", "OPTIONAL", "${appstage_LABEL}"),
      userData("s-stage", "LABEL", "preview-${PORT_NUMBER}"),
    ]),
  );
  const own = { kind: "service", serviceId: "s-app" } as const;
  const add = {
    scope: { kind: "shared" } as const,
    write: { kind: "add", key: "ORIGIN_URL", value: "x", sensitive: false } as const,
  };
  const remove = {
    scope: own,
    write: {
      kind: "remove",
      id: valueOf(view, "s-app", "PORT_NUMBER").id,
      key: "PORT_NUMBER",
      from: null,
    } as const,
  };
  const restarted = (writes: Parameters<typeof vaultRestarts>[1]) => {
    const { restart, notRunning, deploying } = vaultRestarts(view, writes, [], { byName: false });
    return [...restart, ...notRunning, ...deploying].map((each) => each.hostname);
  };
  expect(restarted([add])).toContain("appdev");
  expect(restarted([add, remove])).not.toContain("appdev");
});

// witness: packages/client-runtime/src/data/projections/vaultChanges.ts | !before.get(serviceId)?.has(id) → true
it("PJ-UNSETSAVE: A save restarts an app that already names a value nobody set, and the agent hears of the missing value only where nothing restarted; breaks: one optional value left unset keeps every later save from the app with nobody told", () => {
  const scope = { kind: "shared" } as const;
  const add = (key: string) => ({
    scope,
    write: { kind: "add", key, value: "x", sensitive: false } as const,
  });
  const app = { serviceId: "s-app", hostname: "appdev" };
  const stage = { serviceId: "s-stage", hostname: "appstage" };
  for (const rows of [
    [entry("s-app", "FLAG", "${MISSING}")],
    [entry("s-app", "FLAG", "${SOURCE}"), userData("s-app", "SOURCE", "${MISSING}")],
  ]) {
    const view = viewOf(
      base,
      sharedAnswer,
      answered(SERVICES_SCOPE, "serviceVariable", [
        ...rows,
        entry("s-stage", "FLAG", "${MISSING:-off}"),
      ]),
    );
    const other = add("OTHER");
    const restore = add("MISSING");
    expect(vaultRestarts(view, [other]).restart).toEqual([app, stage]);
    const note = vaultNote(vaultChangesSince(view, T(10), []));
    expect(note).toContain("appdev has no value for ${MISSING}. Set it before you restart.");
    expect(note).not.toContain("restart appdev");
    const own = vaultNote([
      {
        scope,
        key: other.write.key,
        hostname: null,
        sensitive: false,
        at: T(16),
        kind: "added",
        impact: vaultImpact(view, scope, other.write),
      },
    ]);
    expect(own).toContain("restart appstage");
    expect(own).not.toContain("restart appdev");
    const [change] = vaultChangesSince(view, T(10), []);
    expect(vaultNote([{ ...change!, restarted: [app] }])).not.toContain("before you restart");
    expect(vaultRestarts(view, [other], [app], { byName: false }).restart).toEqual([app]);
    for (const writes of [
      [other, restore],
      [restore, other],
    ])
      expect(vaultRestarts(view, writes).restart).toEqual([app, stage]);
  }
});

// witness: packages/client-runtime/src/data/projections/vaultReferences.ts | onLiteral(key, true, service.serviceId) → onLiteral(key, false, service.serviceId)
it("PJ-BLOCKEDWORDS: What holds a restart is said by the app and the name it has no value for, a name that points to itself apart, and a removed value's app by where it gets it now; breaks: a person reads of unresolved references and cannot tell which name to set", () => {
  const shared = { kind: "shared" } as const;
  const viewWith = (...rows: Array<ReturnType<typeof entry>>) =>
    viewOf(
      base,
      sharedAnswer,
      answered(SERVICES_SCOPE, "serviceVariable", [...RESOLVED_ROWS, ...rows]),
    );
  const said = (view: ReturnType<typeof viewOf>) =>
    vaultNote([
      {
        scope: shared,
        key: "OTHER",
        hostname: null,
        sensitive: false,
        at: T(16),
        kind: "added",
        impact: vaultImpact(view, shared, {
          kind: "add",
          key: "OTHER",
          value: "x",
          sensitive: false,
        }),
      },
    ]);
  const missing = said(
    viewWith(
      entry("s-app", "PAY", "${API_KEY}"),
      entry("s-app", "URL", "${API_URL}"),
      entry("s-stage", "PAY", "${API_KEY}"),
    ),
  );
  expect(missing).toContain(
    "appdev has no value for ${API_KEY} and ${API_URL}. Set them before you restart.",
  );
  expect(missing).toContain("appstage has no value for ${API_KEY}. Set it before you restart.");
  expect(said(viewWith(entry("s-app", "LOOP", "${LOOP}")))).toContain(
    "In appdev, LOOP points to itself, so it has no value. Fix it before you restart.",
  );

  const falls = viewWith(userData("s-app", "OLD_FLAG", "own"), entry("s-app", "PAY", "${API_KEY}"));
  const scope = { kind: "service", serviceId: "s-app" } as const;
  const own = valueOf(falls, "s-app", "OLD_FLAG");
  expect(
    vaultNote([
      {
        scope,
        key: "OLD_FLAG",
        hostname: "appdev",
        sensitive: false,
        at: T(16),
        kind: "removed",
        impact: vaultImpact(falls, scope, {
          kind: "remove",
          id: own.id,
          key: "OLD_FLAG",
          from: null,
        }),
      },
    ]),
  ).toContain(
    "appdev gets the value from Shared. appdev has no value for ${API_KEY}. Set it before you restart.",
  );
});

// witness: packages/client-runtime/src/data/projections/vaultChanges.ts | else if (view.complete && reader.defaulted === true) after.defaulted.push(reader); → else if (reader.defaulted === true) after.defaulted.push(reader);
it("PJ-REMOVALPARTIAL: A vault not read whole never restarts an app on a removed value's default; breaks: a reference not yet read starts on the literal text", () => {
  const view = viewOf(
    base,
    sharedAnswer,
    answered(SERVICES_SCOPE, "serviceVariable", [
      ...RESOLVED_ROWS,
      entry("s-app", "FLAG", "${OLD_FLAG:-off}"),
    ]),
  );
  const { id } = valueOf(view, "shared", "OLD_FLAG");
  const write = { kind: "remove", id, key: "OLD_FLAG", from: "1" } as const;
  const { restart, notRunning, deploying } = vaultRestarts(
    { ...view, complete: false },
    [{ scope: { kind: "shared" }, write }],
    [],
    { byName: false },
  );
  expect([...restart, ...notRunning, ...deploying]).toEqual([]);
});

// witness: packages/client-runtime/src/data/projections/vaultChanges.ts | if (change.impact.mateOnly === true) → if (change.impact.mateOnly === false)
it("PJ80: A change in a Mate's own vault is told as the Mate's alone, never as waiting on a reference, a deploy or a restart", () => {
  const view = viewOf(
    base,
    sharedAnswer,
    answered(SERVICES_SCOPE, "serviceVariable", [...SERVICE_ROWS, MATES_VALUE]),
  );
  const changes = vaultChangesSince(view, T(12), []);
  expect(changes.map(({ key, kind, impact }) => ({ key, kind, impact }))).toEqual([
    {
      key: "TEST_ACCOUNTS",
      kind: "added",
      impact: { restart: [], unread: false, literal: [], mateOnly: true },
    },
  ]);
  // What its agent hears names no container and no service that reads it, and nothing to do.
  const told = vaultNote(changes);
  expect(told).toContain("TEST_ACCOUNTS");
  expect(told).not.toMatch(/zcp|service|zerops\.yml|deploy|restart/u);
});

// witness: packages/client-runtime/src/data/projections/vaultChanges.ts | const restart = readersToRestart(view, ref, write, true, projected); → const restart = readersToRestart(view, ref, write, false, projected);
it("PJ-VAULTADD: A new Shared value reaches every app by its own name with its next start, as the vault says of it once it is saved; breaks: the saved row says nothing reads the value while the vault says an app waits on a restart for it", () => {
  const view = viewOf(
    base,
    sharedAnswer,
    answered(SERVICES_SCOPE, "serviceVariable", SERVICE_ROWS),
  );
  const added = vaultImpact(
    view,
    { kind: "shared" },
    { kind: "add", key: "SHOP_PHONE", value: "x", sensitive: false },
  );
  expect(added).toEqual({
    blocked: [{ serviceId: "s-app", hostname: "appdev", missing: ["NOPE"], itself: ["SELF"] }],
    restart: [
      { serviceId: "s-app", hostname: "appdev" },
      { serviceId: "s-stage", hostname: "appstage" },
    ],
    unread: false,
    literal: [],
  });
});

// witness: packages/client-runtime/src/data/projections/vaultChanges.ts | if (isMates(view, ref)) return MATE_ONLY; → if (!isMates(view, ref)) return MATE_ONLY;
it("PJ82: A write to a Mate's own vault is done once saved: it is never said to be unread, to need a restart or to leave an app on literal text", () => {
  const view = viewOf(
    base,
    sharedAnswer,
    answered(SERVICES_SCOPE, "serviceVariable", [...SERVICE_ROWS, MATES_VALUE]),
  );
  const scope = { kind: "service", serviceId: "s-zcp" } as const;
  const { id } = valueOf(view, "s-zcp", "TEST_ACCOUNTS");
  const done = { restart: [], unread: false, literal: [], mateOnly: true };
  expect(
    vaultImpact(view, scope, { kind: "add", key: "NEW_KEY", value: "x", sensitive: true }),
  ).toEqual(done);
  expect(
    vaultImpact(view, scope, {
      kind: "update",
      id,
      key: "TEST_ACCOUNTS",
      value: "y",
      sensitive: true,
      from: null,
    }),
  ).toEqual(done);
  expect(
    vaultImpact(view, scope, { kind: "remove", id, key: "TEST_ACCOUNTS", from: null }),
  ).toEqual(done);
});

// witness: packages/client-runtime/src/data/projections/vault.ts | isMateOwned(key) || (mates && isContainerOwned(key)); → isMateOwned(key) || (!mates && isContainerOwned(key));
it("PJ81: The Mate's own vault never lists the names Mate and zcp write on its container for themselves, and Shared and an app's vault list those same names", () => {
  const OWN = ["T3CODE_ZEROPS_HQ_ORIGIN", "VSCODE_PASSWORD", "POOL_LEASE_TOKEN"];
  const view = viewOf(
    base,
    answered(SHARED_SCOPE, "projectVariables", [
      { id: PROJECT, items: OWN.map((key) => env(key, "x")) },
    ]),
    answered(SERVICES_SCOPE, "serviceVariable", [
      ...SERVICE_ROWS,
      MATES_VALUE,
      ...OWN.flatMap((key) => [userData("s-zcp", key, "x"), userData("s-stage", key, "x")]),
    ]),
  );
  const keysOf = (id: string) =>
    view.scopes.find((each) => each.id === id)!.values.map((value) => value.key);
  expect(keysOf("s-zcp")).toEqual(["TEST_ACCOUNTS"]);
  expect(keysOf("shared")).toEqual([...OWN].sort());
  expect(keysOf("s-stage")).toEqual([...OWN].sort());
});
