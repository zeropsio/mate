import { expect, it } from "vite-plus/test";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import type { ZeropsOrganizationMember } from "@t3tools/client-runtime/zerops";
import { makeHqApi } from "@t3tools/client-runtime/zerops/hq";

import { addedMateBirth, mateSetUpBirth } from "../../zerops/mateBirths.logic.ts";
import {
  editedAccess,
  NO_EDITS,
  refusedAccess,
  showsSent,
  withChoice,
  withAccessEdits,
  withPicks,
} from "../settings/teamMember.logic.ts";
import { teamMemberChange } from "../settings/teamSettings.logic.ts";
import { newProjectIntent, type NewProjectAsk } from "../../zerops/newProjectBirth.ts";
import type { SharedBirth } from "@t3tools/client-runtime/data";
import { chiefOverviewWay, chiefPageView } from "./chief/chiefTop.logic.ts";
import { accessChanges, hqProjectsChanges } from "@t3tools/client-runtime/zerops/projectPeople";

// witness: apps/web/src/zerops/mateBirths.logic.ts | role: input.kind === "mate" ? "dev" : "stage", → role: "dev",
it("MN64: A stage added with its own Mate is created in the card's application and placed as a stage, and an added Mate as a Mate; breaks: Add stage makes a second dev Mate", () => {
  const added = (kind: "mate" | "devstage") => {
    const birth = addedMateBirth({
      groupId: "app-1",
      role: kind === "mate" ? "dev" : "stage",
      kind,
      choice: { withAgent: true, recipe: { kind: "none" } },
      projectName: "Shop - Stage",
      displayName: "Stage",
      agents: [],
      accessChanges: [],
    });
    return [birth.appId, birth.intent.placement];
  };
  expect(added("devstage")).toEqual(["app-1", { role: "stage", name: "Stage", chief: false }]);
  expect(added("mate")).toEqual(["app-1", { role: "dev", name: "Stage", chief: false }]);
});

// witness: apps/web/src/zerops/mateBirths.logic.ts | revision: choice.recipe.revision, → revision: choice.recipe.revision, yaml: choice.recipe.yaml,
it("MN140: Adding a Mate from a tier sends its recipe revision and none of the tier's project variables to HQ, which reads them itself, and HQ gives the refusal for a second zcp service", async () => {
  const revision = "a".repeat(40);
  const expiresAt = "2099-01-01T00:00:00.000Z";
  const writes: unknown[] = [];
  const api = makeHqApi({
    reloadRequired: () => {},
    orgId: "org-1",
    address: "https://hq.example",
    accessToken: async () => ({ token: "person-token", expiresAt }),
    openSocket: () => {
      throw new Error("No socket in this case");
    },
    fetch: async (url, init) => {
      const path = new URL(url).pathname;
      if (path === "/api/door") return Response.json({ session: "session-1", expiresAt });
      writes.push([path, init?.method, JSON.parse(String(init?.body))]);
      return Response.json({ code: "conflict", reason: "recipe_declares_zcp" }, { status: 409 });
    },
  });
  const birth = addedMateBirth({
    groupId: "app-1",
    role: "dev",
    kind: "mate",
    choice: {
      withAgent: true,
      recipe: {
        kind: "tier",
        tier: "mate",
        revision,
        tierFacts: {
          corePackage: "LIGHT",
          services: [
            { hostname: "extra", type: "zcp@1", role: "managed", available: false, copies: 1 },
          ],
        },
        yaml: "project:\n  envVariables:\n    MODE: demo\nservices:\n  - hostname: extra\n    type: zcp@1\n",
      },
    },
    projectName: "Shop - Echo",
    displayName: "Echo",
    agents: ["codex"],
    accessChanges: [],
  });
  await expect(api.createBirth({ id: "birth-1", ...birth })).rejects.toMatchObject({
    reason: "recipe_declares_zcp",
    message:
      "The recipe declares a zcp service. Remove it from the recipe before adding a Mate. The Mate brings its own zcp service.",
  });
  expect(writes).toEqual([
    [
      "/api/births",
      "POST",
      {
        id: "birth-1",
        appId: "app-1",
        face: "",
        intent: {
          projectName: "Shop - Echo",
          recipe: { kind: "tier", id: "group", tier: "mate", revision },
          agents: ["codex"],
          standUp: true,
          automated: false,
          placement: { role: "dev", name: "Echo", chief: false },
          location: null,
          access: { changes: [] },
        },
        accessToken: "person-token",
        expiresAt,
      },
    ],
  ]);
});

// witness: apps/web/src/zerops/mateBirths.logic.ts | projectId: input.project.id, → projectId: input.id,
it("MN65: Set up Mate's Create names the project it was pressed on, under the press's own birth id; breaks: HQ makes a new project beside the one the person chose", () => {
  const birth = mateSetUpBirth({
    id: "b1",
    project: { id: "p1", name: "shop", status: "ACTIVE" },
    candidates: [],
    agents: [],
    owner: null,
  });
  expect([birth.id, birth.projectId, birth.intent.placement.role]).toEqual(["b1", "p1", "dev"]);
});

// witness: apps/web/src/zerops/newProjectBirth.ts | chief: ask.chief === true → chief: false
it("MN55: Only a Chief's Create is placed as a Chief; breaks: Set up Chief makes an ordinary Mate, or New project makes a Chief", () => {
  const ask: NewProjectAsk = {
    organizationId: "org-1",
    creator: "cu-1",
    birthId: "b1",
    name: "Shop",
    botName: "Rye",
    face: { tint: "slate", shape: "squircle" },
    locationId: null,
    agents: [],
  };
  expect([
    newProjectIntent({ ...ask, chief: true }).placement.chief,
    newProjectIntent(ask).placement.chief,
  ]).toEqual([true, false]);
});

// witness: apps/web/src/components/zerops/chief/chiefTop.logic.ts | if (own !== null) return { kind: "coming", projectId: own }; → if (own === "never") return { kind: "coming", projectId: own };
it("MN56: The Chief page offers Set up Chief only to a person known to have none, shows one they have coming, and holds its frame while that is unknown; breaks: a person with a Chief is offered a second", () => {
  const view = (own: string | null | undefined) =>
    chiefPageView({
      own,
      setup: { phase: "idle" },
      pressedAt: null,
      birth: undefined,
      mayCreate: true,
    });
  expect([view(null), view("p1"), view(undefined)]).toEqual([
    { kind: "offer", blocked: undefined },
    { kind: "coming", projectId: "p1" },
    { kind: "reading" },
  ]);
});

// witness: apps/web/src/components/zerops/chief/chiefTop.logic.ts | if (birth.projectId !== null) return → if (birth.projectId === "never") return
it("MN-CHIEFBIRTH: A Chief being set up stands as one coming Mate from its press to its conversation: made here until its project is, then on the Chief's own page, and as its birth's stage only where HQ stopped it or takes it back; breaks: the page goes through several screens and a Delete comes and goes while nothing is asked", () => {
  const startedAt = 1_000;
  const birth = (change: Partial<SharedBirth>): SharedBirth => ({
    id: "b1",
    appId: "app",
    appName: "Chief · Ada",
    face: "slate:squircle",
    chief: true,
    projectId: null,
    importProcessId: null,
    intent: undefined,
    startedAt,
    progress: { phase: "creating-project", next: { kind: "wait", for: "hq" }, reason: null },
    state: "running",
    offers: [],
    deletes: "birth",
    ...change,
  });
  const view = (given: SharedBirth | undefined, pressedAt: number | null = null) =>
    chiefPageView({
      own: null,
      setup: { phase: "running", birthId: "b1" },
      pressedAt,
      birth: given,
      mayCreate: true,
    });
  const stopped = birth({ state: "failed" });
  const takenBack = birth({
    progress: { phase: "deleting-project", next: { kind: "wait", for: "hq" }, reason: null },
  });
  expect([
    view(undefined, 900),
    view(birth({}), 900),
    view(birth({})),
    view(birth({ projectId: "p1" }), 900),
    view(stopped),
    view(takenBack),
  ]).toEqual([
    { kind: "making", since: 900 },
    { kind: "making", since: 900 },
    { kind: "making", since: startedAt },
    { kind: "coming", projectId: "p1" },
    { kind: "birth", birth: stopped },
    { kind: "birth", birth: takenBack },
  ]);
});

// witness: apps/web/src/components/zerops/chief/chiefTop.logic.ts | return threadRef === null → return threadRef !== null
it("MN57: A Chief's Overview opens in its conversation's panel, and on the Overview page where it has none; breaks: the header leads nowhere from a Chief with no conversation", () => {
  const threadRef = {
    environmentId: EnvironmentId.make("env-chief"),
    threadId: ThreadId.make("thread-chief"),
  };
  expect([chiefOverviewWay(null), chiefOverviewWay(threadRef)]).toEqual([
    { kind: "page", to: "/zerops" },
    { kind: "panel", threadRef, panel: "overview" },
  ]);
});

// witness: packages/client-runtime/src/zerops/projectPeople.ts | from: { roleCode: was } }); → from: { roleCode } });
it("MN58: An access press starts one change per person, each holding only that person's grants, a dropped grant included, with the grant and the role it was pressed over, and nothing while a grant is not read yet; breaks: one person's press changes another's access, or gives back what somebody took away meanwhile", () => {
  const members: ReadonlyArray<ZeropsOrganizationMember> = [
    { id: "cu-ada", user: { id: "ada" }, roleCode: "NO_ACCESS", canCreateProjects: true },
    { id: "cu-ben", user: { id: "ben" }, roleCode: "BASIC_USER" },
  ];
  const grants = {
    p1: { grants: [{ clientUserId: "cu-ben", roleCode: "ADMIN" }] },
    p2: { grants: [{ clientUserId: "cu-ben", roleCode: "READ_ONLY" }] },
  };
  const press = (clientUserId: string, projectId: string, choice: "read" | "remove") =>
    accessChanges({ clientUserId, projectIds: [projectId], owned: [], choice, grants });
  const from = { canCreateProjects: false, canViewFinances: false, canEditFinances: false };
  expect(
    hqProjectsChanges(
      [...press("cu-ada", "p1", "read"), ...press("cu-ben", "p2", "remove")],
      members,
    ),
  ).toEqual([
    {
      kind: "projects",
      userId: "ada",
      set: [{ projectId: "p1", roleCode: "READ_ONLY", from: { roleCode: null } }],
      from: { ...from, roleCode: "NO_ACCESS", canCreateProjects: true },
    },
    {
      kind: "projects",
      userId: "ben",
      set: [{ projectId: "p2", roleCode: null, from: { roleCode: "READ_ONLY" } }],
      from: { ...from, roleCode: "BASIC_USER" },
    },
  ]);
  expect(hqProjectsChanges(press("cu-ben", "p3", "read"), members)).toBe("unread");
});

// witness: apps/web/src/components/settings/teamMember.logic.ts | return Object.entries(edits).flatMap(([projectId, { from, to }]) => { → return Object.entries(edits).flatMap(([projectId, { to }]) => { const from = read[projectId] ?? null;
it("MN-ACCESSEDITS: Saving a person's project access sends only the projects changed on the page, each with the level it had when it was changed, whatever was read since; breaks: a save gives back access another owner has just taken away", () => {
  const opened = { p1: "ADMIN", p2: "READ_ONLY", p3: "ADMIN" };
  const edits = withPicks(withChoice(NO_EDITS, opened, "p2", "full"), opened, { p4: "read" });
  // Meanwhile another owner took p1 and p2 away and gave p5.
  const now = { p3: "ADMIN", p5: "READ_ONLY" };
  expect(withAccessEdits(now, edits)).toEqual({ ...now, p2: "ADMIN", p4: "READ_ONLY" });
  expect(editedAccess(now, edits, new Set())).toEqual([
    { projectId: "p2", roleCode: "ADMIN", from: { roleCode: "READ_ONLY" } },
    { projectId: "p4", roleCode: "READ_ONLY", from: { roleCode: null } },
  ]);
  // A second choice keeps the first's; back at what it was, or somebody else's same choice, is no change.
  expect(withChoice(edits, now, "p2", "read")).toEqual({ p4: { from: null, to: "READ_ONLY" } });
  expect(editedAccess({ ...now, p2: "ADMIN", p4: "OWNER" }, edits, new Set())).toEqual([
    { projectId: "p4", roleCode: "READ_ONLY", from: { roleCode: null } },
  ]);
});

// witness: apps/web/src/components/settings/teamMember.logic.ts | && refused.every((id) => sent.refused.includes(id)) → && refused.length >= 0
it("MN-ACCESSREFUSED: The access a save sent leaves the person's page once HQ stops the change or their grants are read again, and an earlier stopped change does not take it down; breaks: the page draws a right the person does not have", () => {
  const before = { p1: "ADMIN" };
  const rows = (...ids: ReadonlyArray<string>) =>
    refusedAccess(ids.map((id) => ({ id, kind: "projects" as const, state: "failed" as const })));
  const sent = { draft: { p1: "READ_ONLY" }, before, refused: rows("old") };
  expect(showsSent(sent, before, rows("old"))).toBe(true);
  expect(showsSent(sent, before, rows("old", "new"))).toBe(false);
  expect(showsSent(sent, { p1: "ADMIN" }, rows("old"))).toBe(false);
  // A running change, or a stopped change of their role, takes nothing down.
  expect(
    refusedAccess([
      { id: "a", kind: "projects", state: "running" },
      { id: "b", kind: "role", state: "failed" },
    ]),
  ).toEqual([]);
});

// witness: apps/web/src/components/settings/teamSettings.logic.ts | const userId = person.userId; → const userId = person.key;
it("MN60: Role and project saves send the account ID and the original rights without removal evidence. Neither goes ahead without an account.", () => {
  const from = {
    roleCode: "ADMIN",
    canCreateProjects: true,
    canViewFinances: false,
    canEditFinances: false,
  };
  const guest = {
    roleCode: "NO_ACCESS",
    canCreateProjects: false,
    canViewFinances: false,
    canEditFinances: false,
  };
  expect([
    teamMemberChange({ key: "cu-1", userId: "u1" }, { kind: "role", membership: guest, from }),
    teamMemberChange({ key: "cu-1", userId: "u1" }, { kind: "projects", set: [], from }),
    teamMemberChange({ key: "cu-2", userId: undefined }, { kind: "role", membership: guest, from }),
  ]).toEqual([
    { kind: "role", userId: "u1", membership: guest, from },
    { kind: "projects", userId: "u1", set: [], from },
    null,
  ]);
});
