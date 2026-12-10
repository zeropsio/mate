import { type MenuGroup, type MenuMate, type SharedBirth } from "@t3tools/client-runtime/data";
import { mateState, type MateViewerFacts } from "@t3tools/client-runtime/data/mateState";
import { EnvironmentId } from "@t3tools/contracts";
import { projectReach } from "@t3tools/shared/zeropsRoles";
import { expect, it } from "vite-plus/test";

import {
  mateBirthMenuOffers,
  mateMenuOffers,
} from "~/components/zerops/mateActions/mateMenu.logic";
import { addMateDoor } from "~/zerops/addMateDoor";
import type { ZeropsCandidatePresentation } from "~/zerops/useZeropsCandidates";

import {
  matePageOffers,
  matePageReach,
  matePageRows,
  mateTabOffers,
  projectMates,
  settingsMateRowChip,
  type MateChip,
} from "./mates.logic";

// witness: apps/web/src/components/settingsNext/mates/mates.logic.ts | group.id === groupId → group.id !== groupId
it("SNM1: Project Settings renders the Mates HQ lists for that project in HQ order, including a Mate still being created.", () => {
  const theo: MenuMate = {
    kind: "mate",
    key: "theo",
    projectId: "theo",
    bornAt: undefined,
    birth: null,
    intent: undefined,
    placement: null,
    visibility: "open",
    name: "Theo",
    automated: false,
  };
  const coming: MenuMate = {
    ...theo,
    key: "birth",
    projectId: null,
    bornAt: "2026-11-01T10:00:00.000Z",
    birth: {
      id: "birth",
      face: "",
      startedAt: "2026-11-01T10:00:00.000Z",
      projectId: null,
      operation: {
        kind: "birth",
        phase: "accepted",
        at: "2026-11-01T10:00:00.000Z",
        acceptedAt: "2026-11-01T10:00:00.000Z",
      },
      state: "running",
      offers: [],
    },
    visibility: "unknown",
  };
  const groups: ReadonlyArray<MenuGroup> = [
    {
      id: "elsewhere",
      name: undefined,
      createdAt: undefined,
      hiddenEnvironments: [],
      members: [{ ...theo, key: "fern", projectId: "fern" }],
    },
    {
      id: "orchard",
      name: "Orchard",
      createdAt: undefined,
      hiddenEnvironments: [],
      members: [coming, theo],
    },
  ];

  expect(projectMates(groups, "orchard")).toEqual([coming, theo]);
});

// witness: apps/web/src/components/zerops/mateActions/mateMenu.logic.ts | if (orgId !== undefined && actions.includes("continue-operation")) { → if (orgId !== undefined && actions.includes("end-operation")) {
it("SNM3: The tab and Mate page show only the actions offered to the viewer at that stage of the Mate's life.", () => {
  const allowed = { kind: "allowed" } as const;
  const refused = { kind: "refused", reason: "The viewer cannot do this" } as const;
  const offering = { held: true, edit: allowed, detach: allowed, setUp: allowed } as const;
  const withholding = { held: true, edit: refused, detach: refused, setUp: refused } as const;
  // An adopted Mate's setup waits for its maker after losing access to its project.
  const birth = {
    id: "birth-amos",
    appId: "orchard",
    appName: "Orchard",
    face: "",
    projectId: "amos",
    importProcessId: null,
    intent: undefined,
    startedAt: 0,
    adopted: true,
    progress: { phase: "project-created", next: { kind: "wait", for: "hq" }, reason: null },
    state: "waiting_for_maker",
    failure: { step: "access", code: "access_lost", at: "2026-11-01T10:00:00Z", origin: "hq" },
  } as const satisfies Omit<SharedBirth, "offers">;
  const roles = [
    { role: "OWNER", visibility: "open", offers: offering, handsOver: true, orgAdmin: true },
    { role: "ADMIN", visibility: "open", offers: offering, handsOver: true, orgAdmin: true },
    // The Mate's owner made the birth and can continue it.
    { role: "ADMIN", visibility: "open", offers: offering, handsOver: false, orgAdmin: false },
    {
      role: "BASIC_USER",
      visibility: "open",
      offers: withholding,
      handsOver: false,
      orgAdmin: false,
    },
    {
      role: "READ_ONLY",
      visibility: "listed",
      offers: withholding,
      handsOver: false,
      orgAdmin: false,
    },
  ] as const satisfies ReadonlyArray<MateViewerFacts & { readonly orgAdmin: boolean }>;
  const comingOffers = [
    ["delete"],
    ["delete"],
    ["continue", "delete"],
    [],
    [],
  ] as const satisfies ReadonlyArray<SharedBirth["offers"]>;
  const lives = ["running", "stopped", "coming"] as const;
  // Add, Add automated, Automation, Restart, Hand over, Move, Delete intent.
  const expected = [
    [
      [true, true, true, true, true, true, "delete"],
      [true, true, true, false, true, true, "delete"],
      [true, true, true, false, false, false, "delete-birth"],
    ],
    [
      [true, true, true, true, true, true, "delete"],
      [true, true, true, false, true, true, "delete"],
      [true, true, true, false, false, false, "delete-birth"],
    ],
    [
      [true, false, false, true, false, true, "delete"],
      [true, false, false, false, false, true, "delete"],
      [true, false, false, false, false, false, "delete-birth"],
    ],
    [
      [false, false, false, true, false, false, undefined],
      [false, false, false, false, false, false, undefined],
      [false, false, false, false, false, false, undefined],
    ],
    [
      [false, false, false, false, false, false, undefined],
      [false, false, false, false, false, false, undefined],
      [false, false, false, false, false, false, undefined],
    ],
  ] as const;
  const expectedComingRecovery = [[], [], ["continue-operation"], [], []] as const;

  roles.forEach((viewer, roleIndex) => {
    const canAdd = viewer.offers.edit.kind === "allowed";
    const add = addMateDoor({
      reach: projectReach(viewer.role),
      offer: canAdd ? allowed : refused,
      setUpOffered: false,
    });
    const tab = mateTabOffers(add.kind, viewer.orgAdmin);
    lives.forEach((life, lifeIndex) => {
      const stopped = life === "stopped";
      const candidate: ZeropsCandidatePresentation = {
        key: "amos",
        group: stopped ? "unavailable" : life === "coming" ? "provisioning" : "connected",
        presence: "known",
        project: {
          id: "amos",
          name: "Amos",
          status: stopped ? "STOPPED" : "ACTIVE",
          hq: { appId: "orchard", appName: "Orchard", kind: "mate", mate: {} },
        },
        service: { id: "service", name: "zcp", status: stopped ? "STOPPED" : "ACTIVE" },
      };
      const orgId = "growers";
      const entries =
        life === "coming"
          ? mateBirthMenuOffers(
              { ...birth, offers: comingOffers[roleIndex]! },
              candidate,
              null,
              orgId,
            )
          : mateMenuOffers(
              candidate,
              { groupId: "orchard" },
              { kind: "none" },
              { open: [], candidates: [] },
              null,
              {
                orgId,
                state: mateState({
                  candidate,
                  level: undefined,
                  coming: undefined,
                  deletionGoing: false,
                  placementKnown: true,
                  viewer,
                }),
              },
              { name: "Mate", version: undefined },
            ).entries.filter((entry) => "intent" in entry);
      const page = matePageOffers(entries);
      expect([
        tab.addMate,
        tab.addAutomatedMate,
        tab.automationLink,
        !!page.restart,
        !!page.handOver,
        !!page.move,
        page.delete?.intent.kind,
      ]).toEqual(expected[roleIndex]![lifeIndex]);
      if (life === "coming") {
        expect(page.recovery.map(({ id }) => id)).toEqual(expectedComingRecovery[roleIndex]);
      }
    });
  });
  expect(mateTabOffers("off", true)).toMatchObject({
    addMate: false,
    addAutomatedMate: false,
    automationLink: true,
  });
  expect(mateTabOffers("none", false, true).showAutomated).toBe(true);
  expect(mateTabOffers("none", false).showAutomated).toBe(false);
  expect(matePageOffers([{ id: "restart", disabled: true }]).restart).toBeUndefined();
});

// witness: apps/web/src/components/settingsNext/mates/mates.logic.ts | reach.writable ? environmentId : undefined → environmentId
it("SNM8: A Mate's settings offer write controls to its operator and show known Access facts to a reader, with one read-only line across both headers.", () => {
  const environmentId = EnvironmentId.make("amos");
  const orgId = "studio";
  const reading = {
    environmentId,
    orgId,
    accessOffered: true,
    people: 16,
    owner: "Jonah",
  } as const;
  const states = [
    { entry: "operates", projectReadOnly: false, writable: true, readOnlyLine: false },
    { entry: "watches", projectReadOnly: false, writable: false, readOnlyLine: true },
    { entry: "watches", projectReadOnly: true, writable: false, readOnlyLine: false },
    { entry: "read_only", projectReadOnly: true, writable: false, readOnlyLine: false },
  ] as const;
  for (const { entry, projectReadOnly, writable, readOnlyLine } of states) {
    const rows = matePageRows(matePageReach(entry, false, false), {
      ...reading,
      projectReadOnly,
    });
    expect(rows).toMatchObject({
      controlsEnvironment: writable ? environmentId : undefined,
      vaultOrganization: writable ? orgId : null,
      showAccess: true,
      openAccess: writable,
      readOnlyLine,
    });
    expect(rows.accessLine).toContain(String(reading.people));
    expect(rows.accessLine).toContain(reading.owner);
  }
  const withoutFacts = { ...reading, projectReadOnly: false, people: undefined, owner: undefined };
  expect(matePageRows(matePageReach("watches", false, false), withoutFacts).showAccess).toBe(false);
  expect(matePageRows(matePageReach("operates", false, false), withoutFacts).showAccess).toBe(true);
});

// witness: apps/web/src/components/settingsNext/mates/mates.logic.ts | signIn: writable && signInNeeded, → signIn: signInNeeded,
it("SNM4: A Mate's page offers its sign-in only to a viewer who may write to it, and nothing of its conversation while it is being deleted.", () => {
  expect(matePageReach("watches", false, true)).toMatchObject({
    openConversation: true,
    writable: false,
    signIn: false,
  });
  expect(matePageReach("operates", false, true).signIn).toBe(true);
  expect(matePageReach("operates", false, false).signIn).toBe(false);
  expect(matePageReach("operates", true, true)).toMatchObject({
    openConversation: false,
    signIn: false,
  });
});

// witness: apps/web/src/components/settingsNext/mates/mates.logic.ts | !automated || chip.needsAttention === true → !automated || chip.needsAttention !== true
it("SNM7: Automated Mate rows show a state chip only when it needs attention; a personal Mate's row always does.", () => {
  const calm = { label: "Running", tone: "success" } as MateChip;
  const stopped = {
    ...calm,
    label: "Work stopped",
    tone: "danger",
    needsAttention: true,
  } as MateChip;
  expect(settingsMateRowChip(calm, true)).toBeUndefined();
  expect(settingsMateRowChip(stopped, true)).toEqual(stopped);
  expect(settingsMateRowChip(calm, false)).toEqual(calm);
});
