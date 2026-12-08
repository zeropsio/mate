import {
  projectMoveOf,
  type MenuGroup,
  type MenuMate,
  type SharedBirth,
  type ZeropsAgentActivity,
} from "@t3tools/client-runtime/data";
import { currentWorkLine } from "@t3tools/client-runtime/zerops";
import type { HqOperation } from "@t3tools/client-runtime/zerops/hq";
import { mateAgentSummary, UNKNOWN_MATE_SIGN_IN } from "@t3tools/client-runtime/zerops/mateSignIn";
import { mateState, type MateViewerFacts } from "@t3tools/client-runtime/zerops/mateState";
import {
  mateConnection,
  mateStateChip,
  mateStatusOf,
  mateStatusWords,
} from "@t3tools/client-runtime/data/mateStatus";
import { ThreadId } from "@t3tools/contracts";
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
import {
  mateAutomation,
  mateMoveLine,
  mateRowView,
  mateStopLine,
  type MateRowView,
} from "~/components/zerops/SidebarMateRow.logic";
import { MateCard } from "~/components/zerops/system/MateCard";
import { stoppedWork } from "~/design/project-settings-mates.fixtures";
import { addMateDoor } from "~/zerops/addMateDoor";
import type { ZeropsCandidatePresentation } from "~/zerops/useZeropsCandidates";

import {
  isAutomatedMate,
  matePageHeading,
  matePageOffers,
  matePageReach,
  mateSettingsOf,
  mateSettingsTarget,
  mateTabOffers,
  projectMates,
  settingsMateRowReading,
  settingsMateRowTime,
} from "./mates.logic";
import { SettingsMateRow } from "./MatesView";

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
      face: null,
      press,
      line: chip.row?.text,
    }),
    createElement(SettingsMateRow, {
      name,
      face,
      render: press,
      state: settingsMateRowReading(chip, "open", undefined, false).state,
    }),
  ];
  const surfaceTexts = surfaces.map((surface) =>
    renderToStaticMarkup(surface).replace(/<[^>]+>/gu, ""),
  );
  for (const text of surfaceTexts) expect(text.toLowerCase()).toContain(expected);
  return { surfaceTexts, oldMessage };
}

// witness: packages/client-runtime/src/data/projections/mateStatus.ts | ? `#${number} ${work.phase}` → ? work.phase
it("SNM11: A ready Draft names HQ's selected change on the Overview card and Mates row.", () => {
  const { surfaceTexts, oldMessage } = expectMatePhase(readyDraft, "ready to accept");
  for (const text of surfaceTexts) {
    expect(text).toContain("#20");
    expect(text).not.toContain(oldMessage);
  }
});

// witness: packages/client-runtime/src/data/projections/mateStatus.ts | ? `#${number} ${work.phase}` → ? `#${number} ${busy ? "Working" : work.phase}`
it("SNM12: A change being checked shows that phase on the Overview card and Mates row.", () => {
  expectMatePhase(
    { ...readyDraft, standing: { draft: { kind: "accepting", reason: "building" }, change: null } },
    "checking",
  );
});

// witness: packages/client-runtime/src/zerops/phaseWords.ts | return standing.summary ?? workWordWithoutTurn(standing.word); → return workWordWithoutTurn(standing.word);
it("SNM13: A change ready to merge shows that phase on the Overview card and Mates row.", () => {
  expectMatePhase(
    { ...readyDraft, state: "checked", standing: { draft: null, change: { kind: "mergeable" } } },
    "ready to merge",
    { [readyDraft.key]: { kind: "merge", since: "2026-12-01T10:00:00.000Z" } },
  );
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | phase: workPhase({ word, summary }), → phase: row.state === "merged" ? "" : workPhase({ word, summary }),
it("SNM14: A merged change shows that it is in main on the Overview card and Mates row.", () => {
  expectMatePhase({ ...readyDraft, state: "merged", standing: null }, "in main");
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | if (state === "live") return live(); → if (state === "live" && draft == null) return live();
it("SNM15: A Live change keeps its proved release tag even with an older ready standing.", () => {
  expectMatePhase({ ...readyDraft, state: "live", liveTag: "v1.2.0" }, "live in v1.2.0");
});

// witness: apps/web/src/components/settingsNext/mates/mates.logic.ts | .find((group) => group.id === groupId) → .find((group) => group.id !== groupId)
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
it("SNM16: The head of a Mate's chat popover opens that Mate's page on its project's Mates tab, naming it by the key the project's Mates list gives it, its birth's id while it has one; breaks: the head opens the Mates tab with no Mate on it.", () => {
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

// witness: apps/web/src/components/settingsNext/mates/mates.logic.ts | if (member.visibility === "listed") { → if (member.visibility === "listed" && group.id === groupId) {
it("SNM17: A saved Mate settings link follows a move only when the Mate opens for that viewer in its new project.", () => {
  const member: MenuMate = {
    kind: "mate",
    key: "amos",
    projectId: "amos",
    bornAt: undefined,
    birth: null,
    intent: undefined,
    placement: { mate: {}, appId: "garden" },
    visibility: "open",
  };
  const tree = (visibility: MenuMate["visibility"]) =>
    ({
      state: "known",
      groups: [
        {
          id: "garden",
          name: "Garden",
          createdAt: undefined,
          hiddenEnvironments: [],
          members: [{ ...member, visibility }],
        },
      ],
    }) as const;
  expect(mateSettingsTarget(tree("open"), "orchard", member.key)).toEqual({
    kind: "moved",
    groupId: "garden",
  });
  expect(mateSettingsTarget(tree("listed"), "orchard", member.key)).toEqual({ kind: "missing" });
  expect(mateSettingsTarget(tree("listed"), "garden", member.key)).toEqual({ kind: "no-access" });
  expect(mateSettingsTarget(tree("unknown"), "orchard", member.key)).toEqual({ kind: "loading" });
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
  // Add, Restart, Hand over, Move, Delete intent.
  const expected = [
    [
      [true, true, true, true, "delete"],
      [true, false, true, true, "delete"],
      [true, false, false, false, "delete-birth"],
    ],
    [
      [true, true, true, true, "delete"],
      [true, false, true, true, "delete"],
      [true, false, false, false, "delete-birth"],
    ],
    [
      [true, true, false, true, "delete"],
      [true, false, false, true, "delete"],
      [true, false, false, false, "delete-birth"],
    ],
    [
      [false, true, false, false, undefined],
      [false, false, false, false, undefined],
      [false, false, false, false, undefined],
    ],
    [
      [false, false, false, false, undefined],
      [false, false, false, false, undefined],
      [false, false, false, false, undefined],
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
    const tab = mateTabOffers(add.kind);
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
  expect(mateTabOffers("off")).toEqual({ addMate: false });
  expect(matePageOffers([{ id: "restart", disabled: true }]).restart?.disabled).toBe(true);
});

// witness: packages/client-runtime/src/data/projections/mateStatus.ts | return waitsOnViewer → return !waitsOnViewer
it("SNM4: The Mate head gives the answerer's input request the conversation action and gives a colleague the named wait without that emphasis.", () => {
  const input = { ...runningMate, needsInput: true, owner: "Jonah" };
  const yours = mateStateChip({ ...input, waitsOnViewer: true });
  const colleague = mateStateChip({ ...input, waitsOnViewer: false });
  expect(yours.kind).toBe("needs-you");
  expect(matePageHeading(yours, undefined, false)).toMatchObject({
    primary: "conversation",
    mark: "warning",
  });
  const readOnly = matePageHeading(colleague, input.owner, true);
  expect(colleague.kind).toBe("waits-on");
  expect(readOnly.primary).toBeUndefined();
  expect(readOnly.mark).toBeUndefined();
  expect(readOnly.line.split(input.owner)).toHaveLength(2);
  const connecting = mateStateChip({ ...input, connection: "connecting" });
  expect(matePageHeading(connecting, undefined, false).primary).toBeUndefined();
  const away = mateStateChip({ ...input, connection: "not-answering" });
  expect(matePageHeading(away, undefined, false).primary).toBe("power");
  const updating = mateStateChip({ ...input, connection: "updating" });
  expect(updating.powerDisabled).toBe(true);
  const stopped = mateStateChip({ ...input, stop: "stopped", connection: "not-answering" });
  expect(matePageHeading(stopped, undefined, false)).toMatchObject({
    primary: "power",
    mark: "neutral",
  });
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
  const menuLine = (operation: HqOperation) =>
    mateMoveLine(projectMoveOf({ hq: { operation } }), "Garden");
  const chipFor = (operation: HqOperation) =>
    mateStateChip({
      name: "Amos",
      operation: menuLine(operation),
      stop: undefined,
      running: true,
      signIn: UNKNOWN_MATE_SIGN_IN,
      working: false,
      needsInput: false,
    });

  const active = chipFor(projectMove);
  const waiting: HqOperation = {
    ...projectMove,
    failure: { step: "rename", code: "token_expired", at, origin: "zerops" },
    continueBy: "owner",
    offers: ["continue"],
  };
  const stopped = chipFor(waiting);
  expect(active.tone).toBe("info");
  expect(stopped).toMatchObject({ tone: "warning", stoppedReason: expect.any(String) });
  expect(stopped.label).not.toBe(active.label);
  // The Mates row and Overview card say the menu row's own words for the stopped move.
  const menu = menuLine(waiting);
  expect(menu?.kind).toBe("move-stopped");
  expect(stopped.row?.text).toBe(menu !== undefined && "text" in menu ? menu.text : undefined);
});

// witness: packages/client-runtime/src/data/projections/mateStatus.ts | ...(reportedError && { reportedError }), → ...(reportedError && {}),
it("SNM6: A Mate whose work stopped shows a reason in its row, and an automated Mate keeps the reported model error on its page.", () => {
  const { name, errorLine } = stoppedWork;
  const base = { ...runningMate, name };
  const stopped = mateStateChip({ ...base, failedRun: { errorLine }, workFailures: ["task"] });
  const stoppedAtStage = mateStateChip({ ...base, workFailures: ["stage"] });
  const unexpectedError = mateStateChip({
    ...base,
    failedRun: { errorLine: "The requested model is unavailable for this account." },
  });
  const stoppedWithNoDetail = mateStateChip({ ...base, failedRun: { errorLine: undefined } });

  const failedLine = settingsMateRowReading(stopped, "open", undefined, true).line;
  expect(failedLine).toMatchObject({ mark: { kind: "dot", tone: "danger" } });
  expect(failedLine).not.toEqual(
    settingsMateRowReading(unexpectedError, "open", undefined, true).line,
  );
  expect(stopped).toMatchObject({ tone: "danger", reportedError: errorLine });
  expect(stoppedAtStage).toMatchObject({ tone: "danger", stoppedReason: expect.any(String) });
  expect(stoppedWithNoDetail).toMatchObject({
    tone: "danger",
    stoppedReason: expect.any(String),
  });
});

// witness: packages/client-runtime/src/data/projections/mateStatus.ts | if (needsInput) { → if (needsInput && !paused) {
it("SNM19: A Mate waiting for the reader keeps that action ahead of pause, failure and change, and a colleague sees a wait without an attention mark.", () => {
  const waiting = { ...runningMate, needsInput: true, waitsOnViewer: true };
  const line = mateStateChip(waiting).row;
  expect(line?.mark).toEqual({ kind: "dot", tone: "warning" });
  const withOtherStanding = {
    ...waiting,
    paused: true,
    failedRun: { errorLine: undefined },
    work: currentWorkLine({ work: readyDraft }, [], {}),
  } as const;
  expect(mateStateChip(withOtherStanding).row).toEqual(line);
  const owner = "Jonah";
  const colleague = mateStateChip({ ...withOtherStanding, waitsOnViewer: false, owner }).row;
  expect(colleague?.text).toContain(owner);
  expect(colleague?.mark).toBeUndefined();
  expect(mateStateChip({ ...waiting, stop: "stopped" }).row?.mark).toEqual({
    kind: "dot",
    tone: "neutral",
  });
});

// witness: apps/web/src/components/settingsNext/mates/mates.logic.ts | const opens = visibility !== "listed"; → const opens = visibility === "open";
it("SNM21: Only a Mate HQ lists without read access loses its settings door, line and owner, one not yet judged keeps them, and the viewer's own Mate reads as theirs, never as a colleague's.", () => {
  const chip = mateStateChip({ ...runningMate, connection: "not-answering" });
  const person = {
    mine: false,
    owner: { called: "Jonah" },
  } as const;
  expect(settingsMateRowReading(chip, "open", person, false)).toMatchObject({
    opens: true,
    meta: expect.stringContaining(person.owner.called),
    line: chip.row,
  });
  const own = settingsMateRowReading(chip, "open", { mine: true, owner: null }, false).meta;
  expect(own).toBeDefined();
  expect(own).not.toContain(person.owner.called);
  const listed = settingsMateRowReading(chip, "listed", person, false, { version: "0.16.480" });
  expect(listed).toMatchObject({
    opens: false,
    meta: undefined,
    line: { text: expect.any(String) },
  });
  expect(listed.line).not.toEqual(chip.row);
  expect(settingsMateRowReading(chip, "unknown", person, false)).toEqual(
    settingsMateRowReading(chip, "open", person, false),
  );
});

// witness: apps/web/src/components/settingsNext/mates/mates.logic.ts | writable: doors.operate && !going, → writable: doors.read && !going,
it("SNM8: A watcher can open the Mate's conversation without being offered write controls, and those controls and the conversation are disabled during deletion.", () => {
  expect(matePageReach("watches", "ADMIN", false)).toMatchObject({
    openConversation: true,
    writable: false,
    readOnly: true,
    live: true,
  });
  expect(matePageReach("operates", "BASIC_USER", false)).toMatchObject({
    openConversation: true,
    writable: true,
    readOnly: false,
  });
  expect(matePageReach("operates", "BASIC_USER", true)).toMatchObject({
    openConversation: false,
    writable: false,
    live: false,
  });
});

// witness: apps/web/src/components/settingsNext/mates/mates.logic.ts |     power: doors.work, →     power: doors.read,
it("SNM27: A Mate's page gives a Basic-user colleague Start, Restart and Update, which Zerops gives them, and a Read-only colleague neither; both read its rows and neither is offered the operator's verbs; breaks: a Basic-user colleague is left without the Restart Zerops gives them, or a Read-only colleague is offered Update", () => {
  expect(matePageReach("watches", "BASIC_USER", false)).toEqual({
    openConversation: true,
    power: true,
    update: true,
    writable: false,
    readOnly: true,
    live: true,
  });
  expect(matePageReach("watches", "READ_ONLY", false)).toEqual({
    openConversation: true,
    power: false,
    update: false,
    writable: false,
    readOnly: true,
    live: true,
  });
});

// witness: packages/client-runtime/src/data/projections/mateStatus.ts | if (!page) return undefined; → if (!page && connected) return undefined;
it("SNM18: A Mates row says Not answering only once HQ's presence has the Mate away past its grace, and never Connecting… or Updating…, which the Mate's own page says from this tab's link; breaks: a Mate this tab is not yet linked to, or sees updating, reads Connecting… or Updating… on its row instead of its Work.", () => {
  const away = "2026-12-01T10:00:00.000Z";
  const reading = {
    open: true,
    connected: false,
    updating: false,
    offlineSince: undefined,
    settling: false,
  };
  expect(mateConnection({ ...reading, page: false })).toBeUndefined();
  expect(
    mateConnection({ ...reading, page: false, offlineSince: away, settling: true }),
  ).toBeUndefined();
  expect(mateConnection({ ...reading, page: false, offlineSince: away })).toBe("not-answering");
  expect(mateConnection({ ...reading, page: true })).toBe("connecting");
  expect(mateConnection({ ...reading, page: true, connected: true })).toBe("online");
  expect(mateConnection({ ...reading, page: true, offlineSince: away, settling: true })).toBe(
    "connecting",
  );
  expect(mateConnection({ ...reading, page: false, connected: true, updating: true })).toBe(
    undefined,
  );
  expect(mateConnection({ ...reading, page: true, connected: true, updating: true })).toBe(
    "updating",
  );
});

// witness: packages/client-runtime/src/data/projections/mateStatus.ts | : WORK_STOPPED; → : "Needs attention";
it("SNM26: The same Mate state reads the same word on the left menu's row, the Mates row, the Mate's page and the projects screen's next step, for a stopped computer and for a run that broke off; breaks: one surface words the state its own way.", () => {
  const stopped = mateStateChip({ ...runningMate, stop: "stopped" });
  const menu = mateStopLine("stopped");
  const menuWords = menu?.kind === "stop" ? menu.text : undefined;
  expect(menuWords).toBeDefined();
  expect(settingsMateRowReading(stopped, "open", undefined, false).line?.text).toBe(menuWords);
  expect(matePageHeading(stopped, undefined, false).line).toBe(menuWords);

  const brokeOff: ZeropsAgentActivity = {
    threadId: ThreadId.make("main"),
    threadKey: "env:main",
    kind: "failed",
    status: null,
    face: "idle",
    subject: "Change the greeting",
    task: "Change the greeting",
    at: "2026-12-07T10:00:00.000Z",
    unread: false,
    snippet: undefined,
    pausedUntil: undefined,
  };
  const status = mateStatusOf(brokeOff);
  expect(status?.kind).toBe("broken");
  const clock = { upcoming: (iso: string) => iso, past: (iso: string) => iso };
  const step = status === null ? undefined : mateStatusWords(status, runningMate.name, clock);
  const broken = mateStateChip({ ...runningMate, failedRun: { errorLine: undefined } });
  expect(step?.label).toBe(broken.label);
  expect(matePageHeading(broken, undefined, false).line).toBe(step?.label);

  // A run a provider refused: the menu row and the Mates row and Overview card say one line.
  const refused = { ...brokeOff, errorLine: stoppedWork.errorLine };
  const card = settingsMateRowReading(
    mateStateChip({ ...runningMate, failedRun: { errorLine: refused.errorLine } }),
    "open",
    undefined,
    false,
  ).line;
  expect(mateRowView(refused, "idle", runningMate.name).reply).toMatchObject({
    kind: "words",
    text: card?.text,
  });
});

// witness: apps/web/src/components/settingsNext/mates/mates.logic.ts | ?.members.filter((member) => member.kind === "mate"); → ?.members.filter((member) => member.kind === "mate" && !isAutomatedMate(member));
it("SNM28: The project's Mates, which the Mates tab and the Overview both list, include its automated Mate, marked automated on both; breaks: the project's Mates leave out its automated Mate, or its row carries no automated mark", () => {
  const rw: MenuMate = {
    kind: "mate",
    key: "rw",
    projectId: "rw",
    bornAt: undefined,
    birth: null,
    intent: undefined,
    placement: { mate: {}, appId: "team" },
    visibility: "open",
  };
  const auto: MenuMate = {
    ...rw,
    key: "auto",
    projectId: "auto",
    placement: { mate: { automated: true }, appId: "team" },
  };
  const groups: ReadonlyArray<MenuGroup> = [
    { id: "team", name: "Team", createdAt: undefined, hiddenEnvironments: [], members: [rw, auto] },
  ];
  const chip = mateStateChip(runningMate);

  const listed = projectMates(groups, "team") ?? [];
  expect(listed.map(({ key }) => key)).toEqual(["rw", "auto"]);
  expect(
    listed.map(
      (member) =>
        settingsMateRowReading(chip, "open", undefined, isAutomatedMate(member)).automated,
    ),
  ).toEqual([false, true]);
});

const colleague = { mine: false, owner: { called: "Jonah" } } as const;

// witness: apps/web/src/components/settingsNext/mates/mates.logic.ts | state: chip.row ?? { text: chip.label }, → state: chip.row ?? { text: "" },
it("SNM29: A running Mate's Mates row says its state beside its name even when calm, and under it whose it is, the agents signed in to it and its version, in that order; breaks: a calm Mate's row stands as a bare name.", () => {
  const running = mateStateChip(runningMate);
  const agents = mateAgentSummary({
    kind: "signed-in",
    viewerCanRun: true,
    signedInAgents: ["claude-code", "codex"],
    keyAgents: [],
  });
  const reading = settingsMateRowReading(running, "open", colleague, false, {
    agents,
    version: "0.16.480",
  });
  expect(reading.state.text).toBe(running.label);
  expect(reading.meta?.split(" · ")).toEqual([
    expect.stringContaining(colleague.owner.called),
    agents,
    expect.stringContaining("0.16.480"),
  ]);
});

// witness: packages/client-runtime/src/data/projections/mateStatus.ts | if (stop !== undefined) { → if (stop !== undefined && !working) {
it("SNM30: A stopped Mate's Mates row says the menu's stopped words beside its name even while its last activity still says it works, and keeps its owner and recorded version under it; breaks: a stopped Mate reads Working on its Mates row.", () => {
  const stopped = mateStateChip({ ...runningMate, running: false, working: true, stop: "stopped" });
  const menu = mateStopLine("stopped");
  const reading = settingsMateRowReading(stopped, "open", colleague, false, {
    version: "0.16.477",
  });
  expect(reading.state).toEqual({
    text: menu?.kind === "stop" ? menu.text : undefined,
    mark: { kind: "dot", tone: "neutral" },
  });
  expect(reading.meta?.split(" · ")).toEqual([
    expect.stringContaining(colleague.owner.called),
    expect.stringContaining("0.16.477"),
  ]);
});

// witness: apps/web/src/components/settingsNext/mates/mates.logic.ts | if (automated) return "Automated"; → if (automated && owner?.owner == null) return "Automated";
it("SNM31: An automated Mate's Mates row carries the automated mark and says its state beside its name, and under it that it is automated, the agents it runs on and its version, never a person as its owner; breaks: an automated Mate's row names whose it is.", () => {
  const running = mateStateChip(runningMate);
  const agents = mateAgentSummary({
    kind: "without-sign-in",
    agentReady: true,
    signedInAgents: [],
    keyAgents: [],
  });
  const reading = settingsMateRowReading(running, "open", colleague, true, {
    agents,
    version: "v0.16.506",
  });
  expect(reading.automated).toBe(true);
  expect(reading.state.text).toBe(running.label);
  const [whose, ...rest] = reading.meta?.split(" · ") ?? [];
  expect(whose).toBeDefined();
  expect(whose).not.toContain(colleague.owner.called);
  expect(rest).toEqual([agents, "v0.16.506"]);
});

// witness: apps/web/src/components/settingsNext/mates/mates.logic.ts | return mateRowTime({ view: mateLifeRowView(read, life, coming), at, automated }); → return mateRowTime({ view: read, at, automated });
it("SNM32: A Mates row dates its Mate by its last word while it is up, a free automated Mate by its last task's end, and says no time while it is being deleted or still coming up, as its menu row does; breaks: a Mate being deleted reads its last activity's age on its Mates row.", () => {
  const rested: MateRowView = {
    state: "idle",
    face: "idle",
    slot: { kind: "age" },
    dot: undefined,
    unseen: false,
    strongName: false,
    ask: "Add a heart button",
    reply: undefined,
  };
  const at = "2026-12-06T10:00:00.000Z";
  expect(settingsMateRowTime(rested, "up", undefined, at, undefined)).toEqual({
    slot: { kind: "age" },
    at,
  });
  const endedAt = "2026-12-07T08:00:00.000Z";
  const free = mateAutomation({
    automated: true,
    task: { title: "Prices per 100 g", ended: "merged", endedAt },
  });
  expect(settingsMateRowTime(rested, "up", undefined, at, free)).toEqual({
    slot: { kind: "age" },
    at: endedAt,
  });
  expect(settingsMateRowTime(rested, "deleting", undefined, at, undefined).slot).toEqual({
    kind: "none",
  });
  const coming = { kind: "coming", line: "Creating its computer" } as const;
  expect(settingsMateRowTime(rested, "coming", coming, at, undefined).slot).toEqual({
    kind: "none",
  });
});
