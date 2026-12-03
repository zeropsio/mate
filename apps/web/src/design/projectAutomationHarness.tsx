/**
 * A project's Board where the project is: the whole Board (the pool of its automated Mates, every
 * lane and its sources of tasks) as an Owner or Admin sets it up and as anyone else reads it; the
 * project page's short Board; the Board's own page with a task's panel open on each kind of task;
 * a source's form in its compact dialog, and a task's card as its chain in every state it moves
 * through.
 *
 * Served by the dev server at `/design-project-automation.html` (`?theme=dark`; `?state=<name>`
 * draws one of the states alone — a `page-…` state the Board's page beside a stand-in of the menu,
 * at its 435 px — `?width=871` at the page's main column instead of 700;
 * `?dialog=github|slack|discord|webhook|schedule` opens that source's form; `?merging=all`, or
 * one state's name, draws who can merge instead: `projectMergingFixtures.tsx`). Open it at the
 * owner's 1786 × 1000. The change's page with its pull request is `/design-change.html?review=page-pr`.
 *
 * Fixtures only. Nothing here ships — `design-project-automation.html` is not `index.html`, and no
 * route imports this module.
 */
import type { AppIntakeRead, TaskSourceSettingValue } from "@t3tools/client-runtime/data";
import {
  WORK_STATE_WORDS,
  STRANDED_TAKE_WORDS,
  type ChangeStatus,
} from "@t3tools/client-runtime/zerops";
import type { MateTaskSource } from "@t3tools/contracts";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { StrictMode, useEffect, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";

import { MateTaskBarView, TaskChapterView } from "~/components/zerops/MateTaskCard";
import { BarFrame } from "./taskColumnHarness";
import {
  PoolLine,
  PoolLineHeld,
  ProjectAutomationView,
  SourceDialog,
  type AutomationControls,
  type PoolMate,
} from "~/components/zerops/projectAutomation/ProjectAutomation";
import { PlusIcon } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Dialog } from "~/components/ui/dialog";
import { PageHeader } from "~/components/ui/page-header";
import type { BoardChangeRow } from "~/components/zerops/projectAutomation/boardChanges.logic";
import type {
  BoardChangesView,
  BoardVerbs,
  BoardView,
} from "~/components/zerops/projectAutomation/boardView";
import type { CardReady } from "~/components/zerops/projects/projectCard.logic";
import type { NextReleaseInput } from "~/components/zerops/system/NextRelease";
import type { ReleaseOffer } from "~/components/zerops/ZeropsReleaseVerb";
import { BoardPageView } from "~/components/zerops/projectAutomation/BoardPage";
import { TaskBesideView } from "~/components/zerops/projectAutomation/TaskBeside";
import { boardRows } from "~/components/zerops/projectAutomation/TaskPanel";
import { BoardAskCardView } from "~/components/zerops/board/BoardAskCard";
import { TaskLeadMark } from "~/components/zerops/board/TaskLine";
import { taskLife } from "~/components/zerops/board/taskLife.logic";
import { boardAskState } from "~/components/zerops/board/boardAsk.logic";
import { Crumbs } from "~/components/zerops/system";
import { Page } from "~/components/ui/page";
import { boardOf, type BoardContext } from "~/components/zerops/projectAutomation/taskBoard.logic";
import { askAct } from "~/zerops/waiting.logic";
import { ZeropsSessionContext } from "~/zerops/sessionContext";
import type { ZeropsSessionValue } from "~/zerops/ZeropsSessionProvider";
import { NewBoardTaskView } from "~/components/zerops/projectAutomation/NewBoardTask";
import { DraftId, useComposerDraftStore } from "~/composerDraftStore";
import {
  makeAccountStore,
  pictureId,
  pictureLink,
  pictureScope,
} from "@t3tools/client-runtime/data";
import { taskPictureMarkdown, taskPicturePath } from "@t3tools/shared/taskPictures";
import { AtomRegistry } from "effect/reactivity";
import { RegistryContext } from "@effect/atom-react";
import { INLINE_PICTURE_PLACEHOLDER } from "~/lib/composerPictures";
import { randomUUID } from "~/lib/utils";
import { AccountDataContext, type AccountData } from "~/zerops/accountData";
import { boardTaskOffer, type BoardTaskOffer } from "@t3tools/client-runtime/data";
import { boardTaskOf, type HqAppTask, type HqTaskProgressState } from "@t3tools/shared/hqIntake";
import type { BoardMate, PermissionFacts } from "@t3tools/shared/zeropsPermissions";
import {
  connectionMissing,
  sourceRows,
  type SourceKind,
} from "~/components/zerops/projectAutomation/projectAutomation.logic";
import {
  AppChannelView,
  AppIntakeView,
  AppSchedulesView,
  AppWebhooksView,
} from "~/components/zerops/projectAutomation/sourceForms";

import type { TaskSession } from "~/zerops/taskSession.logic";
import type { BoardFace } from "~/zerops/useBoardTasks";
import { isModeState, MergingHarness } from "./projectMergingFixtures";
import "../index.css";
import { PAGE_GROUP } from "~/components/zerops/project/pageLayout";

const params = new URLSearchParams(location.search);
const DIALOG = params.get("dialog") as SourceKind | null;
const MERGING = params.get("merging");
const STATE = params.get("state");
/** The section's width: the page's main column at the reference viewport is 871 px. */
const COLUMNS =
  params.get("width") === "871"
    ? "grid grid-cols-[minmax(0,871px)_minmax(0,1fr)] gap-10 bg-background p-8 text-foreground"
    : "grid grid-cols-[minmax(0,700px)_minmax(0,1fr)] gap-10 bg-background p-8 text-foreground";
const nothing = () => {};

const known = <T,>(held: T) => ({ state: "known", held, stale: false }) as const;
function controls(setting: unknown) {
  return {
    read: { setting, action: { kind: "idle" }, revealed: null } as TaskSourceSettingValue<never>,
    write: nothing,
    again: nothing,
  };
}

const ADMIN: AutomationControls = {
  sources: {
    onTakeFrom: nothing,
    onEdit: nothing,
    onReadAgain: nothing,
    onOpenSettings: nothing,
  },
};

/** A made-up plant shop and its four automated Mates. */
const SHOP = "fernhill/plant-shop";
const FREE = { task: null } as const;
const SOL: PoolMate = {
  projectId: "p-sol",
  name: "Sol",
  tint: "amber",
  shape: "pentagon",
  automation: FREE,
};
const PIM: PoolMate = {
  projectId: "p-pim",
  name: "Pim",
  tint: "olive",
  shape: "clover",
  automation: FREE,
};
const WREN: PoolMate = {
  projectId: "p-wren",
  name: "Wren",
  tint: "sky",
  shape: "pick",
  automation: FREE,
};
const BO: PoolMate = {
  projectId: "p-bo",
  name: "Bo",
  tint: "slate",
  shape: "squircle",
  automation: FREE,
};
const on = (mate: PoolMate, title: string, waiting = false): PoolMate => ({
  ...mate,
  automation: { task: waiting ? { title, waiting: true } : { title } },
});

const NOW = Date.now();
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();
const HOUR = 60;
const DAY = 24 * HOUR;
const by = (mate: PoolMate) => ({ projectId: mate.projectId, name: mate.name });
const task = (
  patch: Partial<HqAppTask> & Pick<HqAppTask, "id" | "title" | "state">,
): HqAppTask => ({
  label: `${SHOP}#${patch.id}`,
  url: `https://github.com/${SHOP}/issues/${patch.id}`,
  mate: null,
  requestedBy: "mara",
  createdAt: ago(3 * HOUR),
  startedAt: null,
  endedAt: null,
  spentUsd: null,
  workedMs: null,
  detail: null,
  change: null,
  pullRequest: null,
  link: `https://mate.zerops.io/env-1/conversation-${patch.id}`,
  ...patch,
});
/** A task that ended: whose, how, how long ago, its cost, and its pull request where it has one. */
const ended = (
  id: string,
  title: string,
  mate: PoolMate,
  state: HqAppTask["state"],
  minutes: number,
  spentUsd: number,
  more: Partial<HqAppTask> = {},
): HqAppTask =>
  task({
    id,
    title,
    state,
    mate: by(mate),
    // Put on the Board an hour and a half before it ended, handed to its Mate an hour before.
    createdAt: ago(minutes + 90),
    startedAt: ago(minutes + 60),
    endedAt: ago(minutes),
    spentUsd,
    ...more,
  });
const pr = (number: number) => ({
  change: { repo: "shop", number },
  pullRequest: { number, url: `https://github.com/${SHOP}/pull/${String(number)}` },
});

const SORT = ended("38", "Sort plants by light needs", PIM, "merged", 4 * HOUR, 0.31, {
  ...pr(38),
  // Its Mate's closing words, written for everyone where the task came from.
  result:
    "The shop's plant list has a **Light** filter with Low, Medium and Bright, and each plant card names its light. I checked all three on the Preview with the autumn catalogue.",
});

/**
 * Where each of the shop's merged changes stands in its production, as HQ answers it: the newest
 * waits for the next release, the rest went live with earlier ones.
 */
type FixtureRelease = "merged" | "live" | "final" | "waiting";
const STANDINGS: Readonly<Record<number, FixtureRelease>> = {
  38: "waiting",
  57: "waiting",
  36: "live",
  35: "live",
  33: "live",
  30: "live",
  29: "live",
  27: "live",
  26: "live",
  24: "live",
};
const standingOf =
  (changed: Readonly<Record<number, FixtureRelease>> = {}) =>
  (each: HqAppTask): FixtureRelease =>
    each.change === null
      ? "merged"
      : ({ ...STANDINGS, ...changed }[each.change.number] ?? "merged");
const PRICE = ended("40", "Show each plant’s price per pot size", WREN, "done", 5 * HOUR, 0.27, {
  change: { repo: "shop", number: 40 },
});
const GUIDES = ended("37", "Translate the care guides", SOL, "closed", 11 * HOUR, 0.66, {
  change: { repo: "shop", number: 37 },
});
const CATALOGUE = ended("39", "Import the autumn catalogue", SOL, "failed", DAY, 2.02, {
  detail: "The catalogue file was not in the repository.",
});
const RENAME = ended("34", "Rename the care page", PIM, "stopped", 2 * DAY, 0.04, {
  detail: "Mara stopped it.",
});
const IMAGES = ended(
  "36",
  "Fix the watering guide’s broken images",
  PIM,
  "merged",
  2 * DAY,
  0.48,
  pr(36),
);
/** Fourteen that ended: what HQ answers of a project that has worked a while. */
const FOURTEEN: ReadonlyArray<HqAppTask> = [
  SORT,
  PRICE,
  GUIDES,
  CATALOGUE,
  IMAGES,
  RENAME,
  ended("35", "Add a low-stock badge", WREN, "merged", 3 * DAY, 0.35, pr(35)),
  ended("33", "Show pot sizes in centimetres", SOL, "merged", 3 * DAY, 0.22, pr(33)),
  ended("30", "Remember the last delivery address", PIM, "merged", 5 * DAY, 0.57, pr(30)),
  ended("29", "Fix the footer links on phones", WREN, "merged", 6 * DAY, 0.19, pr(29)),
  ended("28", "Add care reminders by email", BO, "closed", 6 * DAY, 0.91, {
    change: { repo: "shop", number: 28 },
  }),
  ended("27", "Group plants by room", SOL, "merged", 8 * DAY, 0.44, pr(27)),
  ended("26", "Update the delivery prices", PIM, "merged", 9 * DAY, 0.12, pr(26)),
  ended("24", "Cache the plant photos", BO, "merged", 10 * DAY, 1.12, pr(24)),
];

const DATES = task({
  brief:
    "Show the delivery date for each item in the cart, from the supplier's lead time.\n\nIt's done when the cart lists a date under every item and the checkout summary shows the latest one.",
  id: "42",
  title: "Show delivery dates in the cart",
  state: "working",
  mate: by(SOL),
  startedAt: ago(14),
  spentUsd: 0.42,
  workedMs: 12 * 60_000,
});
const ROUNDING = task({
  id: "43",
  title: "Round the cart total the same way everywhere",
  label: "#shop-requests on Slack",
  url: null,
  state: "waiting",
  detail: "Should the cart round each line, or only the total?",
  mate: by(PIM),
  startedAt: ago(20),
  spentUsd: 1.08,
  workedMs: 10 * 60_000,
});
const SEARCH = task({
  id: "31",
  title: "Speed up the plant search",
  state: "working",
  mate: by(BO),
  startedAt: ago(40),
  spentUsd: 0.96,
  workedMs: 31 * 60_000,
});
const QUEUE: ReadonlyArray<HqAppTask> = [
  task({
    id: "44",
    title: "Add gift notes at checkout",
    state: "queued",
    position: 1,
    createdAt: ago(4),
    link: null,
  }),
  task({
    id: "45",
    title: "Weekly dependency update",
    label: "Schedule",
    url: null,
    state: "queued",
    position: 2,
    createdAt: ago(1),
    link: null,
  }),
];
/** What navigation says of the tasks the pool is on: Pim's asks the person. */
const LIVE = new Map([
  ["43", { id: "43", title: ROUNDING.title, url: null, waiting: true as const }],
]);

/** The reader: an Owner of the organization, signed in as Mara, whose own Mates are Lark and Quill. */
const ME = "u-mara";
const RHEA = "u-rhea";
const PEOPLE: Readonly<Record<string, string>> = { [ME]: "Mara", [RHEA]: "Rhea", "u-ivo": "Ivo" };
const OWN_MATES: Readonly<Record<string, BoardFace>> = {
  "p-lark": { name: "Lark", tint: "violet", shape: "gem" },
  "p-quill": { name: "Quill", tint: "coral", shape: "flower" },
  "p-moss": { name: "Moss", tint: "rose", shape: "seal" },
};
/** The Mates that open for Mara: her own two; Rhea's Moss is listed to her, never opened. */
const OPENS_FOR_ME: ReadonlySet<string> = new Set(["p-lark", "p-quill"]);
const POOL_FACES = new Map([SOL, PIM, WREN, BO].map((mate) => [mate.projectId, mate] as const));
const faceOf = (projectId: string): BoardFace | undefined =>
  OWN_MATES[projectId] ?? POOL_FACES.get(projectId);
/**
 * Whose each Mate is, for Take: Mara's two (Quill on a server that reads no task put on the Board
 * directly), Rhea's one, and the pool.
 */
const MATES: ReadonlyArray<BoardMate> = [
  { projectId: "p-lark", ownerUserId: ME, automated: false, boardProtocol: 2 },
  { projectId: "p-quill", ownerUserId: ME, automated: false, boardProtocol: 1 },
  { projectId: "p-moss", ownerUserId: RHEA, automated: false, boardProtocol: 2 },
  ...[SOL, PIM, WREN, BO].map((mate) => ({
    projectId: mate.projectId,
    ownerUserId: undefined,
    automated: true,
    boardProtocol: 2,
  })),
];
const facts = (roleCode: string): PermissionFacts => ({
  member: { userId: ME, roleCode, canCreateProjects: true },
  project: () => ({}),
});
/** Each task's verbs as the rules offer them to Mara in `roleCode`, her Mates `mates`. */
function offers(
  tasks: ReadonlyArray<HqAppTask>,
  roleCode: string,
  mates: ReadonlyArray<BoardMate> = MATES,
) {
  const byId = new Map(tasks.map((each) => [each.id, boardTaskOf(each)] as const));
  const who = facts(roleCode);
  return (taskId: string): BoardTaskOffer | undefined => {
    const board = byId.get(taskId);
    return board === undefined ? undefined : boardTaskOffer(who, board, mates);
  };
}
const VERBS: BoardVerbs = {
  offerOf: () => undefined,
  mateName: (projectId) => OWN_MATES[projectId]?.name ?? "Your Mate",
  pressOf: () => ({ kind: "idle" }),
  strandedOf: () => false,
  onOpenTaken: nothing,
  onAsk: nothing,
  onKeep: nothing,
  onStop: nothing,
  onTake: nothing,
  onRelease: nothing,
  onDone: nothing,
  onDropNeed: nothing,
  wordsOf: () => ({ kind: "reading" }),
  onWords: nothing,
  onWordsClose: nothing,
  onSaveWords: nothing,
};
function board(
  tasks: ReadonlyArray<HqAppTask>,
  spend: string,
  more: {
    readonly pressOf?: BoardVerbs["pressOf"];
    /** Where each task's words stand in its panel: read by default. */
    readonly wordsOf?: BoardVerbs["wordsOf"];
    readonly live?: BoardContext["live"];
    readonly waits?: BoardContext["waits"];
    readonly held?: BoardContext["held"];
    /** Where a merged task's change stands in production; the shop's standings by default. */
    readonly released?: (task: HqAppTask) => FixtureRelease;
    /** Mara's role in the organization: what the rules offer her. */
    readonly role?: string;
    /** The application's Mates, whose each and what its server reads: where Mara's Take opens. */
    readonly mates?: ReadonlyArray<BoardMate>;
    /** Tasks Mara took whose conversation did not open. */
    readonly stranded?: ReadonlyArray<string>;
    /** Tasks Mara took whose brief waits in her Mate's main conversation behind its turn: HQ has heard no start. */
    readonly queued?: ReadonlyArray<string>;
    /** What goes to production next, which the box's last row offers (the Board's page only). */
    readonly release?: NextReleaseInput;
    /** The people's Mates the menu draws working; none by default. */
    readonly working?: ReadonlyArray<string>;
  } = {},
): BoardView {
  return {
    ...(more.release === undefined ? {} : { release: more.release }),
    read: {
      state: "known",
      board: boardOf(
        tasks.map((each) => {
          const task =
            more.queued?.includes(each.id) === true ? { ...each, startedAt: null } : each;
          if (task.state !== "merged") return task;
          const release = (more.released ?? standingOf())(task);
          return {
            ...task,
            work: {
              key: `t:${task.id}`,
              state: release === "live" ? "live" : "merged",
              stands: {
                stage: true,
                release: release === "waiting" ? "pending" : null,
                reason: release === "final" ? "outside-production" : null,
                liveIn: null,
              },
            },
          };
        }),
        NOW,
        {
          appId: "plant-shop",
          live: more.live ?? LIVE,
          ...(more.waits === undefined ? {} : { waits: more.waits }),
          ...(more.held === undefined ? {} : { held: more.held }),
          viewerId: ME,
          personName: (userId) => PEOPLE[userId],
          mateName: (projectId) => OWN_MATES[projectId]?.name,
          takenConversation: (taskId) =>
            more.queued?.includes(taskId) === true
              ? { environmentId: "env-lark", conversationId: "c-main" }
              : undefined,
          mateOpens: (projectId) => OPENS_FOR_ME.has(projectId),
          working: (projectId) => more.working?.includes(projectId) === true,
        },
      ),
    },
    spend: `${spend} this month`,
    onReadAgain: nothing,
    onOpen: nothing,
    onOpenConversation: nothing,
    onOpenCrew: nothing,
    faceOf,
    verbs: {
      ...VERBS,
      offerOf: offers(tasks, more.role ?? "OWNER", more.mates),
      pressOf: more.pressOf ?? VERBS.pressOf,
      wordsOf: more.wordsOf ?? VERBS.wordsOf,
      strandedOf: (taskId) => more.stranded?.includes(taskId) === true,
    },
  };
}

/** Tasks people put on the Board from their conversations, and took for their own Mates. */
const putFrom = (putBy: string, mateProjectId: string, title: string) => ({
  label: "a conversation",
  url: null,
  source: {
    kind: "conversation" as const,
    putBy,
    mateProjectId,
    conversationId: `c-${mateProjectId}`,
    title,
  },
});
const GIFT_WRAP = task({
  brief:
    "Let a shopper add gift wrapping to any plant at checkout, for a flat fee of $4.\n\nIt's done when the option shows under each plant in the cart, the fee is in the order total, and the packing slip marks wrapped plants.",
  id: "50",
  title: "Offer gift wrapping at checkout",
  state: "queued",
  position: 1,
  createdAt: ago(25),
  link: null,
  ...putFrom(RHEA, "p-moss", "Offer gift wrapping at checkout"),
  taker: null,
});
const REPOT = task({
  brief: "Every plant page gets a short repotting guide: when, which pot size up, and which soil.",
  id: "51",
  title: "Add a repotting guide to every plant page",
  state: "taken",
  createdAt: ago(3 * DAY),
  link: null,
  ...putFrom(RHEA, "p-moss", "Add a repotting guide to every plant page"),
  taker: { kind: "person", userId: ME, mateProjectId: "p-lark" },
  takenAt: ago(2 * HOUR),
  startedAt: ago(2 * HOUR),
});
const STALE = task({
  id: "52",
  title: "Move the newsletter sign-up to the footer",
  state: "taken",
  createdAt: ago(9 * DAY),
  link: null,
  ...putFrom(ME, "p-quill", "Move the newsletter sign-up to the footer"),
  taker: { kind: "person", userId: RHEA, mateProjectId: "p-moss" },
  takenAt: ago(6 * DAY),
  startedAt: ago(6 * DAY),
});
const FERTILISER = task({
  brief:
    "Add a line to each plant page saying which fertiliser suits it and how often, from the care sheet.",
  id: "53",
  title: "Explain which fertiliser suits each plant",
  state: "waiting",
  mate: { projectId: "p-lark", name: "Lark" },
  startedAt: ago(30),
  spentUsd: 0.64,
  workedMs: 18 * 60_000,
  detail: "Should I name brands, or only the kind of fertiliser?",
  ...putFrom(ME, "p-lark", "Explain which fertiliser suits each plant"),
  taker: { kind: "person", userId: ME, mateProjectId: "p-lark" },
  takenAt: ago(30),
});
/** Taken into Quill, its Draft #47 open: HQ reads it under review, its move the Draft's. */
const WISHLIST = task({
  id: "54",
  title: "Let people keep a wishlist",
  state: "review",
  createdAt: ago(4 * DAY),
  link: null,
  ...putFrom(ME, "p-quill", "Let people keep a wishlist"),
  taker: { kind: "person", userId: ME, mateProjectId: "p-quill" },
  takenAt: ago(DAY),
  startedAt: ago(DAY),
  changes: [{ repo: "shop", number: 47 }],
});
/** Tasks people put on the Board itself (New task): who put them, and no conversation behind. */
const putOnBoard = (putBy: string, title: string) => ({
  label: "the Board",
  url: null,
  requestedBy: null,
  source: { kind: "board" as const, putBy, title },
});
const LABELS = task({
  id: "60",
  title: "Print care labels for every pot",
  state: "queued",
  position: 1,
  createdAt: ago(6),
  link: null,
  ...putOnBoard(RHEA, "Print care labels for every pot"),
  taker: null,
});
const PICKUP = task({
  brief:
    "Let a shopper choose pick-up at the greenhouse at checkout, with no delivery fee.\n\nIt's done when the choice shows under the delivery options, the order confirmation names the greenhouse's address and opening hours, and the order export marks pick-up orders.",
  id: "61",
  title: "Let people pick their order up at the greenhouse",
  state: "waiting",
  mate: by(SOL),
  startedAt: ago(26),
  spentUsd: 0.38,
  workedMs: 9 * 60_000,
  detail: "Should pick-up orders be paid at checkout, or at the greenhouse?",
  history: [
    {
      kind: "asked",
      at: ago(20),
      question:
        "The greenhouse has two addresses in the shop's settings, the old one on Mill Lane and the new one on the ring road: which one should the confirmation name?",
    },
    { kind: "answered", at: ago(18) },
    {
      kind: "asked",
      at: ago(4),
      question: "Should pick-up orders be paid at checkout, or at the greenhouse?",
    },
  ],
  ...putOnBoard(ME, "Let people pick their order up at the greenhouse"),
  taker: { kind: "pool", mateProjectId: SOL.projectId },
});
const RETURNS = task({
  id: "62",
  title: "Explain the returns policy on the checkout page",
  state: "taken",
  createdAt: ago(2 * DAY),
  link: null,
  ...putOnBoard(ME, "Explain the returns policy on the checkout page"),
  taker: { kind: "person", userId: RHEA, mateProjectId: "p-moss" },
  takenAt: ago(5 * HOUR),
  startedAt: ago(5 * HOUR),
});
/** Care labels with the brief Rhea wrote. */
const LABELS_BRIEFED: HqAppTask = {
  ...LABELS,
  brief:
    "Print one label per pot with the plant's name.\n\nIt's done when the packing slip prints the labels.",
};
/** Care labels as an edit left them: new words, and who edited it in its history. */
const LABELS_EDITED: HqAppTask = {
  ...LABELS,
  title: "Print a care label for every pot, with its watering",
  brief:
    "Print one label per pot with the plant's name, its light and how often to water it.\n\nIt's done when the packing slip prints the labels for every order.",
  source: {
    kind: "board",
    putBy: RHEA,
    title: "Print a care label for every pot, with its watering",
  },
  history: [{ kind: "edited", at: ago(1), by: ME }],
};
/** A Board holding tasks put on it directly beside one put from a conversation. */
const DIRECT_TASKS: ReadonlyArray<HqAppTask> = [
  LABELS,
  { ...GIFT_WRAP, position: 2 },
  RETURNS,
  PICKUP,
  PRICE,
];
const DIRECT_LIVE = new Map([
  ["61", { id: "61", title: PICKUP.title, url: null, waiting: true as const }],
]);
const DIRECT_WAITS = {
  asksYou: [
    {
      appId: "plant-shop",
      appName: "Plant Shop",
      taskId: PICKUP.id,
      title: PICKUP.title,
      at: ago(4),
    },
  ],
  heldBroken: [],
};

/** The whole Board: a task in every lane, put from conversations and taken by people. */
const BOARD_TASKS: ReadonlyArray<HqAppTask> = [
  GIFT_WRAP,
  ...QUEUE.map((each) => ({ ...each, position: (each.position ?? 0) + 1 })),
  REPOT,
  STALE,
  DATES,
  FERTILISER,
  ROUNDING,
  WISHLIST,
  PRICE,
  SORT,
  CATALOGUE,
  GUIDES,
];
/**
 * The whole Board with a crew on each task a person took, both at `state`: Mara's Lark on the
 * repotting guide, 3 of its 17 pieces done, and Rhea's Moss on the newsletter sign-up, 5 of 9.
 */
const withCrews = (state: HqTaskProgressState): ReadonlyArray<HqAppTask> =>
  BOARD_TASKS.map((each) =>
    each.id === REPOT.id
      ? { ...each, progress: { state, done: 3, total: 17, at: ago(4) } }
      : each.id === STALE.id
        ? { ...each, progress: { state, done: 5, total: 9, at: ago(40) } }
        : each,
  );
const BOARD_LIVE = new Map([
  ...LIVE,
  ["53", { id: "53", title: FERTILISER.title, url: null, waiting: true as const }],
]);

/**
 * A plan Mara put from Lark's chat, in the order it goes: gift cards modelled first (at work), then
 * sold and emailed (each held on what comes before); beside it a task whose need broke (the card
 * balances it needed were stopped) and one whose need was met (queued since its need merged).
 */
const CARDS = task({
  brief: "Store gift cards with a code, an amount and a balance.",
  id: "60",
  title: "Model gift cards in the database",
  state: "working",
  mate: by(SOL),
  startedAt: ago(25),
  spentUsd: 0.31,
  workedMs: 9 * 60_000,
  ...putFrom(ME, "p-lark", "Model gift cards in the database"),
  taker: { kind: "pool", mateProjectId: SOL.projectId },
});
const SELL = task({
  id: "61",
  title: "Sell gift cards at checkout",
  state: "held",
  createdAt: ago(30),
  link: null,
  ...putFrom(ME, "p-lark", "Sell gift cards at checkout"),
  taker: null,
  needs: [{ taskId: CARDS.id, state: "waiting" }],
});
const EMAIL = task({
  brief: "Email each gift card to the address the buyer gives, with the card's code and amount.",
  id: "62",
  title: "Email each gift card to its recipient",
  state: "held",
  createdAt: ago(30),
  link: null,
  ...putFrom(ME, "p-lark", "Email each gift card to its recipient"),
  taker: null,
  needs: [
    { taskId: CARDS.id, state: "waiting" },
    { taskId: SELL.id, state: "waiting" },
  ],
});
const BALANCES = ended("58", "Store each card's balance", BO, "stopped", 2 * HOUR, 0.27, {});
const REDEEM = task({
  brief: "Let a shopper pay with a gift card's code at checkout, down to its balance.",
  id: "63",
  title: "Redeem a gift card at checkout",
  state: "held",
  createdAt: ago(3 * HOUR),
  link: null,
  ...putFrom(ME, "p-quill", "Redeem a gift card at checkout"),
  taker: null,
  needs: [{ taskId: BALANCES.id, state: "broken" }],
});
const TAGS = ended("57", "Tag plants by light they need", WREN, "merged", HOUR, 0.4, pr(57));
const FILTER = task({
  id: "64",
  title: "Filter plants by light",
  state: "queued",
  position: 1,
  createdAt: ago(2 * HOUR),
  link: null,
  ...putFrom(RHEA, "p-moss", "Filter plants by light"),
  taker: null,
  needs: [{ taskId: TAGS.id, state: "met" }],
});
/** The Board with needs: held, broken and ready, the tasks they wait on among them. */
const NEEDS_TASKS: ReadonlyArray<HqAppTask> = [FILTER, SELL, EMAIL, CARDS, REDEEM, TAGS, BALANCES];

const SCHEDULE = {
  id: "s1",
  name: "Weekly dependency update",
  brief: "Update the dependencies, check the build, and open a change.",
  rule: { every: "week" as const, day: 1, at: "09:00", timeZone: "Europe/Prague" },
  nextAt: "2026-10-19T07:00:00.000Z",
};
const NO_SOURCES = { rows: [], reading: false, withheld: false } as const;
const SOURCES = (waiting: number) =>
  sourceRows({
    intake: { repo: SHOP, label: "mate", waiting },
    slack: known({ channel: { appId: "plant-shop", channelId: "C042", channel: "shop-requests" } }),
    discord: known({ channel: null }),
    webhooks: known([]),
    schedules: known([]),
    slackConnected: true,
    discordConnected: true,
  });
/** Seven sources, Discord not connected to the organization. */
const SEVEN = sourceRows({
  intake: { repo: SHOP, label: "mate", waiting: 1 },
  slack: known({ channel: { appId: "plant-shop", channelId: "C042", channel: "shop-requests" } }),
  discord: known({ channel: { appId: "plant-shop", channelId: "D7", channel: "greenhouse" } }),
  webhooks: known([{ id: "w1" }, { id: "w2" }]),
  schedules: known([
    SCHEDULE,
    {
      ...SCHEDULE,
      id: "s2",
      name: "Check for broken links",
      rule: { every: "day" as const, at: "06:30", timeZone: "Europe/Prague" },
    },
    {
      ...SCHEDULE,
      id: "s3",
      name: "Tidy the plant photos",
      rule: { every: "week" as const, day: 5, at: "16:00", timeZone: "Europe/Prague" },
    },
  ]),
  slackConnected: true,
  discordConnected: false,
});
const DISCONNECTED = sourceRows({
  intake: null,
  slack: known({ channel: { appId: "plant-shop", channelId: "C042", channel: "shop-requests" } }),
  discord: known({ channel: null }),
  webhooks: known([]),
  schedules: { state: "failed", words: "HQ is not answering right now." },
  slackConnected: false,
  discordConnected: false,
});

const BUSY_POOL = [on(SOL, DATES.title), on(PIM, ROUNDING.title, true)];

/** The next release as the Board's page reads it (`useReleaseOffer`, `readyOfFlow`). */
const offer = (patch: Partial<ReleaseOffer>): ReleaseOffer => ({
  offered: true,
  releasing: false,
  tag: "v0.4.2",
  reason: undefined,
  onReview: nothing,
  ...patch,
});
const READY: CardReady = {
  count: 3,
  atLeast: false,
  stage: "Stage",
  from: "v0.4.1",
  failed: false,
};
const RELEASE_READY: NextReleaseInput = { release: offer({}), ready: READY, onStage: true };
const RELEASE_GOING: NextReleaseInput = {
  release: offer({ offered: false, releasing: true, inFlight: "v0.4.2" }),
  ready: READY,
};
const BUSY_TASKS = [...QUEUE, DATES, ROUNDING, SORT, IMAGES, GUIDES];
const working = (...mates: ReadonlyArray<PoolMate>) => {
  const ids = new Set(mates.map((mate) => mate.projectId));
  return (projectId: string) => ids.has(projectId);
};

// ---------------------------------------------------------------------------
// A task brief's pictures as the harness's HQ hands them over, and a New task's pictures as a
// person pastes them: drawn here, never fetched. A brief's picture is read after a moment; one
// whose id names no drawing fails as a picture HQ no longer has does.
// ---------------------------------------------------------------------------

/** The harness's application, as HQ names one: a lowercase UUID. */
const HARNESS_APP = "5e0c2a71-8b3d-4f6e-9a12-7c4d8e9f0a1b";
const CART = "0d9e8f7a-6b5c-4d3e-8f2a-1b0c9d8e7f6a";
const SLIP = "7a6b5c4d-3e2f-4a1b-9c8d-7e6f5a4b3c2d";
/** A picture HQ no longer has: its read fails. */
const GONE = "e1d2c3b4-a5f6-4e7d-8c9b-0a1f2e3d4c5b";

/** A shop's cart on a desk, 1280 × 800, gift wrapping offered under each plant. */
function cart(): string {
  const line = (y: number, name: string, price: string) =>
    `<g transform="translate(64 ${String(y)})"><rect width="1152" height="150" rx="16" fill="#ffffff" stroke="#e4e4e7"/>` +
    `<rect x="24" y="24" width="102" height="102" rx="12" fill="#bbf7d0"/>` +
    `<text x="156" y="62" font-family="system-ui, sans-serif" font-size="28" font-weight="600" fill="#18181b">${name}</text>` +
    `<rect x="156" y="88" width="26" height="26" rx="6" fill="none" stroke="#16a34a" stroke-width="3"/>` +
    `<text x="196" y="110" font-family="system-ui, sans-serif" font-size="22" fill="#52525b">Gift wrap it, $4</text>` +
    `<text x="1000" y="86" font-family="system-ui, sans-serif" font-size="30" font-weight="600" fill="#18181b">${price}</text></g>`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="800" viewBox="0 0 1280 800">` +
    `<rect width="1280" height="800" fill="#f4f4f5"/>` +
    `<rect width="1280" height="80" fill="#14532d"/>` +
    `<text x="64" y="52" font-family="system-ui, sans-serif" font-size="28" font-weight="600" fill="#f0fdf4">Plant shop · Cart</text>` +
    line(130, "Monstera, 30 cm", "$38") +
    line(310, "Snake plant, 20 cm", "$24") +
    `<rect x="64" y="510" width="1152" height="220" rx="16" fill="#ffffff" stroke="#e4e4e7"/>` +
    `<text x="96" y="580" font-family="system-ui, sans-serif" font-size="26" fill="#52525b">Gift wrapping</text>` +
    `<text x="1000" y="580" font-family="system-ui, sans-serif" font-size="26" fill="#18181b">$4</text>` +
    `<text x="96" y="660" font-family="system-ui, sans-serif" font-size="32" font-weight="600" fill="#18181b">Total</text>` +
    `<text x="980" y="660" font-family="system-ui, sans-serif" font-size="32" font-weight="600" fill="#18181b">$66</text>` +
    `</svg>`
  );
}

/** The packing slip, 600 × 840: a picture far taller than its thumbnail's box. */
function slip(): string {
  const row = (y: number, name: string, wrapped: boolean) =>
    `<text x="48" y="${String(y)}" font-family="ui-monospace, monospace" font-size="22" fill="#18181b">${name}</text>` +
    (wrapped
      ? `<rect x="420" y="${String(y - 24)}" width="132" height="34" rx="6" fill="#fde68a"/><text x="436" y="${String(y)}" font-family="system-ui, sans-serif" font-size="20" font-weight="600" fill="#78350f">WRAPPED</text>`
      : "");
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="840" viewBox="0 0 600 840">` +
    `<rect width="600" height="840" fill="#fffbeb"/>` +
    `<text x="48" y="88" font-family="system-ui, sans-serif" font-size="34" font-weight="700" fill="#18181b">Packing slip</text>` +
    `<line x1="48" y1="120" x2="552" y2="120" stroke="#d6d3d1" stroke-width="2"/>` +
    row(190, "1 × Monstera", true) +
    row(250, "1 × Snake plant", false) +
    row(310, "2 × Fern", true) +
    `</svg>`
  );
}

const DRAWN = new Map([
  [CART, cart()],
  [SLIP, slip()],
]);

/** A brief that names the cart and the slip where its words point at them, and one picture gone. */
const BRIEF_WITH_PICTURES = [
  "Let a shopper add gift wrapping to any plant at checkout, for a flat fee of $4. The cart should read like this:",
  "",
  taskPictureMarkdown(1, taskPicturePath(HARNESS_APP, CART)),
  "",
  "and the packing slip marks each wrapped plant:",
  "",
  taskPictureMarkdown(2, taskPicturePath(HARNESS_APP, SLIP)),
  "",
  "The old mock-up of the fee line, for reference:",
  "",
  taskPictureMarkdown(3, taskPicturePath(HARNESS_APP, GONE)),
].join("\n");

/**
 * The harness's account as a brief's pictures read it: HQ's answer after `after` ms, a drawing,
 * or a failure for a picture it does not hold.
 */
function BriefPicturesAccount({
  after = 600,
  children,
}: {
  readonly after?: number;
  readonly children: ReactNode;
}) {
  const [{ registry, account }] = useState(() => {
    const registry = AtomRegistry.make();
    const store = makeAccountStore(registry);
    const account = {
      data: store.data,
      orgId: "harness",
      demandDetail: ({ ownerId }: { readonly family: string; readonly ownerId: string }) => {
        const link = pictureLink(ownerId);
        if (link === null) return () => {};
        const key = { orgId: "harness", link };
        const id = pictureId(key);
        const drawing = DRAWN.get(link.id);
        const timer = window.setTimeout(() => {
          const scope = pictureScope(key);
          if (drawing === undefined)
            store.dispatch({
              kind: "stream",
              key: scope,
              now: 0,
              event: {
                kind: "fault",
                jitter: 0,
                fault: { outcome: "definitive-refusal", message: "That picture is gone." },
              },
            });
          else
            store.dispatch({
              kind: "baseline-commit",
              scope,
              generation: 0,
              via: "hq-stream",
              members: [id],
              rows: [
                {
                  family: "hqPicture",
                  id,
                  value: new Blob([drawing], { type: "image/svg+xml" }),
                  revision: { kind: "hq", incarnation: id, revision: 0 },
                },
              ],
            });
        }, after);
        return () => window.clearTimeout(timer);
      },
    } as unknown as AccountData;
    return { registry, account };
  });
  return (
    <RegistryContext value={registry}>
      <AccountDataContext value={account}>{children}</AccountDataContext>
    </RegistryContext>
  );
}

/** A drawing as a file a person pastes. */
const pasted = async (drawing: string, name: string, width: number, height: number) => {
  const image = new Image(width, height);
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(drawing)}`;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")?.drawImage(image, 0, 0, width, height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  return new File([blob ?? new Blob()], name, { type: "image/png" });
};

/**
 * A New task's draft `draft` holding the cart and the slip where `brief`'s two picture places
 * stand, as two pastes leave it; the dialog fits them as the composer does.
 */
function usePastedPictures(draft: DraftId, brief: string, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    let current = true;
    void (async () => {
      const files = [
        await pasted(cart(), "cart.png", 1280, 800),
        await pasted(slip(), "packing-slip.png", 600, 840),
      ];
      if (!current) return;
      const store = useComposerDraftStore.getState();
      store.clearComposerContent(draft);
      files.forEach((file, index) => {
        store.insertImage(
          draft,
          brief,
          {
            type: "image",
            id: randomUUID(),
            name: file.name,
            mimeType: file.type,
            sizeBytes: file.size,
            previewUrl: URL.createObjectURL(file),
            file,
          },
          index,
        );
      });
    })();
    return () => {
      current = false;
    };
  }, [brief, draft, enabled]);
}

/** A brief's words with two picture places, as the composer holds them once two are pasted. */
const PASTED_BRIEF = [
  "Let a shopper add gift wrapping to any plant at checkout, for a flat fee of $4. The cart should read like this:",
  INLINE_PICTURE_PLACEHOLDER,
  "and the packing slip marks each wrapped plant:",
  INLINE_PICTURE_PLACEHOLDER,
  "It's done when the fee is in the order total.",
].join("\n");

/**
 * The section's states, by the name `?state=` draws one alone under: the six the design board
 * draws first, then what a read, a press and a refusal make of it.
 */
const STATES: ReadonlyArray<{
  readonly id: string;
  readonly title: string;
  readonly view: ReactNode;
}> = [
  {
    id: "new-task",
    title: "An empty Board: New task in its head, no automated Mate, then where tasks come from",
    view: (
      <Automation admin={ADMIN} board={board([], "$0.00 of $50")} pool={[]} sources={SOURCES(0)} />
    ),
  },
  ...(
    [
      "open",
      "writing",
      "too-long",
      "putting",
      "refused",
      "pictures",
      "pictures-too-long",
      "picture-refused",
    ] as const
  ).map((state) => ({
    id: `new-task-${state}`,
    title: {
      open: "New task pressed: a composer for the task, its title over its brief, over the Board",
      writing:
        "New task written: a long brief in markdown, the editor grown and scrolling in itself",
      "too-long": "New task too long: the brief past what HQ keeps, said in the footer, Put held",
      putting: "New task put: HQ asked, the dialog held until the Board holds the task",
      refused: "New task refused: said in place, the draft kept",
      pictures: "New task with two pictures pasted where its words point at them",
      "pictures-too-long":
        "New task too long with its pictures: what each picture takes of the brief is said",
      "picture-refused": "New task whose second picture was not kept: said in place, nothing put",
    }[state],
    view: <NewTask state={state} />,
  })),
  {
    id: "board",
    title: "The Board: put from conversations, taken by people, every lane (Mara, an Owner, reads)",
    view: (
      <Automation
        admin={ADMIN}
        board={board(BOARD_TASKS, "$9.12 of $50", { live: BOARD_LIVE })}
        sources={SOURCES(2)}
      />
    ),
  },
  ...(
    [
      [
        "board-release",
        "The next release waiting: the last row of the box, Review release; its tasks stand under Merged below",
        RELEASE_READY,
      ],
      [
        "board-release-going",
        "The release on its way: the box row says which version goes live, See progress",
        RELEASE_GOING,
      ],
      [
        "board-release-none",
        "Every change of main live: no release waits, so the box holds the questions alone",
        undefined,
      ],
    ] as const
  ).map(([id, title, release]) => ({
    id,
    title,
    view: (
      <Automation
        admin={ADMIN}
        board={board(BOARD_TASKS, "$9.12 of $50", {
          live: BOARD_LIVE,
          ...(release === undefined ? {} : { release }),
        })}
        sources={SOURCES(2)}
      />
    ),
  })),
  {
    id: "board-live",
    title:
      "Live: the tasks whose change runs in production, this week's first and the earlier ones asked for; Merged above it, Done below",
    view: (
      <Automation
        admin={ADMIN}
        board={board([...FOURTEEN, TAGS], "$9.12 of $50")}
        sources={SOURCES(2)}
      />
    ),
  },
  {
    id: "board-live-moving",
    title:
      "A release goes live: every two and a half seconds the newest merged task moves from Merged to Live and back",
    view: <ReleaseGoesLive />,
  },
  {
    id: "board-merged-unknown",
    title:
      "A merge whose production says nothing more (a release from before HQ kept history): it stands under Merged, never Live",
    view: (
      <Automation
        admin={ADMIN}
        board={board(FOURTEEN, "$9.12 of $50", { released: standingOf({ 36: "merged" }) })}
        sources={SOURCES(2)}
      />
    ),
  },
  {
    id: "board-merged-outside",
    title:
      "Production deployed outside Mate, or none yet: the flow ends at merge, so merged tasks stand under Merged, the last lane; no Live",
    view: (
      <Automation
        admin={ADMIN}
        board={board(FOURTEEN, "$9.12 of $50", { released: () => "final" })}
        sources={SOURCES(2)}
      />
    ),
  },
  {
    id: "board-direct",
    title:
      "Tasks put on the Board itself: by whom, no way back; Take only into Lark, whose server reads them",
    view: (
      <Automation
        admin={ADMIN}
        board={board(DIRECT_TASKS, "$4.20 of $50", { live: DIRECT_LIVE, waits: DIRECT_WAITS })}
        sources={SOURCES(0)}
      />
    ),
  },
  {
    id: "board-needs",
    title:
      "Needs: a plan's tasks held on the one at work, one whose need broke, one queued once its need merged",
    view: (
      <Automation
        admin={ADMIN}
        board={board(NEEDS_TASKS, "$9.12 of $50", { live: new Map() })}
        sources={SOURCES(1)}
      />
    ),
  },
  {
    id: "board-answer",
    title: "A direct put waiting on you: its question and your answer in its row",
    view: (
      <Automation
        admin={ADMIN}
        board={board([LABELS, PICKUP], "$4.20 of $50", { live: DIRECT_LIVE, waits: DIRECT_WAITS })}
        sources={SOURCES(0)}
      />
    ),
  },
  {
    id: "board-needs-member",
    title:
      "Needs as a member reads them who put none of them: no Drop the need, no Take on a held task",
    view: (
      <Automation
        board={board(
          NEEDS_TASKS.map((each) =>
            each.source?.kind === "conversation"
              ? { ...each, source: { ...each.source, putBy: RHEA } }
              : each,
          ),
          "$9.12 of $50",
          {
            live: new Map(),
            role: "BASIC_USER",
            mates: MATES.filter((mate) => mate.projectId !== "p-quill"),
          },
        )}
        sources={{ rows: SOURCES(1).rows.slice(0, 1), reading: false, withheld: true }}
      />
    ),
  },
  {
    id: "board-member",
    title: "The Board as a member reads it: Take into her one Mate, Stop only on her own",
    view: (
      <Automation
        board={board(BOARD_TASKS, "$9.12 of $50", {
          live: BOARD_LIVE,
          role: "BASIC_USER",
          mates: MATES.filter((mate) => mate.projectId !== "p-quill"),
        })}
        sources={{ rows: SOURCES(2).rows.slice(0, 1), reading: false, withheld: true }}
      />
    ),
  },
  {
    id: "board-presses",
    title: "Presses: a Take under way, a Take whose conversation did not open, a Stop asking",
    view: (
      <Automation
        admin={ADMIN}
        board={board(BOARD_TASKS, "$9.12 of $50", {
          live: BOARD_LIVE,
          pressOf: (id) =>
            id === GIFT_WRAP.id
              ? { kind: "working", words: "Taking it…" }
              : id === REPOT.id
                ? { kind: "refused", words: STRANDED_TAKE_WORDS }
                : id === STALE.id
                  ? { kind: "asking" }
                  : { kind: "idle" },
          stranded: [REPOT.id],
        })}
        sources={SOURCES(2)}
      />
    ),
  },
  {
    id: "board-no-pool",
    title: "A Board with no automated Mates: people put and take its tasks",
    view: (
      <Automation
        board={board([GIFT_WRAP, REPOT, STALE, WISHLIST], "$0.00 of $50", {
          live: new Map(),
          role: "BASIC_USER",
        })}
        pool={[]}
        sources={NO_SOURCES}
      />
    ),
  },
  {
    id: "idle",
    title: "Idle: nothing queued, a few finished",
    view: (
      <Automation
        admin={ADMIN}
        board={board([SORT, IMAGES, GUIDES], "$6.44 of $50")}
        sources={SOURCES(0)}
      />
    ),
  },
  {
    id: "busy",
    title: "At work: one Mate working, one asking, two tasks queued",
    view: (
      <Automation admin={ADMIN} board={board(BUSY_TASKS, "$7.94 of $50")} sources={SOURCES(1)} />
    ),
  },
  {
    id: "failed",
    title: "A failure: one task failed, one was stopped, one has an open change",
    view: (
      <Automation
        admin={ADMIN}
        board={board([SORT, CATALOGUE, PRICE, RENAME, GUIDES], "$9.74 of $50")}
        sources={SOURCES(0)}
      />
    ),
  },
  {
    id: "long",
    title: "A long list: fourteen finished, five shown until the rest are opened",
    view: (
      <Automation
        admin={ADMIN}
        board={board([SEARCH, ...FOURTEEN], "$21.40 of $50")}
        sources={SOURCES(0)}
      />
    ),
  },
  {
    id: "first",
    title: "First run: no tasks or sources yet",
    view: <Automation admin={ADMIN} board={board([], "$0.00 of $50")} sources={NO_SOURCES} />,
  },
  {
    id: "sources",
    title: "Several sources: seven, one not connected",
    view: (
      <Automation admin={ADMIN} board={board([SORT, IMAGES], "$6.44 of $50")} sources={SEVEN} />
    ),
  },
  {
    id: "asking",
    title: "Stop pressed: it asks in the row",
    view: (
      <Automation
        admin={ADMIN}
        board={board(BUSY_TASKS, "$7.94 of $50", {
          pressOf: (id) => (id === DATES.id ? { kind: "asking" } : { kind: "idle" }),
        })}
        sources={SOURCES(1)}
      />
    ),
  },
  {
    id: "stopping",
    title: "A task stopping, a queued task's Stop refused",
    view: (
      <Automation
        admin={ADMIN}
        board={board(
          BUSY_TASKS.map((each) => (each === DATES ? { ...each, state: "stopping" } : each)),
          "$7.94 of $50",
          {
            pressOf: (id) =>
              id === "44"
                ? { kind: "refused", words: "Only an Owner or Admin can stop a task." }
                : { kind: "idle" },
          },
        )}
        sources={SOURCES(1)}
      />
    ),
  },
  {
    id: "reading",
    title: "The board while it reads",
    view: (
      <Automation
        admin={ADMIN}
        board={{
          ...board([], "$7.94 of $50"),
          read: {
            state: "reading",
            predicted: {
              notStarted: 2,
              making: 2,
              box: 1,
              checked: 0,
              merged: 1,
              live: 2,
              ended: 3,
            },
          },
        }}
        sources={SOURCES(1)}
      />
    ),
  },
  {
    id: "unread",
    title: "The board's read failed",
    view: (
      <Automation
        admin={ADMIN}
        board={{
          ...board([], "$7.94 of $50"),
          read: {
            state: "failed",
            words: "Couldn’t read its tasks: HQ is not answering right now.",
          },
        }}
        sources={SOURCES(0)}
      />
    ),
  },
  {
    id: "empty",
    title: "Nothing set up yet",
    view: <Automation admin={ADMIN} sources={NO_SOURCES} />,
  },
  {
    id: "disconnected",
    title: "Slack not connected, a source's read failed",
    view: <Automation admin={ADMIN} sources={DISCONNECTED} />,
  },
  {
    id: "sources-reading",
    title: "Its sources still read",
    view: <Automation admin={ADMIN} sources={{ rows: [], reading: true, withheld: false }} />,
  },
  {
    id: "member",
    title: "A member reads it",
    view: (
      <Automation
        board={board(BUSY_TASKS, "$7.94 of $50", {
          role: "BASIC_USER",
          mates: MATES.filter((mate) => mate.ownerUserId !== ME),
        })}
        sources={{ rows: SOURCES(1).rows.slice(0, 1), reading: false, withheld: true }}
      />
    ),
  },
];

/** The newest merged task going live with a release, and back, so its row's move can be watched. */
function ReleaseGoesLive() {
  const [live, setLive] = useState(false);
  useEffect(() => {
    const timer = setInterval(() => {
      setLive((was) => !was);
    }, 2500);
    return () => {
      clearInterval(timer);
    };
  }, []);
  return (
    <Automation
      admin={ADMIN}
      board={board(FOURTEEN, "$9.12 of $50", {
        released: standingOf({ 38: live ? "live" : "waiting" }),
      })}
      sources={SOURCES(2)}
    />
  );
}

/**
 * The Board's page live: every two seconds Rhea's gift wrapping moves on — taken by Sol, then
 * merged, then back in the queue — so its row's slide, a lane's arrival and the flash can be
 * watched.
 */
function LiveBoardPage() {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => {
      setStep((at) => (at + 1) % 3);
    }, 2000);
    return () => {
      clearInterval(timer);
    };
  }, []);
  const moved: HqAppTask =
    step === 0
      ? GIFT_WRAP
      : step === 1
        ? {
            ...(({ position: _place, ...rest }) => rest)(GIFT_WRAP),
            state: "working",
            mate: by(SOL),
            taker: { kind: "pool", mateProjectId: SOL.projectId },
            startedAt: ago(1),
            spentUsd: 0.02,
            workedMs: 60_000,
          }
        : {
            ...GIFT_WRAP,
            state: "merged",
            mate: by(SOL),
            endedAt: ago(0),
            spentUsd: 0.36,
            ...pr(51),
          };
  return (
    <BoardPageAt
      admin={ADMIN}
      open={null}
      view={board(
        BOARD_TASKS.map((each) => (each.id === GIFT_WRAP.id ? moved : each)),
        "$9.12 of $50",
        { live: BOARD_LIVE },
      )}
    />
  );
}

/** One of the shop's open changes that asks Mara, as the Board's box reads it. */
const waitingChange = (
  number: number,
  title: string,
  mateProjectId: string,
  who: string,
  place: NonNullable<ChangeStatus["place"]>,
  phase: Exclude<BoardChangeRow["lane"], "unknown">,
  short: string,
  move: string | undefined,
  stuck = false,
): BoardChangeRow => ({
  pull: {
    repository: "shop",
    number,
    title,
    kind: "code",
    mateProjectId,
    url: undefined,
    merged: false,
    mergedAt: undefined,
    headSha: undefined,
    baseBranch: "main",
    line: `shop #${String(number)}`,
    updatedAt: ago(40),
  },
  holder: { kind: "person", userId: ME, name: "you" },
  endsMerged: false,
  who,
  numberLabel: `#${String(number)}`,
  lane: phase,
  taskId: null,
  status: {
    place,
    kind: stuck ? "stuck" : "asks",
    short,
    sentence: `${title} · ${WORK_STATE_WORDS[phase]} · ${short}`,
  },
  next: undefined,
  asks: true,
  button: "Review",
  act: askAct({
    kind: "change",
    change: {
      press: place === "preview" && !stuck ? "Merge" : place === "draft" ? "Accept" : "Review",
    },
  }),
  stuck,
  ...(move === undefined ? {} : { move }),
});
/** Three of the shop's changes that ask Mara, the Board's box and their own lanes: a merge, a conflict, a Draft. */
const WAITING_CHANGES: BoardChangesView = {
  sections: {
    rows: [
      waitingChange(
        47,
        WISHLIST.title,
        "p-quill",
        "You",
        "preview",
        "checked",
        "ready to merge",
        "Merge it",
      ),
      waitingChange(
        56,
        "Fix the search on phones",
        SOL.projectId,
        "Sol",
        "preview",
        "checked",
        "conflicts with main",
        undefined,
        true,
      ),
      waitingChange(
        59,
        "Show care tips on each plant",
        "p-lark",
        "You",
        "draft",
        "making",
        "ready",
        "Accept it",
      ),
    ],
  },
  mateOf: (projectId) => {
    const face = faceOf(projectId);
    return face === undefined ? undefined : { name: face.name, tint: face.tint, shape: face.shape };
  },
  onOpenChange: nothing,
  onReviewAll: nothing,
};

/** One change waiting for the reader, the first of `WAITING_CHANGES`, beside the Mates' questions. */
const ONE_WAITING_CHANGE: BoardChangesView = {
  ...WAITING_CHANGES,
  sections: { rows: WAITING_CHANGES.sections.rows.slice(0, 1) },
};

/**
 * A busy application's Board in one grammar, every lane at once: a task and the Draft it made (HQ's
 * link, the task's change) as one row in Working on, Checked (one that conflicts with main), Merged and Live; Drafts no task
 * carries; a task Lark answered without code, waiting on Mara's Mark done; no-code tasks in Done;
 * queued and held tasks in Not started.
 */
const grammarChange = (input: {
  readonly number: number;
  readonly title: string;
  readonly mate: string;
  readonly who: string;
  readonly phase: Exclude<BoardChangeRow["lane"], "unknown">;
  readonly kind?: ChangeStatus["kind"];
  readonly short: string;
  readonly holder: BoardChangeRow["holder"];
  readonly press?: string;
  readonly stuck?: boolean;
  readonly next?: string;
  readonly minutes: number;
  readonly endsMerged?: boolean;
}): BoardChangeRow => {
  const merged = input.phase === "merged" || input.phase === "live";
  return {
    pull: {
      repository: "shop",
      number: input.number,
      title: input.title,
      kind: "code",
      mateProjectId: input.mate,
      url: undefined,
      merged,
      mergedAt: merged ? ago(input.minutes) : undefined,
      headSha: undefined,
      baseBranch: "main",
      line: `shop #${String(input.number)}`,
      updatedAt: ago(input.minutes),
    },
    holder: input.holder,
    endsMerged: input.endsMerged ?? false,
    who: input.who,
    numberLabel: `#${String(input.number)}`,
    lane: input.phase,
    taskId: null,
    status: {
      place: input.phase === "checked" ? "preview" : merged ? "stage" : "draft",
      kind: input.kind ?? (input.press === undefined ? "open" : "asks"),
      short: input.short,
      sentence: `${input.title} · ${WORK_STATE_WORDS[input.phase]} · ${input.short}`,
    },
    next: input.next,
    asks: input.press !== undefined,
    button: input.press === undefined ? undefined : "Review",
    ...(input.press === undefined
      ? {}
      : { act: askAct({ kind: "change", change: { press: input.press } }) }),
    stuck: input.stuck === true,
  };
};
const mine = { kind: "person", userId: ME, name: "you" } as const;
const takenByMe = (mateProjectId: string, minutes: number) => ({
  taker: { kind: "person" as const, userId: ME, mateProjectId },
  takenAt: ago(minutes),
  startedAt: ago(minutes),
  link: null,
});
/** A task Mara took into Lark after the repotting guide: what Lark works on while it works. */
const CARE_REMINDER = task({
  brief: "E-mail a plant's owner when it is due for watering, from its care sheet.",
  id: "57",
  title: "Send a reminder when a plant needs water",
  state: "taken",
  createdAt: ago(DAY),
  ...putFrom(ME, "p-lark", "Send a reminder when a plant needs water"),
  ...takenByMe("p-lark", 20),
});
/** Mara's repotting guide in Lark, Rhea's newsletter task in Moss, a queued task and the pool's. */
const ANSWERED_TASKS: ReadonlyArray<HqAppTask> = [GIFT_WRAP, REPOT, STALE, DATES, WISHLIST];
const GRAMMAR_TASKS: ReadonlyArray<HqAppTask> = [
  task({
    id: "g1",
    title: "Show care tips on each plant",
    state: "review",
    ...putFrom(ME, "p-lark", "Show care tips on each plant"),
    ...takenByMe("p-lark", 3 * HOUR),
    change: { repo: "shop", number: 21 },
  }),
  task({
    id: "g2",
    title: "Show delivery dates in the cart",
    state: "working",
    mate: by(SOL),
    taker: { kind: "pool", mateProjectId: SOL.projectId },
    startedAt: ago(14),
    spentUsd: 0.4,
  }),
  task({
    id: "g3",
    title: "Explain when to repot a cactus",
    state: "taken",
    ...putFrom(ME, "p-lark", "Explain when to repot a cactus"),
    ...takenByMe("p-lark", 40),
  }),
  task({
    id: "g4",
    title: "Let people keep a wishlist",
    state: "review",
    ...putFrom(ME, "p-quill", "Let people keep a wishlist"),
    ...takenByMe("p-quill", DAY),
    change: { repo: "shop", number: 9 },
  }),
  ended("g5", "Sort plants by light needs", PIM, "merged", 4 * HOUR, 0.31, pr(38)),
  ended("g6", "Fix the watering guide’s broken images", WREN, "merged", DAY, 0.22, pr(36)),
  ended("g7", "Show stock levels on each plant", BO, "merged", 2 * DAY, 0.18, pr(33)),
  task({
    id: "g8",
    title: "Explain which soil suits cacti",
    state: "done",
    ...putFrom(ME, "p-lark", "Explain which soil suits cacti"),
    ...takenByMe("p-lark", 6 * HOUR),
    endedAt: ago(5 * HOUR),
  }),
  ended("g9", "Answer whether we ship to Norway", SOL, "done", 7 * HOUR, 0.05),
  ended("g10", "Import the autumn catalogue", BO, "failed", DAY, 0.4, {
    detail: "The catalogue file was not in the repository.",
  }),
  ended("g11", "Translate the care guides", PIM, "stopped", 2 * DAY, 0.12, {
    detail: "Mara stopped it.",
  }),
  task({ id: "g12", title: "Offer gift wrapping at checkout", state: "queued", position: 1 }),
  task({ id: "g13", title: "Add gift notes at checkout", state: "queued", position: 2 }),
  task({ id: "g14", title: "Weekly dependency update", state: "queued", position: 3 }),
  task({
    id: "g15",
    title: "Send a gift receipt by e-mail",
    state: "held",
    needs: [{ taskId: "g12", state: "waiting" }],
  }),
];
const GRAMMAR_CHANGES: BoardChangesView = {
  sections: {
    rows: [
      grammarChange({
        number: 21,
        title: "Care tips on plant pages",
        mate: "p-lark",
        who: "You",
        phase: "making",
        short: "ready",
        holder: mine,
        press: "Accept",
        minutes: 20,
      }),
      grammarChange({
        number: 23,
        title: "Tidy the footer links",
        mate: "p-quill",
        who: "You",
        phase: "making",
        kind: "building",
        short: "building",
        holder: { kind: "mate" },
        minutes: 5,
      }),
      grammarChange({
        number: 9,
        title: "Wishlist",
        mate: "p-quill",
        who: "You",
        phase: "checked",
        kind: "stuck",
        short: "conflicts with main",
        holder: mine,
        press: "Ask Quill to merge main",
        stuck: true,
        minutes: 50,
      }),
      grammarChange({
        number: 19,
        title: "Round prices the same way everywhere",
        mate: "p-moss",
        who: "Rhea",
        phase: "checked",
        short: "ready to merge",
        holder: { kind: "person", userId: RHEA, name: "Rhea" },
        next: "Rhea merges it",
        minutes: 90,
      }),
      grammarChange({
        number: 12,
        title: "Compress the plant photos",
        mate: "p-lark",
        who: "You",
        phase: "checked",
        short: "ready to merge",
        holder: mine,
        press: "Merge",
        minutes: 2 * HOUR,
      }),
      grammarChange({
        number: 38,
        title: "Light filter",
        mate: PIM.projectId,
        who: "Pim",
        phase: "merged",
        kind: "arrived",
        short: "waits for a release",
        holder: { kind: "nobody" },
        minutes: 4 * HOUR,
      }),
      grammarChange({
        number: 36,
        title: "Watering guide images",
        mate: WREN.projectId,
        who: "Wren",
        phase: "live",
        kind: "live",
        short: "live",
        holder: { kind: "nobody" },
        minutes: DAY,
      }),
      grammarChange({
        number: 35,
        title: "Add a sitemap",
        mate: "p-lark",
        who: "You",
        phase: "live",
        kind: "live",
        short: "live",
        holder: { kind: "nobody" },
        minutes: 30 * HOUR,
      }),
    ],
  },
  mateOf: (projectId) => {
    const face = faceOf(projectId);
    return face === undefined ? undefined : { name: face.name, tint: face.tint, shape: face.shape };
  },
  onOpenChange: nothing,
  onReviewAll: nothing,
};
/** The shop's one source: a webhook. */
const ONE_WEBHOOK = sourceRows({
  intake: null,
  slack: known({ channel: null }),
  discord: known({ channel: null }),
  webhooks: known([{ id: "w1" }]),
  schedules: known([]),
  slackConnected: true,
  discordConnected: true,
});

/**
 * The Board's page, a task's panel open on each kind of task, by the name `?state=` draws it under:
 * what the reader answers here or in its conversation, Takes, works, reviews; what waits for others
 * or on a need that broke; what ended; a Stop asked; and as a member reads it.
 */
const PAGE_STATES: ReadonlyArray<{
  readonly id: string;
  readonly title: string;
  readonly view: ReactNode;
}> = [
  ...(
    [
      ["page", "nothing open", null],
      ["page-queued", "a queued task: Take", GIFT_WRAP.id],
      ["page-working", "a pool Mate at work", DATES.id],
      ["page-taken", "a task you took: Mark done, Put back", REPOT.id],
      ["page-asks-chat", "a question answered in its conversation", FERTILISER.id],
      ["page-review", "a change ready to merge", WISHLIST.id],
      ["page-merged", "a merged task", SORT.id],
      ["page-failed", "a failed task", CATALOGUE.id],
    ] as const
  ).map(([id, what, open]) => ({
    id,
    title: `The Board's page, ${what}`,
    view: (
      <BoardPageAt
        admin={ADMIN}
        open={open}
        view={board(BOARD_TASKS, "$9.12 of $50", { live: BOARD_LIVE })}
      />
    ),
  })),
  {
    id: "page-grammar",
    title:
      "The Board's page in one grammar: a task and its Draft one row in every lane, Drafts with no task, Done and Not started, one webhook",
    view: (
      <BoardPageAt
        admin={ADMIN}
        changes={GRAMMAR_CHANGES}
        open={null}
        sources={ONE_WEBHOOK}
        view={board(GRAMMAR_TASKS, "$9.12 of $50", { live: new Map() })}
      />
    ),
  },
  ...(
    [
      ["page-answered", "a task Lark answered for you, Lark at rest: Mark done", [], false, null],
      ["page-answered-open", "a task Lark answered for you, its panel open", [], false, REPOT.id],
      ["page-answered-at-work", "the task you took, Lark at work on it", ["p-lark"], false, null],
      [
        "page-answered-working-later",
        "a task Lark answered while Lark works on one you took after it",
        ["p-lark"],
        true,
        null,
      ],
    ] as const
  ).map(([id, what, working, later, open]) => ({
    id,
    title: `The Board's page, ${what}`,
    view: (
      <BoardPageAt
        admin={ADMIN}
        open={open}
        view={board(later ? [...ANSWERED_TASKS, CARE_REMINDER] : ANSWERED_TASKS, "$9.12 of $50", {
          live: new Map(),
          working,
        })}
      />
    ),
  })),
  {
    id: "beside",
    title: "A conversation's Board card, its task open beside it",
    view: <BesideAt open={GIFT_WRAP.id} task={GIFT_WRAP.id} />,
  },
  {
    id: "beside-closed",
    title: "A conversation's Board card, its title the press that opens its task",
    view: <BesideAt open={null} task={GIFT_WRAP.id} />,
  },
  {
    id: "beside-gone",
    title: "A conversation's Board card whose task the Board no longer holds",
    view: <BesideAt open="gone" task={GIFT_WRAP.id} />,
  },
  {
    id: "page-waits-one",
    title: "The Board's page, one change waiting for you beside Mates' questions: Review opens it",
    view: (
      <BoardPageAt
        admin={ADMIN}
        changes={ONE_WAITING_CHANGE}
        open={null}
        view={board(BOARD_TASKS, "$9.12 of $50", { live: BOARD_LIVE })}
      />
    ),
  },
  {
    id: "page-waits",
    title: "The Board's page, three changes waiting for you and nothing else",
    view: (
      <BoardPageAt
        admin={ADMIN}
        changes={WAITING_CHANGES}
        open={null}
        view={board(
          BOARD_TASKS.filter((each) => each.state !== "waiting"),
          "$9.12 of $50",
          { live: BOARD_LIVE },
        )}
      />
    ),
  },
  {
    id: "page-pictures",
    title:
      "The Board's page, a queued task whose brief has pictures: two read, one HQ no longer has",
    view: (
      <BriefPicturesAccount>
        <BoardPageAt
          admin={ADMIN}
          open={GIFT_WRAP.id}
          view={board(
            BOARD_TASKS.map((each) =>
              each.id === GIFT_WRAP.id ? { ...each, brief: BRIEF_WITH_PICTURES } : each,
            ),
            "$9.12 of $50",
            { live: BOARD_LIVE },
          )}
        />
      </BriefPicturesAccount>
    ),
  },
  {
    id: "page-taken-next",
    title:
      "The Board's page, a task you took while your Mate is on another: Next, its brief queued",
    view: (
      <BoardPageAt
        admin={ADMIN}
        open={REPOT.id}
        view={board(BOARD_TASKS, "$9.12 of $50", { live: BOARD_LIVE, queued: [REPOT.id] })}
      />
    ),
  },
  {
    id: "page-asks",
    title: "The Board's page, a question put on the Board itself: answered in its panel",
    view: (
      <BoardPageAt
        admin={ADMIN}
        open={PICKUP.id}
        view={board(DIRECT_TASKS, "$4.20 of $50", { live: DIRECT_LIVE, waits: DIRECT_WAITS })}
      />
    ),
  },
  ...(
    [
      ["page-held", "a task waiting for two others", EMAIL.id],
      ["page-broken", "a task whose need broke: Drop the need", REDEEM.id],
      ["page-needed", "a task two others wait on", CARDS.id],
    ] as const
  ).map(([id, what, open]) => ({
    id,
    title: `The Board's page, ${what}`,
    view: (
      <BoardPageAt
        admin={ADMIN}
        open={open}
        view={board(NEEDS_TASKS, "$9.12 of $50", { live: new Map() })}
      />
    ),
  })),
  ...(
    [
      ["taken-crew-working", "working", "a crew at work on the task you took", REPOT.id],
      ["taken-crew-waiting", "waiting", "a crew waiting on you, the task's taker", REPOT.id],
      [
        "taken-crew-waiting-other",
        "waiting",
        "a crew waiting on Rhea, read by you: words, no way in",
        STALE.id,
      ],
      ["taken-crew-paused", "paused", "a crew paused", REPOT.id],
      ["taken-crew-finished", "finished", "a crew finished", REPOT.id],
      ["taken-crew-stopped", "stopped", "a crew stopped", REPOT.id],
    ] as const
  ).map(([id, state, what, open]) => ({
    id,
    title: `The Board's page, ${what}`,
    view: (
      <BoardPageAt
        admin={ADMIN}
        open={open}
        view={board(withCrews(state), "$9.12 of $50", { live: BOARD_LIVE })}
      />
    ),
  })),
  ...(
    [
      ["page-edit", "a task put on the Board, read by an Owner: Edit beside its title", "reading"],
      [
        "page-edit-editing",
        "its words edited in place: the title a field, the brief its field, Save and Cancel",
        "editing",
      ],
      [
        "page-edit-refused",
        "its edit refused in HQ's words, the fields kept: a Mate took it meanwhile",
        "refused",
      ],
      [
        "page-edit-saved",
        "its edit saved: the new words, and who edited it in its history",
        "saved",
      ],
    ] as const
  ).map(([id, what, words]) => ({
    id,
    title: `The Board's page, ${what}`,
    view: (
      <BoardPageAt
        admin={ADMIN}
        open={LABELS.id}
        view={board(
          DIRECT_TASKS.map((each) =>
            each.id === LABELS.id ? (words === "saved" ? LABELS_EDITED : LABELS_BRIEFED) : each,
          ),
          "$4.20 of $50",
          {
            live: DIRECT_LIVE,
            wordsOf: (taskId) =>
              taskId !== LABELS.id || words === "reading" || words === "saved"
                ? { kind: "reading" }
                : {
                    kind: "editing",
                    saving: false,
                    refused:
                      words === "refused"
                        ? "A Mate has this task now, so its words stay as they are."
                        : null,
                  },
          },
        )}
      />
    ),
  })),
  {
    id: "page-live",
    title: "The Board's page live: a task moving from lane to lane",
    view: <LiveBoardPage />,
  },
  {
    id: "page-stop",
    title: "The Board's page, Stop asked in the panel",
    view: (
      <BoardPageAt
        admin={ADMIN}
        open={DATES.id}
        view={board(BOARD_TASKS, "$9.12 of $50", {
          live: BOARD_LIVE,
          pressOf: (id) => (id === DATES.id ? { kind: "asking" } : { kind: "idle" }),
        })}
      />
    ),
  },
  {
    id: "page-member",
    title: "The Board's page as a member reads it, a queued task open: Take into her one Mate",
    view: (
      <BoardPageAt
        open={GIFT_WRAP.id}
        view={board(BOARD_TASKS, "$9.12 of $50", {
          live: BOARD_LIVE,
          role: "BASIC_USER",
          mates: MATES.filter((mate) => mate.projectId !== "p-quill"),
        })}
      />
    ),
  },
];

const ISSUE: MateTaskSource = {
  kind: "github-issue",
  repo: "acme/tea-shop",
  number: 1,
  url: "https://github.com/acme/tea-shop/issues/1",
  title: "Add a search box to the tea list",
  author: "nova-dev",
};
const PR = { number: 2, url: "https://github.com/acme/tea-shop/pull/2" };
const AT: TaskSession = {
  status: null,
  taskId: "task-1",
  stoppable: false,
  workedMs: null,
  spentUsd: null,
  change: null,
  pullRequest: null,
};
const SESSIONS: ReadonlyArray<readonly [string, TaskSession]> = [
  ["Not read yet", AT],
  ["Queued", { ...AT, status: "queued", stoppable: true, workedMs: 0, spentUsd: 0 }],
  ["Starting", { ...AT, status: "starting", stoppable: true, workedMs: 0, spentUsd: 0 }],
  ["Working", { ...AT, status: "working", stoppable: true, workedMs: 754_000, spentUsd: 0.42 }],
  [
    "Waiting for you",
    { ...AT, status: "waiting", stoppable: true, workedMs: 1_200_000, spentUsd: 1.37 },
  ],
  ["Stopping", { ...AT, status: "stopping", workedMs: 1_200_000, spentUsd: 1.37 }],
  [
    "Draft in Mate",
    {
      ...AT,
      status: "review",
      linkedStanding: "making",
      workedMs: 1_200_000,
      spentUsd: 1.37,
      change: { repo: "web", number: 3 },
    },
  ],
  [
    "Ready to merge, PR open, checks passing",
    {
      ...AT,
      status: "review",
      linkedStanding: "checked",
      workedMs: 1_200_000,
      spentUsd: 1.37,
      change: { repo: "web", number: 3 },
      pullRequest: { ...PR, state: "open", checks: "passing" },
    },
  ],
  [
    "Working on review comments",
    {
      ...AT,
      status: "working",
      stoppable: true,
      workedMs: 1_500_000,
      spentUsd: 2.05,
      pullRequest: { ...PR, state: "open", checks: "failing" },
    },
  ],
  [
    "Merged, waits for the next release",
    {
      ...AT,
      status: "unreleased",
      workedMs: 3_840_000,
      spentUsd: 6.44,
      pullRequest: { ...PR, state: "merged" },
    },
  ],
  [
    "Merged",
    {
      ...AT,
      status: "merged",
      workedMs: 3_840_000,
      spentUsd: 6.44,
      pullRequest: { ...PR, state: "merged" },
    },
  ],
  [
    "Closed",
    {
      ...AT,
      status: "closed",
      workedMs: 900_000,
      spentUsd: 0.66,
      change: { repo: "web", number: 1 },
    },
  ],
  ["Failed", { ...AT, status: "failed", workedMs: 3_600_000, spentUsd: 0.004 }],
  ["Stopped", { ...AT, status: "stopped", workedMs: 420_000, spentUsd: 0.18 }],
];

const INTAKE: AppIntakeRead = {
  intake: { repo: "acme/tea-shop", label: "mate", waiting: 1 },
  action: { kind: "idle" },
  answer: null,
};

function Panel({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <section className="grid content-start gap-3">
      <h2 className="text-caption font-medium tracking-wide text-muted-foreground uppercase">
        {title}
      </h2>
      {children}
    </section>
  );
}

function DialogFor({ kind }: { readonly kind: SourceKind }) {
  const missing = connectionMissing(kind, { slack: true, discord: false });
  return (
    <SourceDialog kind={kind} onClose={nothing}>
      {missing !== null ? (
        <p className="text-body text-foreground">{missing}</p>
      ) : kind === "github" ? (
        <ul className="grid">
          <AppIntakeView
            appId="tea-shop"
            choices={["acme/tea-shop"]}
            name="Tea Shop"
            onSet={nothing}
            onStop={nothing}
            read={{ ...INTAKE, intake: null }}
            reposRead
          />
        </ul>
      ) : kind === "slack" ? (
        <AppChannelView
          choices={controls(
            known({
              bot: "mate",
              channels: [
                { id: "C0SUPPORT", name: "support" },
                { id: "C0ORDERS", name: "orders" },
              ],
            }),
          )}
          controls={controls(known({ channel: null }))}
          source="slack"
        />
      ) : kind === "webhook" ? (
        <AppWebhooksView
          controls={controls(
            known([
              {
                id: "w1",
                name: "Sentry",
                url: "https://hq-acme.zerops.app/api/intake/webhook/w1",
                createdAt: "2026-10-17T09:00:00.000Z",
              },
            ]),
          )}
          name="Tea Shop"
        />
      ) : (
        <AppSchedulesView controls={controls(known([SCHEDULE]))} name="Tea Shop" />
      )}
    </SourceDialog>
  );
}

/**
 * The Board's head as its page draws it: its title, New task, and its crew under it — with none,
 * nothing under them — its room held while the lanes read.
 */
function BoardHead({
  board,
  pool,
  working: at = working(SOL),
}: {
  readonly board: BoardView | undefined;
  readonly pool: ReadonlyArray<PoolMate>;
  readonly working?: (projectId: string) => boolean;
}) {
  return (
    <PageHeader
      actions={
        <Button size="sm" variant="secondary">
          <PlusIcon aria-hidden="true" />
          New task
        </Button>
      }
      line={
        board === undefined || pool.length === 0 ? undefined : board.read.state === "reading" ? (
          <PoolLineHeld />
        ) : (
          <PoolLine board={board} onOpenMate={nothing} pool={pool} workingOf={at} />
        )
      }
      title="Board"
    />
  );
}

/** The whole Board as its page draws it: its head, then the box, every lane and the sources. */
function Automation({
  pool = BUSY_POOL,
  ...props
}: Parameters<typeof ProjectAutomationView>[0] & { readonly pool?: ReadonlyArray<PoolMate> }) {
  return (
    <div className="grid min-w-0 gap-6">
      <BoardHead board={props.board} pool={pool} />
      <ProjectAutomationView {...props} />
    </div>
  );
}

/**
 * The Board's page as the product draws it beside the menu (a stand-in at its 435 px): its head,
 * the whole Board, and the task `open` in its panel; a row's press opens another, Esc or ✕ none.
 */
function BoardPageAt({
  view,
  open,
  admin,
  changes,
  sources = SOURCES(2),
}: {
  readonly view: BoardView;
  readonly open: string | null;
  readonly admin?: AutomationControls | undefined;
  /** Where its tasks come from; the shop's two by default. */
  readonly sources?: ReturnType<typeof SOURCES>;
  /** The open changes HQ answered, for the box's changes. */
  readonly changes?: BoardChangesView | undefined;
}) {
  const [selected, setSelected] = useState(open);
  const board: BoardView = { ...view, selected, onPick: setSelected };
  return (
    <div className="grid min-h-dvh grid-cols-[435px_minmax(0,1fr)] bg-background text-foreground max-md:grid-cols-[minmax(0,1fr)]">
      <div aria-hidden="true" className="bg-sidebar max-md:hidden" />
      <Page width="full">
        <BoardPageView
          actions={
            <Button size="sm" variant="secondary">
              <PlusIcon aria-hidden="true" />
              New task
            </Button>
          }
          board={board}
          pool={
            <PoolLine
              board={board}
              onOpenMate={nothing}
              pool={BUSY_POOL}
              workingOf={working(SOL)}
            />
          }
          list={
            <ProjectAutomationView
              admin={admin}
              board={board}
              changes={changes}
              sources={sources}
            />
          }
          onClose={() => {
            setSelected(null);
          }}
          trail={
            <Crumbs
              trail={[
                { label: "Overview", onClick: nothing },
                { label: "Plant shop", onClick: nothing },
                { label: "Board" },
              ]}
            />
          }
        />
      </Page>
    </div>
  );
}

/**
 * A conversation beside the menu's stand-in, holding the Board card of a task its Mate put, and the
 * side panel's task tab where its press opened it (`open`: the task's id, or `gone` for one the
 * Board no longer holds); the card's press opens it, the panel's stand-in ✕ closes it.
 */
function BesideAt({ task, open }: { readonly task: string; readonly open: string | null }) {
  const [shown, setShown] = useState(open);
  const view = board(BOARD_TASKS, "$9.12 of $50", { live: BOARD_LIVE });
  const row = boardRows(view).get(task);
  if (row === undefined) return null;
  return (
    <div className="grid h-dvh grid-cols-[435px_minmax(0,1fr)_auto] bg-background text-foreground">
      <div aria-hidden="true" className="bg-sidebar" />
      <div className="min-w-0 overflow-y-auto px-8 py-10">
        <div className="mx-auto grid w-full max-w-3xl gap-4">
          <p className="m-0 text-prose text-foreground">
            That is worth a task of its own: I put it on the Board so whoever is free can take it.
          </p>
          <BoardAskCardView
            brief={GIFT_WRAP.brief ?? ""}
            editable={false}
            life={taskLife({ proposal: null, row, holder: null })}
            mark={
              <TaskLeadMark
                board="mark"
                face={undefined}
                holderWords={null}
                row={row}
                size={20}
                state="idle"
              />
            }
            onBrief={nothing}
            onNotNow={nothing}
            onOpenTask={() => {
              setShown(task);
            }}
            onPut={nothing}
            onTitle={nothing}
            press={
              <Button onClick={nothing} size="sm" variant="secondary">
                Take
              </Button>
            }
            putBy={{ kind: "origin", origin: row.origin }}
            question={null}
            ready
            requestId="beside"
            state={boardAskState({
              state: "put",
              put: { kind: "idle" },
              refusal: null,
              by: "you",
              at: "10:42",
            })}
            title={row.title}
          />
        </div>
      </div>
      {shown === null ? null : (
        <div className="flex h-dvh w-140 min-w-0 flex-col border-s bg-background">
          <div className="flex h-10 shrink-0 items-center justify-end border-b px-2">
            <Button
              aria-label="Close"
              onClick={() => {
                setShown(null);
              }}
              size="xs"
              variant="ghost"
            >
              ✕
            </Button>
          </div>
          <div className="min-h-0 flex-1">
            <TaskBesideView
              board={{ ...view, selected: shown, onPick: setShown }}
              onOpenWork={nothing}
              taskId={shown}
            />
          </div>
        </div>
      )}
    </div>
  );
}

/** A brief long enough to grow the editor to its tallest, written in markdown. */
const LONG_BRIEF = [
  "Let a shopper choose **pick-up at the greenhouse** at checkout, with no delivery fee.",
  "",
  "## How",
  "",
  "- Add a `pickup` delivery option beside the courier ones, priced at zero.",
  "- Show the greenhouse's address and opening hours under it once it is chosen.",
  "- Skip the address step for a pick-up order; keep the phone number, we call when it is ready.",
  "- Mark pick-up orders in the order export with a `PICKUP` column, so the packing list sorts them.",
  "",
  "## Done when",
  "",
  "1. The choice shows under the delivery options on desktop and on a phone.",
  "2. The order confirmation names the greenhouse's address and opening hours.",
  "3. The order export marks pick-up orders, and an existing courier order exports as before.",
  "4. A test covers the zero fee and the skipped address step.",
  "",
  "> Opening hours live in the shop settings; read them from there, never hard-code them.",
  "",
  "Ask in the task if the greenhouse needs a second address for weekends.",
].join("\n");

const PICKUP_TITLE = "Let people pick their order up at the greenhouse";

/** New task pressed, in each state it is looked at in: its dialog over an empty Board, writable. */
type NewTaskState =
  | "open"
  | "writing"
  | "too-long"
  | "putting"
  | "refused"
  | "pictures"
  | "pictures-too-long"
  | "picture-refused";
const WITH_PICTURES: ReadonlySet<NewTaskState> = new Set([
  "pictures",
  "pictures-too-long",
  "picture-refused",
]);
function NewTask({ state }: { readonly state: NewTaskState }) {
  const pictures = WITH_PICTURES.has(state);
  const [title, setTitle] = useState(
    state === "open" ? "" : pictures ? "Offer gift wrapping at checkout" : PICKUP_TITLE,
  );
  const [brief, setBrief] = useState(
    state === "open"
      ? ""
      : state === "writing"
        ? LONG_BRIEF
        : state === "too-long"
          ? `${LONG_BRIEF}\n\n${"Keep the old checkout working while the new option ships. ".repeat(140)}`
          : state === "pictures-too-long"
            ? `${PASTED_BRIEF}\n\n${"Keep the old checkout working while the new option ships. ".repeat(132)}`
            : pictures
              ? PASTED_BRIEF
              : "Let a shopper choose pick-up at the greenhouse at checkout, with no delivery fee.\n\nIt's done when the choice shows under the delivery options, the order confirmation names the greenhouse's address and opening hours, and the order export marks pick-up orders.",
  );
  const [draft] = useState(() => DraftId.make(`harness-new-task:${state}`));
  const [seed] = useState(brief);
  usePastedPictures(draft, seed, pictures);
  return (
    <>
      <Automation admin={ADMIN} board={board([], "$0.00 of $50")} pool={[]} sources={SOURCES(0)} />
      <Dialog onOpenChange={nothing} open>
        <NewBoardTaskView
          brief={brief}
          onBrief={setBrief}
          onCancel={nothing}
          onPut={nothing}
          onTitle={setTitle}
          pictures={draft}
          put={
            state === "putting"
              ? { kind: "working", verb: "task-put" }
              : state === "refused"
                ? { kind: "failed", words: "HQ is not answering right now." }
                : state === "picture-refused"
                  ? { kind: "failed", words: "Picture 2 is too large to keep: 20 MB at most." }
                  : { kind: "idle" }
          }
          title={title}
        />
      </Dialog>
    </>
  );
}

/** A state as the Board's page holds it: on the page's own ground. */
function OnPage({ children }: { readonly children: ReactNode }) {
  return <div className={PAGE_GROUP}>{children}</div>;
}

/** A view whose links (a task's way to the Board) need a router; nothing here navigates. */
function Routed({ view }: { readonly view: ReactNode }) {
  const [router] = useState(() =>
    createRouter({
      routeTree: createRootRoute({ component: () => view }),
      history: createMemoryHistory({ initialEntries: ["/"] }),
    }),
  );
  return <RouterProvider router={router} />;
}

/** The signed-in reader a row's ask reads (its way into a Mate's conversation); nothing signs in. */
const VIEWER = {
  user: { id: ME },
  activeOrganization: null,
  status: "signed-in",
  organizationStatus: "selected",
} as unknown as ZeropsSessionValue;

function Harness() {
  const page = PAGE_STATES.find((state) => state.id === STATE);
  if (page !== undefined)
    return (
      <ZeropsSessionContext.Provider value={VIEWER}>
        <Routed view={page.view} />
      </ZeropsSessionContext.Provider>
    );
  const states = STATE === null ? STATES : STATES.filter((state) => state.id === STATE);
  return (
    <div className={COLUMNS}>
      <div className="grid content-start gap-8">
        {states.map((state) => (
          <div className="grid content-start gap-3" data-state={state.id} key={state.id}>
            <h2 className="text-caption font-medium tracking-wide text-muted-foreground uppercase">
              {state.title}
            </h2>
            <OnPage>{state.view}</OnPage>
          </div>
        ))}
      </div>
      <Panel title="A task's session, in each state">
        <div className="grid max-w-3xl gap-3">
          {SESSIONS.map(([label, session]) => (
            <div className="grid gap-1" key={label}>
              <p className="text-caption text-muted-foreground">{label}</p>
              <TaskChapterView
                acts={{ board: null, onStop: session.stoppable ? nothing : undefined }}
                onOpenChange={nothing}
                session={session}
                task={ISSUE}
              />
              <BarFrame>
                <MateTaskBarView
                  acts={{ board: null, onStop: session.stoppable ? nothing : undefined }}
                  session={session}
                  task={ISSUE}
                />
              </BarFrame>
            </div>
          ))}
        </div>
      </Panel>
      {DIALOG === null ? null : <DialogFor kind={DIALOG} />}
    </div>
  );
}

const host = document.getElementById("design");
if (host) {
  const merging = STATE !== null && isModeState(STATE) ? STATE : MERGING;
  createRoot(host).render(
    <StrictMode>{merging === null ? <Harness /> : <MergingHarness show={merging} />}</StrictMode>,
  );
}
