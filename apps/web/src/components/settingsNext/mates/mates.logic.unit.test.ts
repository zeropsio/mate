import {
  projectMoveOf,
  type MenuGroup,
  type MenuMate,
  type SharedBirth,
} from "@t3tools/client-runtime/data";
import type { HqOperation } from "@t3tools/client-runtime/zerops/hq";
import { UNKNOWN_MATE_SIGN_IN } from "@t3tools/client-runtime/zerops/mateSignIn";
import { mateState, type MateViewerFacts } from "@t3tools/client-runtime/zerops/mateState";
import { projectReach } from "@t3tools/shared/zeropsRoles";
import { expect, it } from "vite-plus/test";

import {
  mateBirthMenuOffers,
  mateMenuOffers,
} from "~/components/zerops/mateActions/mateMenu.logic";
import { mateMoveLine } from "~/components/zerops/SidebarMateRow.logic";
import { stoppedWork } from "~/design/project-settings-mates.fixtures";
import { addMateDoor } from "~/zerops/addMateDoor";
import type { ZeropsCandidatePresentation } from "~/zerops/useZeropsCandidates";

import {
  matePageOffers,
  matePageReach,
  mateStateChip,
  mateTabOffers,
  projectMates,
  settingsMateRowLine,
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
          hq: { appId: "orchard", appName: "Orchard", kind: "mate", mate: null },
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
                  arrival: "none",
                  deletionGoing: false,
                  placementKnown: true,
                  viewer,
                }),
              },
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

// witness: apps/web/src/components/settingsNext/mates/mates.logic.ts | if (readyToTry) return { label: "Ready to try", tone: "warning", press: "try" }; → if (readyToTry) return { label: "Ready to try", tone: "warning" };
it("SNM4: The list and the Mate page share the state chip, and the page offers its matching action when reachable.", () => {
  const base = {
    name: "Amos",
    operation: undefined,
    stop: undefined,
    running: true,
    readyToTry: true,
    working: false,
    needsInput: false,
    signIn: UNKNOWN_MATE_SIGN_IN,
  } as const;
  expect(mateStateChip(base).press).toBe("try");
  expect(mateStateChip({ ...base, stop: "stopped" }).press).toBeUndefined();
  const signIn = {
    kind: "needs-sign-in",
    canSignIn: true,
    waitsOnViewer: true,
    need: "first-sign-in",
    line: "Waiting for your sign-in",
  } as const;
  expect(mateStateChip({ ...base, signIn }).press).toBe("sign-in");
  expect(mateStateChip({ ...base, signIn: { ...signIn, canSignIn: false } }).press).toBeUndefined();
  expect(matePageReach("watches", false, "try")).toMatchObject({
    openConversation: true,
    tryWork: true,
    writable: false,
  });
  expect(matePageReach("watches", false, "sign-in").signIn).toBe(false);
  expect(matePageReach("operates", false, "sign-in").signIn).toBe(true);
  expect(matePageReach("operates", true, "try").openConversation).toBe(false);
});

// witness: apps/web/src/components/zerops/SidebarMateRow.logic.ts | kind: "move-stopped", → kind: "moving",
it("SNM5: A project move waiting for Continue shows a stopped state and its reason on the Mate, while an active move shows progress.", () => {
  const at = "2026-12-01T10:00:00.000Z";
  const projectMove: HqOperation = {
    id: "move-1",
    kind: "project_move",
    phase: "accepted",
    at,
    acceptedAt: at,
  };
  const chipFor = (operation: HqOperation) =>
    mateStateChip({
      name: "Amos",
      operation: mateMoveLine(projectMoveOf({ hq: { operation } }), "Garden"),
      stop: undefined,
      running: true,
      signIn: UNKNOWN_MATE_SIGN_IN,
      readyToTry: false,
      working: false,
      needsInput: false,
    });

  const active = chipFor(projectMove);
  const stopped = chipFor({
    ...projectMove,
    failure: { step: "rename", code: "token_expired", at, origin: "zerops" },
    continueBy: "owner",
    offers: ["continue"],
  });
  expect(active.tone).toBe("info");
  expect(stopped).toMatchObject({ tone: "warning", stoppedReason: expect.any(String) });
  expect(stopped.label).not.toBe(active.label);
});

// witness: apps/web/src/components/settingsNext/mates/mates.logic.ts | chip.stoppedReason ?? agents → agents
it("SNM6: A Mate whose work stopped shows the reported failure in its row’s agent slot and on its page.", () => {
  const { name, errorLine, row } = stoppedWork;
  const base = {
    name,
    operation: undefined,
    stop: undefined,
    running: true,
    signIn: UNKNOWN_MATE_SIGN_IN,
    readyToTry: false,
    working: false,
    needsInput: false,
  } as const;
  const running = mateStateChip(base);
  const stopped = mateStateChip({ ...base, failedRun: { errorLine }, workFailures: ["task"] });
  const stoppedAtStage = mateStateChip({ ...base, workFailures: ["stage"] });
  const stoppedWithNoDetail = mateStateChip({ ...base, failedRun: { errorLine: undefined } });

  expect(settingsMateRowLine(running, row)).toBe([row.spent, row.owner, row.agents].join(" · "));
  expect(settingsMateRowLine(stopped, row)).toBe([row.spent, row.owner, errorLine].join(" · "));
  expect(stopped).toMatchObject({ tone: "danger", stoppedReason: errorLine });
  expect(stoppedAtStage).toMatchObject({ tone: "danger", stoppedReason: expect.any(String) });
  expect(stoppedWithNoDetail).toMatchObject({
    tone: "danger",
    stoppedReason: expect.any(String),
  });
});
