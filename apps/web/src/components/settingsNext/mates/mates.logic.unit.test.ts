import { mateConversationOffers, mateDoors } from "@t3tools/client-runtime/zerops/mateAccess";
import {
  projectMoveOf,
  type MenuGroup,
  type MenuMate,
  type SharedBirth,
} from "@t3tools/client-runtime/data";
import { currentWorkLine } from "@t3tools/client-runtime/zerops";
import type { HqOperation } from "@t3tools/client-runtime/zerops/hq";
import { mateCardsOf, type MateCardRead } from "@t3tools/client-runtime/data/mateCard";
import { mateState, type MateViewerFacts } from "@t3tools/client-runtime/data/mateState";
import { mateStateChip, mateStoppedLine } from "@t3tools/client-runtime/data/mateStatus";
import { ThreadId } from "@t3tools/contracts";
import type { HqCurrentWork } from "@t3tools/shared/hqStream";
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
  matePageFix,
  matePageMenu,
  matePageOffers,
  matePageReadingEntries,
  matePageReach,
  mateEntriesOf,
  mateSettingsOf,
  mateSettingsTarget,
  settingsMateRowReading,
  settingsMateOperation,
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
  word: "free",
  label: "Running",
  tone: "success",
  turn: "nobody",
  failedRun: null,
  line: null,
  beside: {},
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
  expect(mateEntriesOf(groups, "amos")).toEqual({
    to: "/group/$groupId/settings",
    params: { groupId: "orchard" },
    search: { tab: "mates", mate: "birth-amos", sub: "entries" },
  });
  expect(mateEntriesOf(groups, "fern")).toBeNull();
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
        add.kind === "offered",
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
  const waiting: HqOperation = {
    ...projectMove,
    failure: { step: "rename", code: "token_expired", at, origin: "zerops" },
    continueBy: "owner",
    offers: ["continue"],
  };
  expect(menuLine(projectMove)?.kind).toBe("moving");
  expect(settingsMateOperation(waiting, "ACTIVE", "Mate", 0).operationLine).toMatchObject({
    kind: "move-stopped",
    text: expect.any(String),
  });
});

// witness: packages/client-runtime/src/data/projections/mate/mateStatus.ts | reportedError: failedRun?.errorLine → reportedError: undefined
it("SNM6: An automated Mate keeps the reported model error while its row explains the failure.", () => {
  const { name, errorLine } = stoppedWork;
  const failedRun = { errorLine };
  const line = mateStoppedLine(failedRun, name);
  const chip = mateStateChip(
    {
      ...runningMate,
      word: "work_stopped",
      label: "Work stopped",
      tone: "danger",
      failedRun,
      line,
    },
    name,
  );
  expect(chip.reportedError).toBe(errorLine);
  expect(settingsMateRowReading(pageCard, chip, noOffers)).toMatchObject({
    word: "Work stopped",
    tone: "danger",
    cause: expect.any(String),
  });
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

// witness: packages/client-runtime/src/data/projections/mate/mateCard.ts | return same ? undefined : `${called}’s`; → return `${called}’s`;
it("SNM35: A Mate named after its owner says the name only once.", () => {
  const whose = (name: string) =>
    mateCardsOf([
      {
        ...pageCard,
        name,
        listed: false,
        drafts: [],
        person: { mine: false, owner: { called: "Operator" } },
      },
    ]).cards[0]?.whose;
  expect(whose("operator")).toBeUndefined();
  expect(whose("Mate")).toContain("Operator");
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

// witness: apps/web/src/components/settingsNext/mates/mates.logic.ts |       ...entry(offers.move, "Change project…"), →
it("SNM-MENU-MOVE: A Mate page's ⋯ offers Change project after Hand over; breaks: a person whose Mate already has a project finds no way to move it", () => {
  const menu = matePageMenu(
    matePageOffers([
      { id: "assign", label: "Hand over" },
      { id: "move", label: "Change project or role" },
      { id: "delete", label: "Delete" },
    ]),
  );
  expect(menu.map((group) => group.map((one) => one.label))).toEqual([
    ["Hand over…", "Change project…"],
    ["Delete…"],
  ]);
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
      { id: "stage-update", label: "Update its app (out of date)" },
      { id: "stage-follow", label: "Keep its app up to date" },
      { id: "delete", label: "Delete" },
    ]),
  );
  expect(menu.map((group) => group.map((one) => one.label))).toEqual([
    ["Hand over…"],
    ["Update its app (out of date)", "Keep its app up to date"],
    ["Delete…"],
  ]);
});

const noOffers = matePageOffers([]);
const working = {
  ...runningMate,
  word: "working",
  label: "Working",
  tone: "info",
  turn: "mate",
} as const;

// witness: packages/client-runtime/src/data/projections/mate/mateStatus.ts | return { label, tone, kind, cannotWork, detail, → return { label: word === "working" ? "Running" : label, tone, kind, cannotWork, detail,
it("SNM-DISPLAY: The card and page show the current work even when the Mate can work.", () => {
  const chip = mateStateChip(working, "Mate");
  expect(settingsMateRowReading(pageCard, chip, noOffers).word).toBe("Working");
  expect(chip.cannotWork).toBe(false);
});

// witness: packages/client-runtime/src/data/projections/mate/mateCard.ts | if (card?.opens === false) → if (false)
it("SNM-READER: A question belongs to its reader and a listed card hides the earlier answer and repair.", () => {
  const chip = mateStateChip(
    { ...runningMate, word: "needs_you", label: "Needs you", tone: "warning", turn: "viewer" },
    "Mate",
  );
  expect(settingsMateRowReading(pageCard, chip, noOffers).word).toBe("Needs you");
  const listed = { ...pageCard, opens: false, reach: { work: true, operate: true } };
  for (const previous of [
    chip,
    mateStateChip({ ...runningMate, word: "stopped", label: "Stopped", line: "Start it." }, "Mate"),
  ]) {
    expect(settingsMateRowReading(listed, previous, noOffers)).toEqual({
      word: "You have no access to it",
      tone: "neutral",
      cause: undefined,
      fix: undefined,
    });
  }
});

// witness: apps/web/src/components/settingsNext/mates/mates.logic.ts | mateHandOverLine(mateHandOverOf(project)) → mateHandOverLine(undefined)
it("SNM-FAILED-ACTS: A failed act leaves the present state and explains its failure beside it.", () => {
  const at = "2026-12-01T10:00:00Z";
  for (const kind of [
    "mate_restart",
    "project_move",
    "mate_handover",
    "mate_deletion",
    "mate_stop",
  ]) {
    const operation = {
      kind,
      id: "op",
      phase: "failed",
      at,
      acceptedAt: at,
      failure: { step: "write", code: "fixture_stop", at, origin: "hq" },
    } as const;
    const { operationLine } = settingsMateOperation(operation, "ACTIVE", "Mate", 0);
    const chip = mateStateChip(working, "Mate", operationLine);
    expect(settingsMateRowReading(pageCard, chip, noOffers)).toMatchObject({
      word: "Working",
      cause: expect.stringContaining("fixture_stop"),
    });
  }
});
