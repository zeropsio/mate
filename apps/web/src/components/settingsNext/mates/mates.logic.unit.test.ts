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
import { mateCardState, mateWhose, type MateCardRead } from "@t3tools/client-runtime/data/mateCard";
import { UNKNOWN_MATE_SIGN_IN } from "@t3tools/client-runtime/zerops/mateSignIn";
import { mateState, type MateViewerFacts } from "@t3tools/client-runtime/data/mateState";
import {
  mateConnection,
  mateStateChip,
  mateStatusOf,
  mateStatusWords,
} from "@t3tools/client-runtime/data/mateStatus";
import {
  McpServerName,
  ProviderDriverKind,
  ThreadId,
  type McpServerEntry,
} from "@t3tools/contracts";
import type { HqCurrentWork } from "@t3tools/shared/hqStream";
import { projectReach } from "@t3tools/shared/zeropsRoles";
import { expect, it } from "vite-plus/test";

import {
  mateBirthMenuOffers,
  mateMenuOffers,
} from "~/components/zerops/mateActions/mateMenu.logic";
import { mateMoveLine, mateRowView, mateStopLine } from "~/components/zerops/SidebarMateRow.logic";
import { stoppedWork } from "~/design/project-settings-mates.fixtures";
import { addMateDoor } from "~/zerops/addMateDoor";
import type { ZeropsCandidatePresentation } from "~/zerops/useZeropsCandidates";

import {
  enabledMateToolNames,
  matePageFix,
  matePageMenu,
  matePageOffers,
  matePageReadingEntries,
  matePageReach,
  mateSettingsLocation,
  mateSettingsOf,
  mateSettingsTarget,
  mateTabOffers,
  mateVoiceDoor,
  settingsMateRowReading,
} from "./mates.logic";

const readyDraft = {
  key: "c:20",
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

/** The Mate door's reach for an HQ entry and role (`mateReach`). */
const reachOf = (entry: "operates" | "watches", role: string) => ({
  said: true,
  doors: mateDoors(entry, role),
  conversation: mateConversationOffers(entry),
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | if (state === "live") return live(); → if (state === "live" && draft == null) return live();
it("SNM15: A Live change keeps its proved release tag even with an older ready standing.", () => {
  const live = currentWorkLine(
    { work: { ...readyDraft, state: "live", liveTag: "v1.2.0" } },
    [],
    {},
  );
  expect(live?.word.toLowerCase()).toContain("live in v1.2.0");
});

// witness: apps/web/src/components/settingsNext/mates/mates.logic.ts | line: cannotWork ? state : undefined, → line: chip.row,
it("SNM36: A Mate's menu row says its state in place of its last message only where the Mate cannot answer at all — not answering, stopped, signed out, at its usage limit, its run broken off — and its last message wherever it can, on a change, asked for an answer, working or with failed Work; breaks: a Mate's menu row reads its change's step, Live in v0.1.0, Needs you or Working instead of what was last said", () => {
  const signIn = (kind: "signing-in" | "needs-sign-in") =>
    ({ kind, need: "first-sign-in", canSignIn: true, waitsOnViewer: true, line: "" }) as const;
  const menuLine = (facts: Parameters<typeof mateStateChip>[0]) => {
    const chip = mateStateChip(facts);
    return settingsMateRowReading(chip, "open", undefined, false, { canWork: chip.canWork }).line;
  };
  const answers = [
    { ...runningMate, needsInput: true, waitsOnViewer: true },
    { ...runningMate, needsInput: true, waitsOnViewer: false, owner: "Jonah" },
    { ...runningMate, working: true },
    { ...runningMate, workFailures: ["stage"] },
    { ...runningMate, signIn: signIn("signing-in") },
    { ...runningMate, stop: "starting" },
  ] as const satisfies ReadonlyArray<Parameters<typeof mateStateChip>[0]>;
  for (const facts of answers) expect(menuLine(facts)).toBeUndefined();
  const cannotAnswer = [
    { ...runningMate, connection: "not-answering" },
    { ...runningMate, stop: "stopped" },
    { ...runningMate, signIn: signIn("needs-sign-in") },
    { ...runningMate, paused: true },
    { ...runningMate, failedRun: { errorLine: stoppedWork.errorLine } },
  ] as const satisfies ReadonlyArray<Parameters<typeof mateStateChip>[0]>;
  for (const facts of cannotAnswer)
    expect(menuLine(facts)).toEqual(mateStateChip(facts).canWork.row);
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

// witness: apps/web/src/components/settingsNext/mates/mates.logic.ts | ? ({ kind: "here" } as const) → ? null
it("SNM-VOICEDOOR: Voice settings opens from a refused call on every Mate: on its settings page where its project lists it, over the conversation for the reader's Chief, which no project lists; breaks: a Chief whose key is refused leaves its owner no way to change it", () => {
  const chiefsProject = {
    id: "orchard",
    name: "Orchard",
    createdAt: undefined,
    hiddenEnvironments: [],
    members: [],
  } satisfies MenuGroup;
  expect(mateVoiceDoor(mateSettingsOf([chiefsProject], "orchard", "chief"))).toEqual({
    kind: "here",
  });
  expect(mateVoiceDoor(mateSettingsLocation("orchard", "birth-amos"))).toMatchObject({
    kind: "page",
    page: { params: { groupId: "orchard" }, search: { mate: "birth-amos", sub: "voice" } },
  });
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

// witness: apps/web/src/components/settingsNext/mates/mates.logic.ts | listedBy("projectId", shownProject) → listedBy("key", shownProject)
it("SNM-FOLLOW: A Mate's open settings page follows it when Set up Mate lists it under a new birth's key.", () => {
  const member: MenuMate = {
    kind: "mate",
    key: "birth-new",
    projectId: "amos",
    bornAt: undefined,
    birth: null,
    intent: undefined,
    placement: { mate: {}, appId: "orchard" },
    name: "Amos",
    automated: false,
    visibility: "open",
  };
  const other: MenuMate = { ...member, key: "fern", projectId: "fern", name: "Fern" };
  const tree = {
    state: "known",
    groups: [
      {
        id: "orchard",
        name: "Orchard",
        createdAt: undefined,
        hiddenEnvironments: [],
        members: [other, member],
      },
    ],
  } as const;
  expect(mateSettingsTarget(tree, "orchard", "birth-old", "amos")).toEqual({
    kind: "mate",
    member,
    projectId: "amos",
  });
  expect(mateSettingsTarget(tree, "orchard", "fern", "amos")).toMatchObject({ projectId: "fern" });
  expect(mateSettingsTarget(tree, "orchard", "birth-old")).toEqual({ kind: "missing" });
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
  } as const satisfies Omit<SharedBirth, "offers" | "deletes">;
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
    { offers: [], deletes: "birth" },
    { offers: [], deletes: "birth" },
    { offers: ["continue"], deletes: "birth" },
    { offers: [], deletes: null },
    { offers: [], deletes: null },
  ] as const satisfies ReadonlyArray<Pick<SharedBirth, "offers" | "deletes">>;
  const lives = ["running", "stopped", "coming"] as const;
  // Add, Restart, Hand over, Stop (only while it runs), Delete intent.
  const expected = [
    [
      [true, true, true, true, "delete"],
      [true, false, true, false, "delete"],
      [true, false, false, false, "delete-birth"],
    ],
    [
      [true, true, true, true, "delete"],
      [true, false, true, false, "delete"],
      [true, false, false, false, "delete-birth"],
    ],
    [
      [true, true, false, true, "delete"],
      [true, false, false, false, "delete"],
      [true, false, false, false, "delete-birth"],
    ],
    [
      [false, true, false, true, undefined],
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
          ? mateBirthMenuOffers({ ...birth, ...comingOffers[roleIndex]! }, candidate, null, orgId)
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
                  link: null,
                  level: undefined,
                  coming: undefined,
                  deletionGoing: false,
                  placementKnown: true,
                  taken: stopped ? [] : ["restart", "stop"],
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
        !!page.stop,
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
  // The Mates row says the menu row's own words for the stopped move.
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
it("SNM19: A Mate waiting for the reader keeps that action ahead of pause and failure, and a colleague sees a wait without an attention mark.", () => {
  const waiting = { ...runningMate, needsInput: true, waitsOnViewer: true };
  const line = mateStateChip(waiting).row;
  expect(line?.mark).toEqual({ kind: "dot", tone: "warning" });
  const withOtherStanding = {
    ...waiting,
    paused: true,
    failedRun: { errorLine: undefined },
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

// witness: apps/web/src/components/settingsNext/mates/mates.logic.ts |     update: doors.administer, →     update: doors.read,
it("SNM27: A Mate's page gives a Basic-user colleague Start, Restart and Update, which Zerops gives them, and a Read-only colleague neither; both read its rows and neither is offered the operator's verbs; breaks: a Basic-user colleague is left without the Restart Zerops gives them, or a Read-only colleague is offered Update", () => {
  expect(matePageReach(reachOf("watches", "BASIC_USER"), false)).toEqual({
    openConversation: true,
    update: true,
    writable: false,
    readOnly: true,
    live: true,
  });
  expect(matePageReach(reachOf("watches", "READ_ONLY"), false)).toEqual({
    openConversation: true,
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

/** A Mate's card as its page reads it (`mateCards`): its state comes from its one chip. */
const pageCard: MateCardRead = {
  key: "amos",
  projectId: "amos",
  whose: undefined,
  automated: false,
  opens: true,
  work: undefined,
  costCents: undefined,
  reach: undefined,
  operator: undefined,
};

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
  expect(mateCardState(pageCard, stopped.canWork ?? stopped).word).toBe(menuWords);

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
  expect(mateCardState(pageCard, broken.canWork ?? broken).word).toBe(step?.label);

  // A run a provider refused: the menu row says the line its Mates row reading holds.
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

// witness: apps/web/src/components/settingsNext/mates/mates.logic.ts | const state = canWork.row ?? { text: canWork.label }; → const state = canWork.row ?? { text: "" };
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

// witness: packages/client-runtime/src/data/projections/mate/mateCard.ts | return same ? undefined : `${called}’s`; → return `${called}’s`;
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
  expect(mateWhose(jonah, false, "Jonah")).toBeUndefined();
  expect(mateWhose(jonah, false, "Iris")).toContain("Jonah");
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

// witness: packages/client-runtime/src/data/projections/mate/mateStatus.ts |     needsInput: false, →     needsInput: facts.needsInput,
it("SNM34: A Mates row says only whether its Mate can work: one on a change, asked for an answer, working or with failed Work reads Running, a calm one with no agent signed in reads Needs sign-in as its menu row does, and Not answering, Stopped and Work stopped · out of credit stand as on its menu row; breaks: a Mates row reads a change's phase, Needs you or Working.", () => {
  const busy = {
    ...runningMate,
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
  const noAgent = { kind: "unknown", signedInAgents: [], keyAgents: [] } as const;
  expect(row({ ...runningMate, signIn: noAgent }).state).toEqual({
    text: "Needs sign-in",
    mark: { kind: "dot", tone: "warning" },
  });
  for (const facts of [
    { ...busy, connection: "not-answering" },
    { ...busy, stop: "stopped" },
    { ...runningMate, failedRun: { errorLine: stoppedWork.errorLine } },
  ] as const) {
    expect(row(facts).state).toEqual(mateStateChip(facts).row);
  }
  expect(
    row({ ...runningMate, failedRun: { errorLine: stoppedWork.errorLine } }).state.text,
  ).toContain("out of credit");
});

// witness: apps/web/src/components/settingsNext/mates/mates.logic.ts | !server.managed → server.managed
it("SNM25: The Tools summary names enabled tools the Mate's person added, excluding built-in, repository and disabled tools.", () => {
  const driver = ProviderDriverKind.make("codex");
  const tool: McpServerEntry = {
    name: McpServerName.make("github"),
    transport: { type: "http", url: "https://example.test/mcp" },
    managed: false,
    agents: [{ driver, state: "configured" }],
  };
  expect(
    enabledMateToolNames([
      { ...tool, name: McpServerName.make("zerops"), managed: true },
      tool,
      { ...tool, name: McpServerName.make("repo"), scope: "project" },
      {
        ...tool,
        name: McpServerName.make("off"),
        agents: [{ driver, state: "disabled" }],
      },
    ]),
  ).toEqual(["github"]);
});

// witness: apps/web/src/components/settingsNext/mates/mates.logic.ts | if (!fix.offered) return { press: undefined, fixedBy: fix.who }; → if (fix.verb === "topUp") return { press: undefined, fixedBy: fix.who };
it("SNM37: A Mate's page presses beside its cause only a fix the reader may press, and otherwise says who may fix it with no press; breaks: a Reader is offered Restart on a Mate whose work stopped, or is not told who fixes it", () => {
  const cause = "Its computer stopped";
  const restart = { verb: "restart", label: "Restart", offered: true, who: undefined } as const;
  const developer = matePageFix({ word: "Stopped", tone: "neutral", cause, fix: restart });
  expect(developer).toEqual({ press: restart, fixedBy: undefined });
  const reader = matePageFix({
    word: "Stopped",
    tone: "neutral",
    cause,
    fix: { ...restart, offered: false, who: "A Developer, Admin or Owner fixes it" },
  });
  expect(reader).toEqual({ press: undefined, fixedBy: "A Developer, Admin or Owner fixes it" });
});

// witness: apps/web/src/components/settingsNext/mates/mates.logic.ts | ...readable(offers.restart, "Restart…"), →
it("SNM-MENU-RESTART: A running Mate's ⋯ offers Restart beside Stop, first of all; breaks: a running Mate can be restarted only once something is wrong with it", () => {
  const [first] = matePageMenu(matePageOffers([{ id: "restart" }, { id: "stop" }]));
  expect(first?.map(({ label }) => label)).toEqual(["Restart…", "Stop…"]);
});

// witness: apps/web/src/components/settingsNext/mates/mates.logic.ts |     face: action("face"), →     face: actions.find((entry) => entry.id === "face" && !entry.disabled),
it("SNM38: A verb the Mate's ⋯ holds now (HQ has not said, or a press runs) stays drawn and cannot be pressed, in its group: Restart and Stop, then Rename, Change face and Hand over, then Delete; breaks: Change face vanishes from the Mate's page while HQ has not said, or a held verb is pressable", () => {
  const menu = matePageMenu(
    matePageOffers([
      { id: "restart" },
      { id: "stop" },
      { id: "rename-agent" },
      { id: "face", disabled: true },
      { id: "assign" },
      { id: "delete" },
    ]),
  );
  expect(menu.map((group) => group.map(({ action, pressable }) => [action.id, pressable]))).toEqual(
    [
      [
        ["restart", true],
        ["stop", true],
      ],
      [
        ["rename-agent", true],
        ["face", false],
        ["assign", true],
      ],
      [["delete", true]],
    ],
  );
});

// witness: packages/client-runtime/src/data/projections/mate/mateStatus.ts |       until: activity.limit.resetsAt ?? undefined, →       until: undefined,
it("SNM-LIMITED: A Mate at its usage limit reads limited with when it resumes on every surface that reads its status, even while its last turn still reads working; breaks: a Mate the provider refused reads as working, or limited with no time it goes on", () => {
  const resetsAt = "2026-12-12T23:00:00.000Z";
  const limited: ZeropsAgentActivity = {
    threadId: ThreadId.make("main"),
    threadKey: "env:main",
    kind: "working",
    status: null,
    face: "idle",
    subject: "Deploy the api",
    task: "Deploy the api",
    at: "2026-12-12T20:00:00.000Z",
    unread: false,
    snippet: undefined,
    pausedUntil: resetsAt,
    limit: { kind: "limited", turnId: "conversation/main/3", provider: "Claude", resetsAt },
  };
  const status = mateStatusOf(limited);
  expect(status).toMatchObject({ kind: "limit", until: resetsAt });
  const clock = { upcoming: (iso: string) => `at:${iso}`, past: (iso: string) => iso };
  expect(
    status === null ? undefined : mateStatusWords(status, runningMate.name, clock).cause,
  ).toContain(clock.upcoming(resetsAt));
});

// witness: apps/web/src/components/settingsNext/mates/mates.logic.ts |   return [...reading, ...entries.filter(({ id }) => reading.every((one) => one.id !== id))]; →   return reading;
it("SNM-MENU-READING: A Mate page's ⋯ stands while Zerops has not answered for its project: what HQ decides can be pressed, and only a verb whose read is still out is held, saying so: Restart, Stop and Rename, and Change face and Delete until the person's right to its record is known; breaks: a person cannot hand over or delete a Mate until every project of the organization is read, or a held Stop gives no reason", () => {
  const press = () => undefined;
  const verbs = {
    setupOnly: false,
    entries: [
      { id: "rename-agent", label: "Rename Mate", onSelect: press },
      { id: "face", label: "Change face", onSelect: press },
      { id: "assign", label: "Hand over", onSelect: press },
      { id: "delete", label: "Delete", onSelect: press },
    ],
  };
  const drawn = (waits: Parameters<typeof matePageReadingEntries>[1]) =>
    matePageMenu(matePageOffers(matePageReadingEntries(verbs, waits))).map((group) =>
      group.map(({ action, pressable, why }) => [action.id, pressable, why]),
    );
  expect(drawn({ stop: true, rename: true, record: false })).toEqual([
    [
      ["restart", false, "Reading…"],
      ["stop", false, "Reading…"],
    ],
    [
      ["rename-agent", false, "Reading…"],
      ["face", true, undefined],
      ["assign", true, undefined],
    ],
    [["delete", true, undefined]],
  ]);
  expect(
    drawn({ stop: false, rename: false, record: true })
      .flat()
      .filter(([, pressable]) => pressable === false),
  ).toEqual([
    ["face", false, "Reading…"],
    ["delete", false, "Reading…"],
  ]);
});

// witness: apps/web/src/components/settingsNext/mates/mates.logic.ts |     bell: action("bell"), →     bell: undefined,
it("SNM-BELL-MENU: A Mate page's ⋯ says whether the Mate notifies the reader, a colleague's Mate with no other verb too; breaks: a person finds no way to hear a colleague's Mate", () => {
  const menu = matePageMenu(matePageOffers([{ id: "bell", label: "Turn on notifications" }]));
  expect(menu.map((group) => group.map(({ label, pressable }) => [label, pressable]))).toEqual([
    [["Turn on notifications", true]],
  ]);
});

// witness: apps/web/src/components/settingsNext/mates/mates.logic.ts |     (offers.stage ?? []).flatMap((action) => entry(action, action.label ?? action.id)), →     [],
it("SNM-STAGEMENU: A Mate page's ⋯ offers its main preview's presses, in their menu's words, between Hand over and Delete; breaks: a person cannot hold or update a Mate's main preview from its page", () => {
  const menu = matePageMenu(
    matePageOffers([
      { id: "assign", label: "Hand over" },
      { id: "stage-update", label: "Update merged app (out of date)" },
      { id: "stage-follow", label: "Keep merged app up to date" },
      { id: "delete", label: "Delete" },
    ]),
  );
  expect(menu.map((group) => group.map((one) => one.label))).toEqual([
    ["Hand over…"],
    ["Update merged app (out of date)", "Keep merged app up to date"],
    ["Delete…"],
  ]);
});
