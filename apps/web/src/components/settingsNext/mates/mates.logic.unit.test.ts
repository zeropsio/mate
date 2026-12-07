import {
  projectMoveOf,
  type MenuGroup,
  type MenuMate,
  type SharedBirth,
} from "@t3tools/client-runtime/data";
import { currentWorkLine } from "@t3tools/client-runtime/zerops";
import { ZEROPS_AGENT_NAMES } from "@t3tools/client-runtime/zerops/agentSignIn";
import type { HqOperation } from "@t3tools/client-runtime/zerops/hq";
import { UNKNOWN_MATE_SIGN_IN } from "@t3tools/client-runtime/zerops/mateSignIn";
import { mateState, type MateViewerFacts } from "@t3tools/client-runtime/zerops/mateState";
import { EnvironmentId } from "@t3tools/contracts";
import type { HqCurrentWork } from "@t3tools/shared/hqStream";
import type { HqWorkAsk } from "@t3tools/shared/hqWork";
import { projectReach } from "@t3tools/shared/zeropsRoles";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import {
  mateBirthMenuOffers,
  mateMenuOffers,
} from "~/components/zerops/mateActions/mateMenu.logic";
import { mateMoveLine } from "~/components/zerops/SidebarMateRow.logic";
import { MateCard } from "~/components/zerops/system/MateCard";
import { stateElement } from "~/design/mount";
import { amosAgents, stoppedWork } from "~/design/project-settings-mates.fixtures";
import mates from "~/design/project-settings-mates.flow";
import { addMateDoor } from "~/zerops/addMateDoor";
import type { ZeropsCandidatePresentation } from "~/zerops/useZeropsCandidates";

import {
  mateChangeReview,
  matePageOffers,
  matePageReach,
  matePageRows,
  mateSettingsOf,
  mateStateChip,
  mateTabOffers,
  projectMates,
  settingsMateRowChip,
  settingsMateRowLine,
} from "./mates.logic";
import { MatesView, SettingsMateRow } from "./MatesView";

const readyDraft = {
  key: "c:app:20",
  title: "Show a heart button",
  state: "making",
  standing: { draft: { kind: "ready" }, change: null },
  liveTag: null,
  busy: [],
  failed: [],
} as const satisfies HqCurrentWork;

const runningMate = {
  name: "Amos",
  operation: undefined,
  stop: undefined,
  running: true,
  working: false,
  needsInput: false,
  signIn: UNKNOWN_MATE_SIGN_IN,
} as const;

function expectMatePhase(
  work: HqCurrentWork,
  expected: string,
  asks: Readonly<Record<string, HqWorkAsk>> = {},
) {
  const chip = mateStateChip({ ...runningMate, work: currentWorkLine({ work }, [], asks) });
  const name = runningMate.name;
  const face = { tint: "rose", state: "idle" } as const;
  const press = createElement("a", { href: "?tab=mates&mate=amos" });
  const oldMessage = "Draft #30 is ready: returning visitors now see Welcome back";
  const surfaces: ReactElement[] = [
    createElement(MateCard, {
      name,
      time: null,
      face: null,
      press,
      chip,
      reading: { text: oldMessage, tone: "muted", lift: undefined },
    }),
    createElement(SettingsMateRow, {
      name,
      face,
      chip,
      render: press,
      line: { signIn: runningMate.signIn },
    }),
    createElement(MatesView, {
      kind: "detail",
      name,
      face,
      chip,
      back: null,
      line: chip.change?.line,
    }),
  ];
  const surfaceTexts = surfaces.map((surface) =>
    renderToStaticMarkup(surface).replace(/<[^>]+>/gu, ""),
  );
  for (const text of surfaceTexts) expect(text).toContain(expected);
  return { chip, surfaceTexts, oldMessage };
}

// witness: apps/web/src/components/zerops/system/MateCard.tsx | const said = chip.change?.line ?? line ?? reading.text; → const said = line ?? reading.text;
it("SNM11: A ready Draft names HQ's selected change across the Overview card, Mates row and Mate detail.", () => {
  const { surfaceTexts, oldMessage } = expectMatePhase(readyDraft, "ready to accept");
  for (const text of surfaceTexts) {
    expect(text).toContain("#20 Show a heart button");
    expect(text).not.toContain(oldMessage);
  }
});

// witness: apps/web/src/components/settingsNext/mates/mates.logic.ts | label: work.phase, → label: busy ? "Working" : work.phase,
it("SNM12: A change being checked shows that phase across the Overview card, Mates row and Mate detail.", () => {
  expectMatePhase(
    { ...readyDraft, standing: { draft: { kind: "accepting", reason: "building" }, change: null } },
    "checking",
  );
});

// witness: packages/client-runtime/src/zerops/phaseWords.ts | return standing.summary ?? workWordWithoutTurn(standing.word); → return workWordWithoutTurn(standing.word);
it("SNM13: A change ready to merge shows that phase across the Overview card, Mates row and Mate detail.", () => {
  expectMatePhase(
    { ...readyDraft, state: "checked", standing: { draft: null, change: { kind: "mergeable" } } },
    "ready to merge",
    { [readyDraft.key]: { kind: "merge", since: "2026-12-01T10:00:00.000Z" } },
  );
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | phase: workPhase({ word, summary }), → phase: row.state === "merged" ? "" : workPhase({ word, summary }),
it("SNM14: A merged change shows that it is in main across the Overview card, Mates row and Mate detail.", () => {
  expectMatePhase({ ...readyDraft, state: "merged", standing: null }, "in main");
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | if (state === "live") return live(); → if (state === "live" && draft == null) return live();
it("SNM15: A Live change keeps its proved release tag and offers no Draft review even with an older ready standing.", () => {
  const { chip } = expectMatePhase(
    { ...readyDraft, state: "live", liveTag: "v1.2.0" },
    "live in v1.2.0",
  );
  expect(chip.press).toBeUndefined();
});

// witness: apps/web/src/components/settingsNext/mates/mates.logic.ts | target: { kind: "change", groupId, repository: change.repo, number: change.number }, → target: { kind: "change", groupId, repository: change.repo, number: change.number + 1 },
it("SNM9: The Mate detail opens the selected Draft's change sheet and names the same change and its next actor.", () => {
  const { change } = mateStateChip({
    ...runningMate,
    work: currentWorkLine({ work: readyDraft }, [], {}),
  });
  if (change === undefined) throw new Error("Expected the selected Draft");
  const reader = { mateName: "Amos", userId: "viewer", person: () => "Jonah" };
  const changes = [
    { repo: "other", number: 20, next: { move: "describe", who: "mate" } },
    { repo: "app", number: 20, next: { move: "accept", who: ["jonah"] } },
  ] as const;
  const target = { kind: "change", groupId: "orchard", repository: "app", number: 20 };

  const named = mateChangeReview("orchard", change, changes, reader);
  expect(named.target).toEqual(target);
  expect(named.line).toContain("#20 Show a heart button");
  expect(named.line).toContain("Jonah");

  const beforeChangesArrive = mateChangeReview("orchard", change, undefined, reader);
  expect(beforeChangesArrive.target).toEqual(target);
  expect(beforeChangesArrive.line).toContain(readyDraft.title);
});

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

// witness: apps/web/src/components/settingsNext/mates/mates.logic.ts | return member === undefined ? null : mateSettingsLocation(groupId, member.key); → return member === undefined ? null : mateSettingsLocation(groupId, projectId);
it("SNM16: Settings in a Mate's chat popover opens that Mate's page on its project's Mates tab, naming it by the key the project's Mates list gives it, its birth's id while it has one; breaks: Settings from the chat opens the Mates tab with no Mate on it.", () => {
  const amos: MenuMate = {
    kind: "mate",
    key: "birth-amos",
    projectId: "amos",
    bornAt: "2026-11-01T10:00:00.000Z",
    birth: null,
    intent: undefined,
    placement: null,
    visibility: "open",
  };
  const groups: ReadonlyArray<MenuGroup> = [
    {
      id: "orchard",
      name: "Orchard",
      createdAt: undefined,
      hiddenEnvironments: [],
      members: [amos],
    },
  ];

  expect(mateSettingsOf(groups, "orchard", "amos")).toEqual({
    to: "/group/$groupId/settings",
    params: { groupId: "orchard" },
    search: { tab: "mates", mate: "birth-amos" },
  });
  expect(mateSettingsOf(groups, "orchard", "fern")).toBeNull();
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

// witness: apps/web/src/components/settingsNext/mates/mates.logic.ts | ...(work.readyDraft && { press: "open-change" }), → ...(work.readyDraft && { press: "sign-in" }),
it("SNM4: A personal Mate's list and page share the state chip, and the page offers its matching action when reachable.", () => {
  const base = {
    ...runningMate,
    work: currentWorkLine({ work: readyDraft }, [], {}),
  } as const;
  expect(mateStateChip(base).press).toBe("open-change");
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
  expect(matePageReach("watches", false, "open-change")).toMatchObject({
    openConversation: true,
    reviewChange: true,
    writable: false,
  });
  expect(matePageReach("watches", false, "sign-in").signIn).toBe(false);
  expect(matePageReach("operates", false, "sign-in").signIn).toBe(true);
  expect(matePageReach("operates", true, "open-change").openConversation).toBe(false);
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

// witness: apps/web/src/components/settingsNext/mates/mates.logic.ts | automatedFailureLine(chip.reportedError, chip.stoppedReason) → chip.stoppedReason
it("SNM6: A Mate whose work stopped shows a reason in its row, and an automated Mate keeps the reported model error on its page.", () => {
  const { name, errorLine, row } = stoppedWork;
  const base = {
    name,
    operation: undefined,
    stop: undefined,
    running: true,
    signIn: UNKNOWN_MATE_SIGN_IN,
    working: false,
    needsInput: false,
  } as const;
  const running = mateStateChip(base);
  const stopped = mateStateChip({ ...base, failedRun: { errorLine }, workFailures: ["task"] });
  const stoppedAtStage = mateStateChip({ ...base, workFailures: ["stage"] });
  const unexpectedError = mateStateChip({
    ...base,
    failedRun: { errorLine: "The requested model is unavailable for this account." },
  });
  const stoppedWithNoDetail = mateStateChip({ ...base, failedRun: { errorLine: undefined } });

  const runningLine = settingsMateRowLine(running, row);
  expect(runningLine).toContain(row.spent);
  expect(runningLine).toContain(row.automatedKey.organization);
  expect(runningLine).not.toContain(row.owner);
  const failedLine = settingsMateRowLine(stopped, row);
  expect(failedLine).toContain(row.spent);
  expect(failedLine).toContain(row.owner);
  expect(failedLine).not.toContain(errorLine);
  expect(failedLine).not.toBe(settingsMateRowLine(unexpectedError, row));
  expect(settingsMateRowLine(stopped, amosAgents)).toContain(errorLine);
  expect(stopped).toMatchObject({ tone: "danger", reportedError: errorLine });
  expect(stoppedAtStage).toMatchObject({ tone: "danger", stoppedReason: expect.any(String) });
  expect(stoppedWithNoDetail).toMatchObject({
    tone: "danger",
    stoppedReason: expect.any(String),
  });
});

// witness: apps/web/src/components/settingsNext/mates/mates.logic.ts | signIn.kind === "unknown" → signIn.kind === "signed-in"
it("SNM10: A Mate row marks its agents as reading until their read answers and then shows the reported agents.", () => {
  const [, pending] = renderToStaticMarkup(stateElement(mates, "reading-agents")).split(
    'data-slot="row-line">',
  );
  const [, answered] = renderToStaticMarkup(stateElement(mates, "one")).split(
    'data-slot="row-line">',
  );
  expect(pending).toContain(amosAgents.owner);
  expect(pending).toContain('aria-busy="true"');
  expect(answered).toContain(amosAgents.owner);
  expect(answered).toContain(ZEROPS_AGENT_NAMES[amosAgents.signIn.signedInAgents[0]]);
  expect(answered).not.toContain('aria-busy="true"');
});

// witness: apps/web/src/components/settingsNext/mates/mates.logic.ts | !automated || chip.needsAttention === true → !automated || chip.needsAttention !== true
it("SNM7: Automated Mate rows show a state chip only when work waits or has stopped or failed.", () => {
  const running = {
    name: "Pax",
    operation: undefined,
    stop: undefined,
    running: true,
    signIn: UNKNOWN_MATE_SIGN_IN,
    working: false,
    needsInput: false,
  } as const;
  const states = [
    { state: {}, shown: false },
    { state: { running: false }, shown: false },
    { state: { working: true }, shown: false },
    { state: { work: currentWorkLine({ work: readyDraft }, [], {}) }, shown: false },
    { state: { paused: true }, shown: true },
    { state: { needsInput: true }, shown: true },
    { state: { stop: "stopped" }, shown: true },
    { state: { stop: "starting" }, shown: false },
    { state: { failedRun: { errorLine: undefined } }, shown: true },
    { state: { workFailures: ["task"] }, shown: true },
  ] as const;
  for (const { state, shown } of states) {
    const chip = mateStateChip({ ...running, ...state });
    expect(settingsMateRowChip(chip, true)).toEqual(shown ? chip : undefined);
    expect(settingsMateRowChip(chip, false)).toEqual(chip);
  }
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
    const rows = matePageRows(matePageReach(entry, false, undefined), {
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
  expect(matePageRows(matePageReach("watches", false, undefined), withoutFacts).showAccess).toBe(
    false,
  );
  expect(matePageRows(matePageReach("operates", false, undefined), withoutFacts).showAccess).toBe(
    true,
  );
});
