import { mateConversationOffers, mateDoors } from "@t3tools/client-runtime/zerops/mateAccess";
import {
  projectMoveOf,
  type MenuGroup,
  type MenuMate,
  type SharedBirth,
  type ZeropsAgentActivity,
} from "@t3tools/client-runtime/data";
import { currentWorkLine } from "@t3tools/client-runtime/zerops";
import type { HqOperation } from "@t3tools/client-runtime/zerops/hq";
import { UNKNOWN_MATE_SIGN_IN } from "@t3tools/client-runtime/zerops/mateSignIn";
import { mateState, type MateViewerFacts } from "@t3tools/client-runtime/data/mateState";
import {
  mateConnection,
  mateStateChip,
  mateStateMark,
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
import { mateMoveLine, mateRowView, mateStopLine } from "~/components/zerops/SidebarMateRow.logic";
import { MateCard } from "~/components/zerops/system/MateCard";
import { stoppedWork } from "~/design/project-settings-mates.fixtures";
import { addMateDoor } from "~/zerops/addMateDoor";
import type { ZeropsCandidatePresentation } from "~/zerops/useZeropsCandidates";

import {
  matePageHeading,
  matePageOffers,
  matePageReach,
  mateSettingsOf,
  mateSettingsTarget,
  mateTabOffers,
  settingsMateRowReading,
} from "./mates.logic";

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
  const press = createElement("a", { href: "?tab=mates&mate=amos" });
  const oldMessage = "Draft #30 is ready: returning visitors now see Welcome back";
  const surfaces: ReactElement[] = [
    createElement(MateCard, {
      name,
      face: null,
      press,
      line: chip.row?.text,
    }),
  ];
  const surfaceTexts = surfaces.map((surface) =>
    renderToStaticMarkup(surface).replace(/<[^>]+>/gu, ""),
  );
  for (const text of surfaceTexts) expect(text.toLowerCase()).toContain(expected);
  return { surfaceTexts, oldMessage };
}

/** The Mate door's reach for an HQ entry and role (`mateReach`). */
const reachOf = (entry: "operates" | "watches", role: string) => ({
  said: true,
  doors: mateDoors(entry, role),
  conversation: mateConversationOffers(entry),
});

// witness: packages/client-runtime/src/data/projections/mate/mateStatus.ts | ? `#${number} ${work.phase}` → ? work.phase
it("SNM11: A ready Draft names HQ's selected change on the Overview card and the menu's Mate row.", () => {
  const { surfaceTexts, oldMessage } = expectMatePhase(readyDraft, "ready to accept");
  for (const text of surfaceTexts) {
    expect(text).toContain("#20");
    expect(text).not.toContain(oldMessage);
  }
});

// witness: packages/client-runtime/src/data/projections/mate/mateStatus.ts | busy ? "info" : waits || work.readyDraft ? "warning" → busy ? "info" : work.readyDraft ? "warning"
it("SNM33: A Mate whose change waits on the reader to reconnect GitHub carries the waiting mark its menu row wears on its Overview heading, whoever its agent waits on, while its change mark keeps its stop's phase ink; a reader HQ does not ask sees no waiting mark; breaks: the Overview reads a change blocked by a disconnected GitHub without the amber the menu shows", () => {
  const blocked = {
    ...readyDraft,
    state: "checked",
    standing: { draft: null, change: { kind: "blocked", reason: "GitHub disconnected" } },
  } as const satisfies HqCurrentWork;
  const reconnect = {
    [blocked.key]: { kind: "reconnect", since: "2026-12-08T10:00:00.000Z" },
  } as const;
  const chip = (asks: Readonly<Record<string, HqWorkAsk>>, waitsOnViewer: boolean) =>
    mateStateChip({
      ...runningMate,
      waitsOnViewer,
      work: currentWorkLine({ work: blocked }, [], asks),
    });
  const asked = chip(reconnect, false);
  expect(mateStateMark(asked)).toBe("warning");
  expect(asked.row?.mark).toMatchObject({ kind: "change", tone: "own" });
  expect(mateStateMark(chip({}, true))).toBeUndefined();
});

// witness: packages/client-runtime/src/data/projections/mate/mateStatus.ts | ? `#${number} ${work.phase}` → ? `#${number} ${busy ? "Working" : work.phase}`
it("SNM12: A change being checked shows that phase on the Overview card and the menu's Mate row.", () => {
  expectMatePhase(
    { ...readyDraft, standing: { draft: { kind: "accepting", reason: "building" }, change: null } },
    "checking",
  );
});

// witness: packages/client-runtime/src/zerops/phaseWords.ts | return standing.summary ?? workWordWithoutTurn(standing.word); → return workWordWithoutTurn(standing.word);
it("SNM13: A change ready to merge shows that phase on the Overview card and the menu's Mate row.", () => {
  expectMatePhase(
    { ...readyDraft, state: "checked", standing: { draft: null, change: { kind: "mergeable" } } },
    "ready to merge",
    { [readyDraft.key]: { kind: "merge", since: "2026-12-01T10:00:00.000Z" } },
  );
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | phase: workPhase({ word, summary }), → phase: row.state === "merged" ? "" : workPhase({ word, summary }),
it("SNM14: A merged change shows that it is in main on the Overview card and the menu's Mate row.", () => {
  expectMatePhase({ ...readyDraft, state: "merged", standing: null }, "in main");
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | if (state === "live") return live(); → if (state === "live" && draft == null) return live();
it("SNM15: A Live change keeps its proved release tag even with an older ready standing.", () => {
  expectMatePhase({ ...readyDraft, state: "live", liveTag: "v1.2.0" }, "live in v1.2.0");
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
    name: "Amos",
    automated: false,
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
    name: "Amos",
    automated: false,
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
  expect(mateTabOffers("off").addMate).toBe(false);
  expect(matePageOffers([{ id: "restart", disabled: true }]).restart?.disabled).toBe(true);
});

// witness: packages/client-runtime/src/data/projections/mate/mateStatus.ts | return waitsOnViewer → return !waitsOnViewer
it("SNM4: The Mate head gives the answerer's input request the conversation action and gives a colleague the named wait without that emphasis.", () => {
  const input = { ...runningMate, needsInput: true, owner: "Jonah" };
  const yours = mateStateChip({ ...input, waitsOnViewer: true });
  const colleague = mateStateChip({ ...input, waitsOnViewer: false });
  expect(yours.kind).toBe("needs-you");
  expect(matePageHeading(yours, undefined, false)).toMatchObject({
    primary: "conversation",
    mark: "warning",
  });
  const readOnly = matePageHeading(colleague, { called: input.owner, name: "Rw" }, true);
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

// witness: packages/client-runtime/src/data/projections/mate/mateStatus.ts | ...(reportedError && { reportedError }), → ...(reportedError && {}),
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

// witness: packages/client-runtime/src/data/projections/mate/mateStatus.ts | if (needsInput) { → if (needsInput && !paused) {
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
  expect(matePageReach(reachOf("watches", "ADMIN"), false)).toMatchObject({
    openConversation: true,
    writable: false,
    readOnly: true,
    live: true,
  });
  expect(matePageReach(reachOf("operates", "BASIC_USER"), false)).toMatchObject({
    openConversation: true,
    writable: true,
    readOnly: false,
  });
  expect(matePageReach(reachOf("operates", "BASIC_USER"), true)).toMatchObject({
    openConversation: false,
    writable: false,
    live: false,
  });
});

// witness: apps/web/src/components/settingsNext/mates/mates.logic.ts |     power: doors.work, →     power: doors.read,
it("SNM27: A Mate's page gives a Basic-user colleague Start, Restart and Update, which Zerops gives them, and a Read-only colleague neither; both read its rows and neither is offered the operator's verbs; breaks: a Basic-user colleague is left without the Restart Zerops gives them, or a Read-only colleague is offered Update", () => {
  expect(matePageReach(reachOf("watches", "BASIC_USER"), false)).toEqual({
    openConversation: true,
    power: true,
    update: true,
    writable: false,
    readOnly: true,
    live: true,
  });
  expect(matePageReach(reachOf("watches", "READ_ONLY"), false)).toEqual({
    openConversation: true,
    power: false,
    update: false,
    writable: false,
    readOnly: true,
    live: true,
  });
});

// witness: packages/client-runtime/src/data/projections/mate/mateStatus.ts | if (!page) return undefined; → if (!page && connected) return undefined;
it("SNM18: A Mates row says Not answering only once HQ's presence has the Mate away past its grace, and never Connecting… or Updating…, which the Mate's own page says from this tab's link; breaks: a Mate this tab is not yet linked to, or sees updating, reads Connecting… or Updating… on its row instead of Running.", () => {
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

// witness: packages/client-runtime/src/data/projections/mate/mateStatus.ts | : WORK_STOPPED; → : "Needs attention";
it("SNM26: The same Mate state reads the same word on the left menu's row, the Mates row, the Mate's page and the projects screen's next step, for a stopped computer and for a run that broke off; breaks: one surface words the state its own way.", () => {
  const stopped = mateStateChip({ ...runningMate, stop: "stopped" });
  const menu = mateStopLine("stopped");
  const menuWords = menu?.kind === "stop" ? menu.text : undefined;
  expect(menuWords).toBeDefined();
  expect(
    settingsMateRowReading(stopped, "open", undefined, false, {
      canWork: mateStateChip({ ...runningMate, stop: "stopped" }).canWork,
    }).state.text,
  ).toBe(menuWords);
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

  // A run a provider refused: the menu row and the Overview card say one line.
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

const colleague = { mine: false, owner: { called: "Jonah" } } as const;

// witness: apps/web/src/components/settingsNext/mates/mates.logic.ts | state: canWork.row ?? { text: canWork.label }, → state: canWork.row ?? { text: "" },
it("SNM29: A running Mate's Mates row says its state beside its name even when calm, and under it whose it is and its version, in that order; breaks: a calm Mate's row stands as a bare name.", () => {
  const running = mateStateChip(runningMate);
  const reading = settingsMateRowReading(running, "open", colleague, false, {
    canWork: mateStateChip(runningMate).canWork,
    version: "0.16.480",
  });
  expect(reading.state.text).toBe(running.label);
  expect(reading.meta?.split(" · ")).toEqual([
    expect.stringContaining(colleague.owner.called),
    expect.stringContaining("0.16.480"),
  ]);
});

// witness: apps/web/src/components/settingsNext/mates/mates.logic.ts | return same ? undefined : `${called}’s`; → return `${called}’s`;
it("SNM35: A colleague's Mate named as its owner is called says its owner under its name on neither its Mates row nor its page, while one named otherwise says whose it is on both; breaks: a row names its Mate twice, as Jonah over Jonah’s.", () => {
  const running = mateStateChip(runningMate);
  const jonah = { mine: false, owner: { called: "Jonah" } } as const;
  const own = settingsMateRowReading(running, "open", jonah, false, {
    version: "v0.16.514",
    name: "jonah",
  });
  expect(own.meta).toBe("v0.16.514");
  const other = settingsMateRowReading(running, "open", jonah, false, {
    version: "v0.16.514",
    name: "Iris",
  });
  expect(other.meta?.split(" · ")).toEqual([expect.stringContaining("Jonah"), "v0.16.514"]);
  expect(matePageHeading(running, { called: "Jonah", name: "Jonah" }, false).line).toBe(
    running.label,
  );
  expect(matePageHeading(running, { called: "Jonah", name: "Iris" }, false).line).toContain(
    "Jonah",
  );
});

// witness: packages/client-runtime/src/data/projections/mate/mateStatus.ts | if (stop !== undefined) { → if (stop !== undefined && !working) {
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
it("SNM31: An automated Mate's Mates row carries the automated mark and says its state beside its name, and under it that it is automated and its version, never a person as its owner; breaks: an automated Mate's row names whose it is.", () => {
  const running = mateStateChip(runningMate);
  const reading = settingsMateRowReading(running, "open", colleague, true, {
    version: "v0.16.506",
  });
  expect(reading.automated).toBe(true);
  expect(reading.state.text).toBe(running.label);
  const [whose, ...rest] = reading.meta?.split(" · ") ?? [];
  expect(whose).toBeDefined();
  expect(whose).not.toContain(colleague.owner.called);
  expect(rest).toEqual(["v0.16.506"]);
});

// witness: packages/client-runtime/src/data/projections/mate/mateStatus.ts |     needsInput: false, →     needsInput: facts.needsInput,
it("SNM34: A Mates row says only whether its Mate can work: one on a change, asked for an answer, working or with failed Work reads Running, a calm one with no agent signed in reads No agent signed in, and Not answering, Stopped and Work stopped · out of credit stand as on its menu row; breaks: a Mates row reads a change's phase, Needs you or Working.", () => {
  const busy = {
    ...runningMate,
    work: currentWorkLine({ work: readyDraft }, [], {}),
    needsInput: true,
    waitsOnViewer: true,
    working: true,
    workFailures: ["task"],
  } as const;
  const row = (facts: Parameters<typeof mateStateChip>[0]) =>
    settingsMateRowReading(mateStateChip(facts), "open", undefined, false, {
      canWork: mateStateChip(facts).canWork,
    });
  const working = row(busy);
  expect(working.state).toEqual({ text: mateStateChip(runningMate).label });
  expect(working.line).toEqual(mateStateChip(busy).row);
  expect(working.line).not.toEqual(working.state);
  const noAgent = { kind: "unknown", signedInAgents: [], keyAgents: [] } as const;
  expect(row({ ...runningMate, signIn: noAgent }).state).toEqual({
    text: "No agent signed in",
    mark: { kind: "dot", tone: "warning" },
  });
  for (const facts of [
    { ...busy, connection: "not-answering" },
    { ...busy, stop: "stopped" },
    { ...runningMate, failedRun: { errorLine: stoppedWork.errorLine } },
  ] as const) {
    expect(row(facts).state).toEqual(mateStateChip({ ...facts, work: undefined }).row);
  }
  expect(
    row({ ...runningMate, failedRun: { errorLine: stoppedWork.errorLine } }).state.text,
  ).toContain("out of credit");
});
