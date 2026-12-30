// @effect-diagnostics globalDate:off -- the spend day has a fixed expected instant.
import { processStatusOf } from "../zerops/platformStatus.ts";
import { expect, it } from "vite-plus/test";
import { HqChange, RepoListEntry } from "@t3tools/shared/hqChanges";
import { HqNavigationChange, HqNavigationStructure } from "@t3tools/shared/hqStream";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import {
  liveProjects,
  liveZerops,
  ORG,
  processValue,
  zeropsVersion,
} from "./__fixtures__/account.ts";
import { gitRemote } from "./__fixtures__/hqWire.ts";
import { hqFiled } from "../zerops/__fixtures__/hqTaskFiled.ts";
import { recordedValue } from "./__fixtures__/recorded.ts";
import { detailScopeOf } from "./demand.ts";
import { hqAppDetailFamily } from "./families/hqAppDetail.ts";
import {
  decodeAppDeliveries,
  hqAppBoardFamily,
  hqAppChangesFamily,
  hqAppDesignsFamily,
  hqAppWaitsFamily,
  hqOrganizationFamily,
  hqOrgWaitsFamily,
  hqStructureFamily,
  matePartsFamily,
  mateSummaryHealthOf,
} from "./families/hqNavigation.ts";
import { hqDiscussionFamily } from "./families/hqDiscussion.ts";
import { hqLiveWorkFamily } from "./families/hqLiveWork.ts";
import { hqMateFamily, mateSummaryKeyOf } from "./families/hqMate.ts";
import { mateAttentionFamily } from "./families/mateAttention.ts";
import { assetUrlExpired } from "./families/mateWorkspace.ts";
import { processFamily } from "./families/process.ts";
import { projectFamily, projectsScope } from "./families/project.ts";
import { addonsFrom } from "./families/organizationAddonSpend.ts";
import { monthWindow, organizationMonthSpendFamily } from "./families/organizationMonthSpend.ts";
import { midnightIn, projectSpendFamily } from "./families/projectSpend.ts";
import { publicRoutingFamily, routingsScope } from "./families/publicRouting.ts";
import { serviceFamily } from "./families/service.ts";
import { serviceTypeLimitsFamily, serviceTypeOf } from "./families/serviceTypeLimits.ts";
import { usageFamily, usageOwnerOf } from "./families/usage.ts";
import { versionMoved } from "./families/version.ts";
import { emptyAccount } from "./model.ts";
import { indexOf, reduceAccount, type AccountInput, type Row } from "./reducer.ts";
import { readsOfState } from "./store.ts";
import type { ServiceValue } from "../zerops/projectServices.ts";
import {
  changeDetailLiteral,
  navigationStandingLiteral,
  standingLiterals,
} from "../zerops/standingLiterals.ts";
import { failedTryOnMain } from "../zerops/__fixtures__/changeNotices.ts";

const encodeChange = Schema.encodeSync(HqChange);
const encodeNavigationChange = Schema.encodeSync(HqNavigationChange);

const apply = (inputs: ReadonlyArray<AccountInput>) =>
  inputs.reduce((state, input) => reduceAccount(state, input).state, emptyAccount);

// witness: packages/client-runtime/src/data/families/hqAppDetail.ts |   if (key === "follows") →   if (key === ("followed" as string))
it("ST-FOLLOWS: HQ's record of a started follow, as its spec/live.md names it, reads into the application's detail, a failed repository with its code; breaks: the card never shows the code coming in, in any tab", () => {
  const each = {
    id: "f0b1f7ae-2a5e-4a0b-9d5e-6a1f3f0f7c11",
    repo: "web",
    url: "https://github.com/acme/shop",
    ref: null,
    state: "failed",
    code: "origin_unreadable",
    by: "u-ada",
    at: "2026-12-22T03:10:00Z",
  };
  expect(hqAppDetailFamily.hq!.decode([each], "follows")).toEqual({
    kind: "follows",
    value: [each],
  });
});

// witness: packages/client-runtime/src/data/families/hqAppDetail.ts | repo.remote === undefined && prior?.remote !== undefined → repo.remote == null && prior?.remote !== undefined
it("ST13: An app detail that omits its remote keeps its custody, while an explicit disconnection replaces it", () => {
  const readRepo = Schema.decodeUnknownSync(RepoListEntry);
  const repo = readRepo({
    name: "api",
    mainHead: "a".repeat(40),
    updatedAt: "2026-10-06T00:00:00Z",
    role: "project",
    main: { branch: "main", head: "a".repeat(40), movedAt: null, movedBy: null },
  });
  const repos = (row: typeof repo) => hqAppDetailFamily.hq!.decode([row], "repos")!;
  const connected = readRepo({ ...repo, remote: gitRemote });
  const disconnected = readRepo({ ...repo, remote: null });
  const held = repos(connected);

  expect(hqAppDetailFamily.keepUnsaid!(held, repos(repo), "listing")).toEqual({
    kind: "repos",
    value: [{ ...repo, remote: gitRemote }],
  });
  expect(hqAppDetailFamily.keepUnsaid!(held, repos(disconnected), "listing")).toEqual({
    kind: "repos",
    value: [{ ...repo, remote: null }],
  });
});

// witness: packages/client-runtime/src/data/families/navigationRecord.ts | records.push(value); → if (unread === 0) records.push(value);
it("ST88: An application's changes are read one record at a time: one this build cannot read is left out and the others are read; breaks: one record kept in an older shape takes every change card in its application away", () => {
  const sent = (number: number) =>
    encodeChange(
      changeDetailLiteral(
        navigationStandingLiteral(number, `Draft ${String(number)}`, standingLiterals.working),
      ),
    );
  const older = { ...sent(2), repos: "" };
  const read = hqAppDetailFamily.hq!.decode([sent(1), older, sent(3)], "changes");
  expect(read?.kind === "changes" ? read.value.map(({ number }) => number) : read).toEqual([1, 3]);
});

// witness: packages/client-runtime/src/data/families/navigationRecord.ts | if (record === null || partial) unread += 1; → if (partial) unread += 1;
it("ST91: An application's changes record counts the changes HQ sent that this build could not read; breaks: a change left out reads as no change at all, and the Board says nothing is on it", () => {
  const sent = (number: number) =>
    encodeChange(
      changeDetailLiteral(
        navigationStandingLiteral(number, `Draft ${String(number)}`, standingLiterals.working),
      ),
    );
  const read = hqAppDetailFamily.hq!.decode(
    [sent(1), { ...sent(2), repos: "" }, { ...sent(3), repos: "" }],
    "changes",
  );
  expect(read?.kind === "changes" ? read.unread : read).toBe(2);
});

/** A change as HQ sends it, in this build's shape. */
const sentChange = (number: number) =>
  encodeChange(
    changeDetailLiteral(
      navigationStandingLiteral(number, `Draft ${String(number)}`, standingLiterals.working),
    ),
  );
/** A Preview build this build reads, and the same in a shape it cannot (a part as HQ once said it). */
const readableBuild = encodeChange(failedTryOnMain).previewBuild;
const newerBuild = { ...readableBuild, parts: [{ part: "web", setup: "web", stage: "s" }] };
/** An open change as HQ's navigation sends it. */
const sentOpen = (number: number) =>
  encodeNavigationChange(
    navigationStandingLiteral(number, `Draft ${String(number)}`, standingLiterals.working),
  );
const builtChange = (number: number, previewBuild: unknown) => ({
  ...sentChange(number),
  previewBuild,
});

// witness: packages/client-runtime/src/data/families/navigationRecord.ts | else unread.push(member); → else return null;
it("ST93: A change one of whose sections this build cannot read is kept without that section, which is named unread, and the changes record counts it as not read whole; breaks: one Preview build sent in a newer shape takes its change off the Board, or shows it as never built", () => {
  const read = hqAppDetailFamily.hq!.decode(
    [sentChange(1), builtChange(2, newerBuild), sentChange(3)],
    "changes",
  );
  expect(
    read?.kind === "changes"
      ? {
          numbers: read.value.map(({ number }) => number),
          built: read.value.map((change) => change.previewBuild !== undefined),
          unread: read.unread,
          unreadParts: read.unreadParts,
        }
      : read,
  ).toEqual({
    numbers: [1, 2, 3],
    built: [false, false, false],
    unread: 1,
    unreadParts: ["2.previewBuild"],
  });
});

// witness: packages/client-runtime/src/data/families/hqNavigation.ts | ...(read.unreadParts.length === 0 ? {} : { unreadChanges: read.unreadParts }), → ...{},
it("ST94: An application's open change in navigation one of whose sections this build cannot read is kept without that section, which is named unread; breaks: one open Draft's Preview build in a newer shape takes its change card and Draft mark away, or reads as never built", () => {
  const read = hqAppChangesFamily.hq!.decode(
    { id: "shop", changes: [sentOpen(1), { ...sentOpen(2), previewBuild: newerBuild }] },
    "changes:shop",
  );
  expect({
    numbers: read?.changes?.map(({ number }) => number),
    built: read?.changes?.map((change) => change.previewBuild !== undefined),
    unread: read?.unreadChanges,
  }).toEqual({ numbers: [1, 2], built: [false, false], unread: ["2.previewBuild"] });
});

// witness: packages/client-runtime/src/data/families/hqAppDetail.ts | value: keepUnreadParts(held.value, row.value, row.unreadParts, changeName), → value: row.value,
it("ST95: A change's section this build cannot read keeps the one read before it, and stays absent where none was; breaks: a Preview build HQ resends in a newer shape wipes the build the card showed", () => {
  const decode = (previewBuild: unknown) =>
    hqAppDetailFamily.hq!.decode([sentChange(1), builtChange(2, previewBuild)], "changes")!;
  const builds = (value: ReturnType<typeof decode>) =>
    value.kind === "changes" ? value.value.map((change) => change.previewBuild?.id) : value;
  const held = decode(readableBuild);
  const row = decode(newerBuild);
  expect(builds(hqAppDetailFamily.keepUnsaid!(held, row, "listing"))).toEqual([
    undefined,
    "try-on-main",
  ]);
  expect(builds(hqAppDetailFamily.keepUnsaid!(undefined, row, "listing"))).toEqual([
    undefined,
    undefined,
  ]);
});

// witness: packages/client-runtime/src/data/families/hqNavigation.ts | changes: Schema.Array(Schema.Unknown), → changes: HqNavigationAppChanges.fields.changes,
it("ST89: An application's open changes in navigation are read one record at a time: one this build cannot read is left out and the others are read; breaks: one open Draft kept in an older shape takes every change card and Draft mark in its application away", () => {
  const sent = (number: number) =>
    encodeNavigationChange(
      navigationStandingLiteral(number, `Draft ${String(number)}`, standingLiterals.working),
    );
  const read = hqAppChangesFamily.hq!.decode(
    { id: "shop", changes: [sent(1), { ...sent(2), repos: "" }, sent(3)] },
    "changes:shop",
  );
  expect(read?.changes?.map(({ number }) => number)).toEqual([1, 3]);
});

// witness: packages/client-runtime/src/data/families/hqNavigation.ts | adopted: Schema.optionalKey(Schema.Boolean), → adopt: Schema.optionalKey(Schema.Boolean),
it("ST14: An adopted birth keeps its identity, so its existing project is protected", () => {
  const adopted = {
    id: "birth-ada",
    face: "ada",
    madeBy: "owner",
    intent: { recipe: { revision: "abc" }, agents: ["one"] },
    projectId: "ada",
    adopted: true,
    startedAt: "2026-10-06T10:00:00Z",
    operation: {
      kind: "birth",
      phase: "accepted",
      at: "2026-10-06T10:00:00Z",
      acceptedAt: "2026-10-06T10:00:00Z",
    },
    state: "running",
    offers: ["delete"],
  };
  const structure = Schema.decodeUnknownSync(HqNavigationStructure)({
    id: "shop",
    createdAt: "2026-10-06T09:00:00Z",
    contents: { empty: false, deletingProjectIds: [] },
    projectIds: ["ada"],
    births: [adopted],
    mates: [],
  });
  expect(hqStructureFamily.hq!.decode(structure, "structure:shop")?.births).toEqual([adopted]);
});

// witness: packages/client-runtime/src/data/families/project.ts | from === "push" && userRoles !== undefined → from === "push" && userRoles !== undefined && userRoles.length > 0
it("ST15: A project frame's user roles are the whole override list: an empty list removes every known override", () => {
  const project = {
    id: "p1",
    clientId: ORG,
    name: "p1",
    status: "ACTIVE",
    lastUpdate: "2026-10-06T10:00:00Z",
  };
  const row = (patch: Readonly<Record<string, unknown>>, version: number | null) => ({
    family: "project" as const,
    id: project.id,
    value: projectFamily.zerops!.decode({ ...project, ...patch })!.value,
    revision: { kind: "zerops" as const, version },
  });
  const renamed = { name: "Renamed", lastUpdate: "2026-10-06T10:05:00Z" };
  const scope = projectsScope(ORG);
  const granted = apply([
    ...liveProjects(ORG, [project]),
    {
      kind: "rows",
      scope: detailScopeOf(ORG, { family: "project", listing: "project", ownerId: "p1" }),
      generation: 0,
      method: "read",
      via: "zerops-read",
      rows: [
        row(
          {
            userRoles: [
              { clientUserId: "cu-1", roleCode: "BASIC_USER" },
              { clientUserId: "cu-dev", roleCode: "OWNER" },
            ],
          },
          null,
        ),
      ],
    },
    {
      kind: "rows",
      scope,
      generation: 1,
      method: "read",
      via: "zerops-read",
      rows: [row({ ...renamed, userRoles: [{ mine: true, roleCode: "READ_ONLY" }] }, 3)],
    },
  ]);
  expect(readsOfState(granted).fact("project", "p1")).toMatchObject({
    value: {
      userRoles: [
        { clientUserId: "cu-1", roleCode: "BASIC_USER" },
        { clientUserId: "cu-dev", roleCode: "OWNER" },
      ],
      viewerRoleCode: "READ_ONLY",
    },
  });
  const updated = reduceAccount(granted, {
    kind: "rows",
    scope,
    generation: 1,
    method: "push",
    via: "zerops-realtime",
    rows: [row({ ...renamed, userRoles: [] }, 4)],
  });
  const fact = readsOfState(updated.state).fact("project", "p1");
  expect(
    fact.kind === "known"
      ? [fact.value.name, fact.value.userRoles, fact.value.viewerRoleCode]
      : null,
  ).toEqual(["Renamed", [], undefined]);
});

// witness: packages/client-runtime/src/data/families/project.ts | if (!isKnownRole(role)) { → if (false) {
it("ST-ROLE-UNREAD: A project of the plain list where the viewer's role is empty or a word this build does not know is left out and the list counts as not whole, while NO_ACCESS leaves it out of a whole one; breaks: a cut answer drops a project as if the person had no access", () => {
  const listed = (roleCode: string) => {
    const read = projectFamily.zerops!.firstRead!.items(
      {
        list: ["p1", "p2"].map((id) => ({
          id,
          clientId: ORG,
          name: id,
          status: "ACTIVE",
          userRoles: id === "p1" ? [{ clientUserId: "member", roleCode }] : [],
        })),
      },
      { orgId: ORG, membershipId: "member", roleCode: "ADMIN" },
    );
    return [read?.whole, read?.items.map((item) => (item as { readonly id: string }).id)];
  };
  expect(listed("")).toEqual([false, ["p2"]]);
  expect(listed("CUSTOM")).toEqual([false, ["p2"]]);
  expect(listed("NO_ACCESS")).toEqual([true, ["p2"]]);
  expect(listed("READ_ONLY")).toEqual([true, ["p1", "p2"]]);
});

// witness: packages/client-runtime/src/data/families/service.ts | new Set(["appVersionId", "appVersionName"]) → new Set(["appVersionId", "appVersionName", "ZEROPS_YAML"])
it("ST16: A service keeps only the variables surfaces read; every other is dropped at decode", () => {
  const variable = (key: string, content: string) => ({
    _version: 3,
    id: `${key}-id`,
    clientId: "org",
    projectId: "p1",
    serviceStackId: "s1",
    serviceStackName: "app",
    key,
    content,
    type: "USER",
    editable: true,
    sensitive: false,
    internal: false,
    created: "2026-10-07T10:00:00Z",
    lastUpdate: "2026-10-07T11:00:00Z",
  });
  const row = serviceFamily.zerops!.decode({
    id: "s1",
    projectId: "p1",
    name: "app",
    status: "ACTIVE",
    userData: [
      variable("appVersionId", "v1"),
      variable("appVersionName", "build 7"),
      variable("ZEROPS_YAML", "secret: hunter2"),
      variable("DB_PASSWORD", "hunter2"),
    ],
  });
  expect(row?.value.userData).toEqual([
    { key: "appVersionId", content: "v1" },
    { key: "appVersionName", content: "build 7" },
  ]);
  expect(JSON.stringify(row)).not.toContain("hunter2");
});

// witness: packages/client-runtime/src/data/families/service.ts | const fields = { ...rest, status: serviceStatusOf(status) }; → const fields = { ...rest, status };
it("ST-STATUSDOOR: A service's and a project's status are read once at the door into Zerops' own word, and a word this build does not know arrives marked unknown, so no reader takes it for running, failed or stopped; breaks: a status Zerops adds reads as a plain word every reader compares against its own list, and one reader calls it running while another calls it down", () => {
  const service = (status: string) =>
    serviceFamily.zerops!.decode({ id: "s1", projectId: "p1", name: "app", status })?.value.status;
  const project = (status: string) =>
    projectFamily.zerops!.decode({ id: "p1", name: "Shop", clientId: "org", status })?.value.status;
  expect([service("ACTIVE"), service("SERVICE_STOPPED"), service("HIBERNATING")]).toEqual([
    "ACTIVE",
    "SERVICE_STOPPED",
    { unknown: "HIBERNATING" },
  ]);
  expect([project("STOPPED"), project("DELETED")]).toEqual(["STOPPED", { unknown: "DELETED" }]);
});

// witness: packages/client-runtime/src/data/families/service.ts | const source = now.source ?? before.source; → const source = now.source;
it("ST17: What the plain list said of the version a service runs stays with it while a pushed row names that version by its id alone, and a new version keeps which one it replaced; breaks: every push of a running service sends a read of its version, and a service that ran nothing reads Checking when its first deploy goes out", () => {
  const row = (activeAppVersion: Readonly<Record<string, unknown>>) =>
    serviceFamily.zerops!.decode({
      id: "s1",
      projectId: "p1",
      name: "app",
      status: "ACTIVE",
      activeAppVersion,
    })!.value;
  const keep = (held: ServiceValue, said: ServiceValue) =>
    serviceFamily.keepUnsaid!(held, { ...held, ...said }, "push");
  const listed = row({ id: "v1", source: "NONE" });
  const same = keep(listed, row({ id: "v1" }));
  expect([same.activeAppVersion?.source, same.versionBefore]).toEqual(["NONE", undefined]);
  const next = keep(listed, row({ id: "v2" }));
  expect([next.activeAppVersion?.source, next.versionBefore]).toEqual([
    undefined,
    { id: "v1", source: "NONE" },
  ]);
  expect(keep(next, row({ id: "v2" })).versionBefore).toEqual({ id: "v1", source: "NONE" });
  expect(keep(next, row({ id: "v2", source: "GIT" })).versionBefore).toBeUndefined();
});

// witness: packages/client-runtime/src/data/families/publicRouting.ts | listed === "member" ? (value.projectId ?? null) : null → value.projectId ?? null
it("ST18: A subdomain turned off leaves the project by the listing's delete alone", () => {
  const scope = routingsScope(ORG);
  const routing = publicRoutingFamily.zerops!.decode({
    id: "r1",
    projectId: "p1",
    isEditable: false,
    sslEnabled: true,
    domains: [
      {
        domainName: "buntest-demo-3000.prg1.zerops.app",
        dnsCheckStatus: "OK",
        sslStatus: "ACTIVE",
      },
    ],
    locations: [{ path: "/", port: 3000, serviceStackId: "s1" }],
  })!;
  const live = apply([
    ...liveProjects(ORG, [{ id: "p1" }]),
    { kind: "stream", key: scope, now: 0, event: { kind: "demand", demanded: true } },
    { kind: "stream", key: scope, now: 0, event: { kind: "attempt" } },
    { kind: "stream", key: scope, now: 0, event: { kind: "handshake" } },
    { kind: "baseline-begin", scope, generation: 1 },
    {
      kind: "baseline-commit",
      scope,
      generation: 1,
      via: "zerops-realtime",
      members: ["r1"],
      rows: [
        { family: "publicRouting", id: "r1", value: routing.value, revision: zeropsVersion(1) },
      ],
    },
    { kind: "stream", key: scope, now: 0, event: { kind: "baseline-committed" } },
  ]);
  expect([...indexOf(live, "routingProject", "p1")]).toEqual(["r1"]);
  const removed = reduceAccount(live, {
    kind: "membership",
    scope,
    generation: 1,
    delta: { add: [], remove: ["r1"] },
  });
  expect([...indexOf(removed.state, "routingProject", "p1")]).toEqual([]);
  expect(
    removed.directives.filter(
      (directive) => directive.kind === "resolve-rows" || directive.kind === "verify-absence",
    ),
  ).toEqual([]);
});

// witness: packages/client-runtime/src/data/families/projectSpend.ts | return wall - offsetAt(first, timeZone); → return wall - offsetAt(first - 86_400_000, timeZone);
it("ST19: A spend day begins at midnight in its time zone, across a clock change too", () => {
  expect(midnightIn("2026-10-26", "Europe/Prague")).toBe(Date.parse("2026-10-25T23:00:00.000Z"));
});

// witness: packages/client-runtime/src/data/families/projectSpend.ts | ...(ownerId === orgId ? [] : [{ name: "projectId", operator: "eq", value: ownerId }]), → ...(ownerId !== orgId ? [] : [{ name: "projectId", operator: "eq", value: ownerId }]),
it("ST87: A Zerops project's spend is asked of billing for that project alone, and its recorded answer reads as that project's days; breaks: a project page reads the whole organization's spend", () => {
  const read = projectSpendFamily.sampled!;
  const answer = read.decode(
    recordedValue(
      "POST /transaction-debit/group-by-search 200",
      "zerops/project-spend.one-project",
    ),
  );
  expect({
    search: read.search!({ orgId: "org-a", ownerId: "project-a" }).search,
    projects: Object.keys(answer?.byProject ?? {}),
    lastDay: answer?.lastDay,
    complete: answer?.complete,
  }).toEqual({
    search: [
      { name: "clientId", operator: "eq", value: "org-a" },
      { name: "projectId", operator: "eq", value: "project-a" },
    ],
    projects: ["project-a"],
    lastDay: "2026-12-08",
    complete: true,
  });
  expect(answer?.byProject["project-a"]?.["2026-12-08"]).toBeCloseTo(0.017723, 6);
});

// witness: packages/client-runtime/src/data/families/process.ts | ended: (value) => processEnded(value.status), → ended: (value) => !processRunning(value.status),
it("ST-PROCESSEND: A process row ends only on a word Zerops ends a process with, finished, failed or canceled; a running word or one this build does not know keeps it, so the running list is not emptied by a word it cannot read; breaks: a process in a status Zerops adds drops out of the running work as if it had ended, and the work it holds reads as done", () => {
  const ended = (status: string) =>
    processFamily.ended!(
      processValue({ id: "p", projectId: "x", status: processStatusOf(status) }),
    );
  expect(["FINISHED", "FAILED", "CANCELED"].map(ended)).toEqual([true, true, true]);
  expect(["PENDING", "RUNNING", "ROLLBACKING", "CANCELING"].map(ended)).toEqual([
    false,
    false,
    false,
    false,
  ]);
  expect(["PAUSED", "CANCELLED"].map(ended)).toEqual([false, false]);
});

// witness: packages/client-runtime/src/data/families/organizationMonthSpend.ts | const next = spendMonthStart(addDays(month, 31)); → const next = spendMonthStart(addDays(month, 28));
it("ST-MONTHSPEND: The organization's months are asked by calendar month in the viewer's zone, from the first of last month to the first of next, and a month's bucket reads as its first day; breaks: This month or Last month is cut on another clock than the page's days", () => {
  const read = organizationMonthSpendFamily.sampled!;
  const search = read.search!({ orgId: "org-a", ownerId: "org-a" });
  expect([search.groupBy, search.timeGroupBy]).toEqual(["projectId", "1M"]);
  expect([
    monthWindow(Date.parse("2026-12-11T05:00:00.000Z"), "Europe/Prague"),
    monthWindow(Date.parse("2027-02-28T23:30:00.000Z"), "Europe/Prague"),
  ]).toEqual([
    { from: "2026-10-31T23:00:00.000Z", till: "2026-12-31T23:00:00.000Z" },
    { from: "2027-01-31T23:00:00.000Z", till: "2027-03-31T22:00:00.000Z" },
  ]);
  expect(
    read.decode({
      items: [
        { projectId: "p1", from: "2026-11-01T00:00:00+01:00", sumTotalPrice: 347.2361 },
        { projectId: "p1", from: "2026-12-01T00:00:00+01:00", sumTotalPrice: 89.24 },
        { projectId: null, from: "2026-12-01T00:00:00+01:00", sumTotalPrice: 0.7 },
      ],
      totalHits: 3,
      from: "2026-10-31T23:00:00.000Z",
      till: "2026-12-31T23:00:00.000Z",
    }),
  ).toEqual({
    month: "2026-12-01",
    byProject: { p1: { "2026-11-01": 347.2361, "2026-12-01": 89.24 } },
    outsideProjects: { "2026-12-01": 0.7 },
    names: {},
    complete: true,
  });
});

// witness: packages/client-runtime/src/data/families/organizationAddonSpend.ts | return days < month ? days : month; → return month;
it("ST-ADDONSFROM: Add-on charges are asked from the earliest day Spending counts, the first of last month or the 30 days' own first; breaks: on 1 March the 30 days leave out a core charged on 31 January", () => {
  expect([
    addonsFrom(Date.parse("2027-03-01T09:00:00.000Z"), "UTC"),
    addonsFrom(Date.parse("2026-12-11T09:00:00.000Z"), "UTC"),
  ]).toEqual(["2027-01-31T00:00:00.000Z", "2026-11-01T00:00:00.000Z"]);
});

// witness: packages/client-runtime/src/data/families/usage.ts | { name: "billingEnabled", operator: "is", value: true }, →
it("ST20: Usage is asked in the project's own organization, whichever organization is shown, and of the containers Zerops charges for; breaks: an HA PostgreSQL planned on 3 servers reads HA · 5 once it runs, with its two free proxies", () => {
  const query = usageFamily.zeropsQuery!.body({
    orgId: "shown",
    ownerId: usageOwnerOf("project-org", "p1"),
  });
  expect(query.search).toEqual([
    { name: "clientId", operator: "eq", value: "project-org" },
    { name: "projectId", operator: "eq", value: "p1" },
    { name: "billingEnabled", operator: "is", value: true },
  ]);
});

// witness: packages/client-runtime/src/data/families/mateWorkspace.ts | value.expiresAt <= now); → value.expiresAt < now);
it("ST78: A Mate's signed address is expired from its expiry time on, and one without a finite expiry is never taken as current", () => {
  const signed = { relativeUrl: "/signed", expiresAt: 900 };
  expect(assetUrlExpired(signed, 899)).toBe(false);
  expect(assetUrlExpired(signed, 900)).toBe(true);
  expect(assetUrlExpired(signed, 901)).toBe(true);
  expect(assetUrlExpired({ relativeUrl: "/signed", expiresAt: Number.NaN }, 0)).toBe(true);
});

const summaryAt = "2026-12-08T10:00:00.000Z";
const relayedHealth = {
  source: { environmentId: "env", epoch: 1, incarnation: "run", revision: 7 },
  sampledAt: summaryAt,
  evidence: {
    status: "strained",
    severity: "critical",
    resources: ["disk"],
    memory: null,
    io: null,
    disk: { free: 0, total: 1024 },
    unavailable: [],
  },
};
const relayedAttention = {
  source: { environmentId: "env", epoch: 1, incarnation: "run", revision: 4 },
  mainThreadId: "main",
  lastThreadId: "main",
  working: 1,
  waiting: 0,
  results: [],
  questions: [],
  truncated: false,
};
const identity = {
  environmentId: "env",
  serverVersion: "0.16.400",
  signIn: "not-needed",
  runsWithoutSignIn: true,
  board: { protocol: 1 },
  previews: { protocol: 3 },
};
const mainThread = {
  id: "main",
  title: "Ship it",
  hasPendingApprovals: false,
  hasPendingUserInput: false,
  hasActionableProposedPlan: false,
  interactionMode: "default",
  backgroundLiveness: null,
  session: null,
  latestTurn: null,
  latestUserMessageAt: summaryAt,
  updatedAt: summaryAt,
  latestUserMessagePreview: { text: "Ship it" },
  latestMessagePreview: null,
  planProgress: null,
  pendingQuestion: null,
  usagePause: null,
  liveStep: null,
};
const said = {
  identity,
  main: mainThread,
  threads: { list: [], omitted: 0 },
  conversations: [],
  crew: { status: "off" },
  logins: {},
  presence: { online: true, since: summaryAt, overview: "live" },
  health: relayedHealth,
  healthState: "live",
  attention: relayedAttention,
  attentionState: "live",
};
const none = {
  ...said,
  main: null,
  threads: null,
  conversations: null,
  crew: null,
  logins: null,
  health: null,
  healthState: "none",
  attention: null,
  attentionState: "none",
};
const stored = {
  ...said,
  presence: { online: false, since: summaryAt, overview: "stored" },
  healthState: "stored",
  attentionState: "stored",
};
const readSummary = (raw: unknown) => {
  const key = mateSummaryKeyOf("ada");
  return {
    mate: hqMateFamily.hq!.decode(raw, key),
    attention: mateAttentionFamily.hq!.decode(raw, key),
    health: mateSummaryHealthOf(raw),
  };
};

const summaryStates = [
  {
    state: "every section said, relayed live",
    raw: said,
    overview: {
      identity,
      main: mainThread,
      threads: { list: [], omitted: 0 },
      conversations: [],
      crew: { status: "off" },
      logins: {},
    },
    attention: relayedAttention,
    health: { health: relayedHealth, live: true },
  },
  {
    state: "no section said",
    raw: none,
    overview: { identity, main: null },
    attention: null,
    health: null,
  },
  {
    state: "every section said, stored while the Mate is away",
    raw: stored,
    overview: {
      identity,
      main: mainThread,
      threads: { list: [], omitted: 0 },
      conversations: [],
      crew: { status: "off" },
      logins: {},
    },
    attention: relayedAttention,
    health: { health: relayedHealth, live: false },
  },
];

// witness: packages/client-runtime/src/data/families/hqMate.ts | if (value !== undefined && (value !== null || section === "main")) overview[section] = value; → if (value !== undefined) overview[section] = value;
it("ST92: A Mate's summary reads into its menu state, its attention and its health as HQ relays them, whether every section is said live, none is said, or every section is stored while the Mate is away; breaks: the menu, the badge or the strain warning shows a section other than the one HQ relayed", () => {
  for (const { state, raw, overview, attention, health } of summaryStates) {
    const read = readSummary(raw);
    expect(read.mate?.presence, state).toEqual(raw.presence);
    expect(read.mate?.overview, state).toEqual(overview);
    expect(read.mate?.attention, state).toEqual(raw.attention);
    expect(read.mate?.attentionState, state).toEqual(raw.attentionState);
    expect(read.attention, state).toEqual(attention);
    expect(read.health, state).toEqual(health);
  }
});

// witness: packages/client-runtime/src/data/families/version.ts | held.value.activeAppVersion?.id !== versionId; → held.value.activeAppVersion?.id === versionId;
it("ST-VERSION-MOVED: A version's pipeline is read again when the process building it changes its status and when a service begins to run it, by no other push; breaks: a finished build's steps stay running until the page is opened again, or every push of a service reads them", () => {
  const live = readsOfState(
    apply(
      liveZerops({
        running: [
          { id: "b1", projectId: "p1", status: "RUNNING", appVersion: { id: "v2", source: "GIT" } },
        ],
        services: [{ id: "s1", projectId: "p1", activeAppVersion: { id: "v1" } }],
      }),
    ),
  );
  const build = (status: "RUNNING" | "FINISHED"): Row => ({
    family: "process",
    id: "b1",
    revision: zeropsVersion(2),
    value: processValue({
      id: "b1",
      projectId: "p1",
      status,
      appVersion: { id: "v2", source: "GIT" },
    }),
  });
  const runs = (id: string): Row => ({
    family: "service",
    id: "s1",
    revision: zeropsVersion(2),
    value: { id: "s1", projectId: "p1", name: "app", status: "ACTIVE", activeAppVersion: { id } },
  });
  expect(
    [build("RUNNING"), build("FINISHED"), runs("v1"), runs("v2")].map((row) => [
      versionMoved("v1", row, live),
      versionMoved("v2", row, live),
    ]),
  ).toEqual([
    [false, false],
    [false, true],
    [false, false],
    [false, true],
  ]);
});

// witness: packages/client-runtime/src/data/families/serviceTypeLimits.ts |       onSome: (version) => (version.status === "ACTIVE" ? [version.config] : []), →       onSome: (version) => [version.config],
it("ST-TYPE-LIMITS: What an organization may set a service type to is Zerops' answer for that organization, its active versions taken together, a managed type with no container count; breaks: a free-tier person is offered more than Zerops lets the organization set, or a retired version's narrower bounds cut what the person may set", () => {
  // Recorded shape of GET /client/{id}/settings/stack-type/{type} for a free-tier organization (2026-12-21), trimmed.
  const runtime = {
    serviceStackTypeVersionList: [
      {
        id: "x",
        name: "x",
        status: "ACTIVE",
        config: {
          verticalAutoscaling: {
            minResource: { cpuCoreCount: 1, memoryGBytes: 0.125, diskGBytes: 1 },
            maxResource: { cpuCoreCount: 3, memoryGBytes: 6, diskGBytes: 100 },
            cpuMode: "SHARED",
          },
          horizontalAutoscaling: { maxContainerCount: 3, minContainerCount: 1 },
        },
      },
      {
        id: "x",
        name: "x",
        status: "DISABLED",
        config: {
          verticalAutoscaling: {
            minResource: { cpuCoreCount: 1, memoryGBytes: 0.5, diskGBytes: 1 },
            maxResource: { cpuCoreCount: 1, memoryGBytes: 1, diskGBytes: 100 },
            cpuMode: "SHARED",
          },
          horizontalAutoscaling: { maxContainerCount: 1, minContainerCount: 1 },
        },
      },
    ],
  };
  const database = {
    serviceStackTypeVersionList: [
      {
        id: "x",
        name: "x",
        status: "ACTIVE",
        config: {
          verticalAutoscaling: {
            minResource: { cpuCoreCount: 1, memoryGBytes: 1, diskGBytes: 1 },
            maxResource: { cpuCoreCount: 3, memoryGBytes: 6, diskGBytes: 100 },
            cpuMode: "SHARED",
          },
          horizontalAutoscaling: null,
        },
      },
    ],
  };
  const decode = serviceTypeLimitsFamily.sampled!.decode;
  expect(decode(runtime)).toEqual({
    cores: { least: 1, most: 3 },
    memory: { least: 0.125, most: 6 },
    containers: { most: 3 },
  });
  expect(decode(database)).toEqual({
    cores: { least: 1, most: 3 },
    memory: { least: 1, most: 6 },
    containers: undefined,
  });
  expect(decode({ serviceStackTypeVersionList: [] })).toBeNull();
  expect(
    ["nodejs@22", "php-nginx@8.4", "go@1", "postgresql@16", "ubuntu/bun@1"].map(serviceTypeOf),
  ).toEqual(["nodejs", "php_nginx", "golang", "postgresql", "bun"]);
});

const sentMate = (projectId: string) => ({
  key: projectId,
  projectId,
  automated: false,
  coming: false,
  bornAt: "2026-12-01T10:00:00.000Z",
});
const sentTask = (id: string) => ({
  id,
  title: id,
  label: "Board",
  url: null,
  state: "queued",
  mate: null,
  requestedBy: null,
  createdAt: "2026-12-01T10:00:00Z",
  startedAt: null,
  endedAt: null,
  spentUsd: null,
  workedMs: null,
  detail: null,
  change: null,
  pullRequest: null,
  link: null,
  ...hqFiled(id, id, "queued"),
});
const sentRelease = (tag: string) => ({
  tag,
  sha: "a".repeat(40),
  entries: [],
  by: "ada",
  at: "2026-12-01T10:00:00Z",
  state: "approved",
  reason: null,
  rollbackOf: null,
  effects: [],
  tags: [],
});
const sentComment = (id: string) => ({
  id,
  authorUserId: "ada",
  authorMateProjectId: null,
  body: "Looks right.",
  createdAt: "2026-12-01T10:00:00Z",
});
const sentWait = (key: string) => ({ kind: "change", key });
const sentDesign = (name: string) => ({
  name,
  title: null,
  at: null,
  by: [],
  merged: false,
  sha: "a".repeat(40),
});

// witness: packages/client-runtime/src/zerops/hq/lists.ts | if (Option.isSome(value)) entries.push(value.value); → if (Option.isSome(value) && unread.length === 0) entries.push(value.value);
it("ST-EACHENTRY: Every list a screen reads from HQ is read one entry at a time: one this build cannot read is left out and the others stand; breaks: one Mate, task, wait, comment or live change kept in another shape empties the menu, the Board or the conversation it stands in", () => {
  const nav = <V>(
    family: { readonly hq?: { decode(raw: unknown, key: string): V | null } | undefined },
    raw: unknown,
  ) => family.hq!.decode(raw, "");
  const live = hqLiveWorkFamily.sampled!.decode({
    changes: [sentChange(1), { ...sentChange(2), repos: "" }, sentChange(3)],
    more: 0,
    count: 3,
    brought: {},
  } as never);
  const releases = hqLiveWorkFamily.sampled!.decode({
    releases: [sentRelease("v0.1.3"), { ...sentRelease("v0.1.2"), by: 5 }, sentRelease("v0.1.1")],
    more: false,
  } as never);
  expect({
    ungrouped: nav(hqOrganizationFamily, {
      build: "b1",
      viewer: { firstSignedInAt: null, founder: false },
      ungroupedMates: [sentMate("ada"), { ...sentMate("ben"), bornAt: 5 }, sentMate("cyd")],
    })?.ungroupedMates?.map(({ key }) => key),
    mates: nav(hqStructureFamily, {
      id: "shop",
      mates: [sentMate("ada"), { ...sentMate("ben"), bornAt: 5 }, sentMate("cyd")],
    })?.mates?.map(({ key }) => key),
    waits: nav(hqAppWaitsFamily, {
      id: "shop",
      rows: [sentWait("1"), { key: "2" }, sentWait("3")],
    })?.rows?.map(({ key }) => key),
    orgWaits: nav(hqOrgWaitsFamily, {
      rows: [sentWait("1"), { key: "2" }, sentWait("3")],
    })?.rows?.map(({ key }) => key),
    mateWaits: nav(matePartsFamily, {
      waits: [sentWait("1"), { key: "2" }, sentWait("3")],
    })?.waits?.map(({ key }) => key),
    card: nav(hqAppBoardFamily, {
      id: "shop",
      card: {
        making: 0,
        notStarted: 3,
        tasks: [sentTask("1"), { ...sentTask("2"), state: "later" }, sentTask("3")],
      },
    })?.card?.tasks.map(({ id }) => id),
    designs: nav(hqAppDesignsFamily, {
      id: "shop",
      count: 3,
      recent: [sentDesign("1"), { ...sentDesign("2"), by: "ada" }, sentDesign("3")],
    })?.recent?.map(({ name }) => name),
    rollouts: Option.getOrUndefined(
      decodeAppDeliveries({
        id: "shop",
        rollouts: [
          { id: "1", planned: true, note: null },
          { id: "2", planned: "yes", note: null },
          { id: "3", planned: true, note: null },
        ],
      }),
    )?.rollouts?.map(({ id }) => id),
    comments: nav(hqDiscussionFamily, {
      comments: [sentComment("1"), { ...sentComment("2"), body: null }, sentComment("3")],
    })?.comments.map(({ id }) => id),
    live: live?.of === "live" ? live.changes.map(({ number }) => number) : live,
    releases: releases?.of === "releases" ? releases.releases.map(({ tag }) => tag) : releases,
  }).toEqual({
    ungrouped: ["ada", "cyd"],
    mates: ["ada", "cyd"],
    waits: ["1", "3"],
    orgWaits: ["1", "3"],
    mateWaits: ["1", "3"],
    card: ["1", "3"],
    designs: ["1", "3"],
    rollouts: ["1", "3"],
    comments: ["1", "3"],
    live: [1, 3],
    releases: ["v0.1.3", "v0.1.1"],
  });
});

// witness: packages/client-runtime/src/zerops/hq/lists.ts |   if (told.has(name)) return; →   if (!told.has(name)) return;
it("ST-ENTRYTOLD: An entry left out of a list is logged once, by its list and id, however often HQ sends it; breaks: an entry nobody can see is missing with nothing to find it by, or fills the log on every delivery", () => {
  const lines: string[] = [];
  const written = console.log;
  console.log = (...line: ReadonlyArray<unknown>) => {
    lines.push(line.map((part) => JSON.stringify(part)).join(" "));
  };
  try {
    const sent = [{ ...sentOpen(41), repos: "" }, sentOpen(42)];
    for (let time = 0; time < 2; time += 1)
      hqAppChangesFamily.hq!.decode({ id: "shop", changes: sent }, "changes:shop");
    expect(lines.filter((line) => line.includes("41") && line.includes("changes"))).toHaveLength(1);
  } finally {
    console.log = written;
  }
});
