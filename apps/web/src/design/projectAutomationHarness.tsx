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
  STRANDED_TAKE_WORDS,
  type FlowPullRequest,
  type ReleaseStanding,
} from "@t3tools/client-runtime/zerops";
import type { MateTaskSource } from "@t3tools/contracts";
import { StrictMode, useEffect, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";

import { MateTaskBarView, TaskChapterView } from "~/components/zerops/MateTaskCard";
import { BarFrame } from "./taskColumnHarness";
import {
  CrewLine,
  CrewLineHeld,
  ProjectAutomationView,
  SourceDialog,
  type AutomationControls,
  type PoolMate,
} from "~/components/zerops/projectAutomation/ProjectAutomation";
import { PlusIcon } from "lucide-react";
import { Button, InlineButton } from "~/components/ui/button";
import { Dialog } from "~/components/ui/dialog";
import { PageHeader } from "~/components/ui/page-header";
import type {
  BoardChangesView,
  BoardVerbs,
  BoardView,
} from "~/components/zerops/projectAutomation/boardView";
import type { BoardChangeRow } from "~/components/zerops/projectAutomation/boardChanges.logic";
import {
  BoardFlow,
  BoardViewSwitch,
  type BoardShown,
} from "~/components/zerops/projectAutomation/BoardFlow";
import type { PlaceLine } from "~/components/zerops/projects/projectCard.logic";
import type { CardReady } from "~/components/zerops/projects/projectCard.logic";
import type { NextReleaseInput } from "~/components/zerops/system/NextRelease";
import type { ReleaseOffer } from "~/components/zerops/ZeropsReleaseVerb";
import { BoardPageView } from "~/components/zerops/projectAutomation/BoardPage";
import { Crumbs } from "~/components/zerops/system";
import { Page } from "~/components/ui/page";
import {
  boardOf,
  finalLaneLine,
  NO_CREW_WORDS,
  type BoardContext,
} from "~/components/zerops/projectAutomation/taskBoard.logic";
import { NewBoardTaskView } from "~/components/zerops/projectAutomation/NewBoardTask";
import { boardTaskOffer, type BoardTaskOffer } from "@t3tools/client-runtime/data";
import { boardTaskOf, type HqAppTask } from "@t3tools/shared/hqIntake";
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

const SORT = ended("38", "Sort plants by light needs", PIM, "merged", 4 * HOUR, 0.31, pr(38));

/**
 * Where each of the shop's merged changes stands in its production, as HQ answers it: the newest
 * waits for the next release, the rest went live with earlier ones.
 */
const STANDINGS: Readonly<Record<number, ReleaseStanding>> = {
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
  (changed: Readonly<Record<number, ReleaseStanding>> = {}) =>
  (each: HqAppTask): ReleaseStanding =>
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
  answerOf: () => ({ kind: "idle" }),
  onAnswer: nothing,
  onDropNeed: nothing,
};
function board(
  tasks: ReadonlyArray<HqAppTask>,
  spend: string,
  more: {
    readonly pressOf?: BoardVerbs["pressOf"];
    readonly live?: BoardContext["live"];
    readonly held?: BoardContext["held"];
    /** Where a merged task's change stands in production; the shop's standings by default. */
    readonly released?: BoardContext["released"];
    /** Mara's role in the organization: what the rules offer her. */
    readonly role?: string;
    /** The application's Mates, whose each and what its server reads: where Mara's Take opens. */
    readonly mates?: ReadonlyArray<BoardMate>;
    /** Tasks Mara took whose conversation did not open. */
    readonly stranded?: ReadonlyArray<string>;
    /** Tasks Mara took whose brief waits in her Mate's main conversation behind its turn: HQ has heard no start. */
    readonly queued?: ReadonlyArray<string>;
    /** What goes to production next, which On main's head offers (the Board's page only). */
    readonly release?: NextReleaseInput;
    /** Why Merged is the last lane, under its heading (`finalLaneLine`; the Board's page only). */
    readonly ending?: string;
  } = {},
): BoardView {
  return {
    ...(more.release === undefined ? {} : { release: more.release }),
    ...(more.ending === undefined ? {} : { ending: more.ending }),
    read: {
      state: "known",
      board: boardOf(
        tasks.map((each) =>
          more.queued?.includes(each.id) === true ? { ...each, startedAt: null } : each,
        ),
        NOW,
        {
          appId: "plant-shop",
          live: more.live ?? LIVE,
          released: more.released ?? standingOf(),
          ...(more.held === undefined ? {} : { held: more.held }),
          viewerId: ME,
          personName: (userId) => PEOPLE[userId],
          mateName: (projectId) => OWN_MATES[projectId]?.name,
          takenConversation: (taskId) =>
            more.queued?.includes(taskId) === true
              ? { environmentId: "env-lark", conversationId: "c-main" }
              : undefined,
        },
      ),
    },
    spend: `${spend} this month`,
    onReadAgain: nothing,
    onOpen: nothing,
    onOpenConversation: nothing,
    faceOf,
    verbs: {
      ...VERBS,
      offerOf: offers(tasks, more.role ?? "OWNER", more.mates),
      pressOf: more.pressOf ?? VERBS.pressOf,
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
  mate: by(WREN),
  startedAt: ago(30),
  spentUsd: 0.64,
  workedMs: 18 * 60_000,
  detail: "Should I name brands, or only the kind of fertiliser?",
  ...putFrom(ME, "p-lark", "Explain which fertiliser suits each plant"),
  taker: { kind: "pool", mateProjectId: WREN.projectId },
});
const WISHLIST = task({
  id: "54",
  title: "Let people keep a wishlist",
  state: "taken",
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
  ...(["open", "writing", "too-long", "putting", "refused"] as const).map((state) => ({
    id: `new-task-${state}`,
    title: {
      open: "New task pressed: a composer for the task, its title over its brief, over the Board",
      writing:
        "New task written: a long brief in markdown, the editor grown and scrolling in itself",
      "too-long": "New task too long: the brief past what HQ keeps, said in the footer, Put held",
      putting: "New task put: HQ asked, the dialog held until the Board holds the task",
      refused: "New task refused: said in place, the draft kept",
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
        "The next release waiting: the last row of the box, Review release; On main below says its tasks are merged and not released",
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
      "Live: the tasks whose change runs in production, this week's first and the earlier ones asked for; On main above it, Done below",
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
      "A release goes live: every two and a half seconds the newest merged task moves from On main to Live and back",
    view: <ReleaseGoesLive />,
  },
  {
    id: "board-merged-unknown",
    title:
      "A merge whose production says nothing more (a release from before HQ kept history): it stands in Done as Merged",
    view: (
      <Automation
        admin={ADMIN}
        board={board(FOURTEEN, "$9.12 of $50", { released: standingOf({ 36: "merged" }) })}
        sources={SOURCES(2)}
      />
    ),
  },
  ...(
    [
      [
        "board-merged-outside",
        "Production deployed outside Mate: the flow ends at merge, so merged tasks stand under Merged, the last lane, which says why; no On main, no Live",
        true,
      ],
      [
        "board-merged-none",
        "No production yet: merged tasks stand under Merged, the last lane, which says there is nothing to release to",
        false,
      ],
    ] as const
  ).map(([id, title, outside]) => ({
    id,
    title,
    view: (
      <Automation
        admin={ADMIN}
        board={board(FOURTEEN, "$9.12 of $50", {
          released: () => "final",
          ending: finalLaneLine(outside) ?? "",
        })}
        sources={SOURCES(2)}
      />
    ),
  })),
  {
    id: "board-direct",
    title:
      "Tasks put on the Board itself: by whom, no way back; Take only into Lark, whose server reads them",
    view: (
      <Automation
        admin={ADMIN}
        board={board(DIRECT_TASKS, "$4.20 of $50", { live: DIRECT_LIVE })}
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
        board={board([LABELS, PICKUP], "$4.20 of $50", { live: DIRECT_LIVE })}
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
    title: "A failure: one task failed, one was stopped, one is in review",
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
              queued: 2,
              progress: 1,
              waiting: 1,
              review: 0,
              main: 1,
              live: 2,
              final: 0,
              done: 3,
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

/** An open change of the shop's, as HQ's flow lists it: its number, title, Mate and last move. */
const openPull = (
  number: number,
  title: string,
  mateProjectId: string,
  minutes: number,
): FlowPullRequest => ({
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
  updatedAt: ago(minutes),
});
/** Who a change's row names first: the reader, the person whose Mate made it, an automated Mate. */
const changeWho = (pull: FlowPullRequest): string =>
  pull.mateProjectId === "p-lark" || pull.mateProjectId === "p-quill"
    ? "You"
    : pull.mateProjectId === "p-moss"
      ? "Rhea"
      : (faceOf(pull.mateProjectId)?.name ?? "Its Mate");
/** HQ's standing of an open change as the Board reads it (`overviewSections`'s rows). */
const changeRow = (
  pull: FlowPullRequest,
  words: string,
  more: Partial<Pick<BoardChangeRow, "button" | "stuck" | "numberLabel">> = {},
): BoardChangeRow => ({
  pull,
  who: changeWho(pull),
  numberLabel: more.numberLabel ?? `Change #${String(pull.number)}`,
  words,
  next: undefined,
  button: more.button,
  stuck: more.stuck ?? false,
});
/** The wishlist Mara took into Quill: ready to merge, it asks her. */
const WISH_ASKS = changeRow(openPull(47, WISHLIST.title, "p-quill", 40), "Ready to merge", {
  numberLabel: "#47",
  button: "Review",
});
const IN_REVIEW: ReadonlyArray<BoardChangeRow> = [
  changeRow(openPull(58, "Offer pick-up at the greenhouse", "p-moss", 25), "Checks running"),
  changeRow(openPull(59, "Show care tips on each plant", "p-lark", 70), "Building its preview", {
    numberLabel: "Draft #59",
  }),
  changeRow(
    openPull(56, "Fix the search on phones", SOL.projectId, 3 * HOUR),
    "Conflicts with main",
    {
      stuck: true,
    },
  ),
  changeRow(
    openPull(55, "Add a gift message at checkout", PIM.projectId, 5 * HOUR),
    "On its preview",
  ),
];
const MORE_TITLES = [
  "Filter plants by pet safety",
  "Send a reminder to water",
  "Show stock per greenhouse",
  "Add a plant finder quiz",
  "Let people rate a plant",
  "Print care cards with an order",
  "Show delivery days at checkout",
  "Add a gardening blog",
  "Translate the shop into German",
  "Show the plant’s height in cm",
  "Add a size guide for pots",
  "Let shoppers save an address",
  "Group the care guides by season",
  "Add a gift card balance page",
  "Show a plant’s light needs as icons",
];
const MORE_REVIEW: ReadonlyArray<BoardChangeRow> = MORE_TITLES.map((title, at) =>
  changeRow(
    openPull(70 + at, title, [WREN, BO, SOL, PIM][at % 4]!.projectId, (at + 6) * HOUR),
    at % 3 === 0 ? "Waiting for checks" : at % 3 === 1 ? "On its preview" : "Building its preview",
    at % 3 === 2 ? { numberLabel: `Draft #${String(70 + at)}` } : {},
  ),
);
/** The shop's open changes as the Board holds them, `count` of them: the first asks Mara. */
const flowChanges = (count: number): BoardChangesView => {
  const rows = [WISH_ASKS, ...IN_REVIEW, ...MORE_REVIEW].slice(0, count);
  return {
    sections: { waiting: rows.slice(0, 1), inReview: rows.slice(1) },
    mateOf: (projectId) => {
      const face = faceOf(projectId);
      return face === undefined
        ? undefined
        : { name: face.name, tint: face.tint, shape: face.shape };
    },
    onOpenChange: nothing,
  };
};
/** The shop's stage and production, as every page says them (`placeLines`). */
const STAGE_PLACE: PlaceLine = {
  kind: "stage",
  name: "stage",
  projectId: "p-stage",
  dot: "running",
  words: ["Running", "v0.4.2"],
  trouble: false,
  addresses: [{ service: "web", url: "https://web-stage.plantshop.example" }],
};
const PRODUCTION_PLACE: PlaceLine = {
  kind: "production",
  name: "prod",
  projectId: "p-prod",
  dot: "running",
  words: ["Running", "v0.4.1", "since Nov 28"],
  trouble: false,
  addresses: [{ service: "web", url: "https://plantshop.example" }],
};
const NO_PRODUCTION: PlaceLine = {
  kind: "production",
  name: "prod",
  projectId: undefined,
  dot: "none",
  words: ["Not added"],
  trouble: false,
  addresses: [],
  nothingDeployed: true,
};
/** Flow on the Board's page: the changes HQ answered, the places, and the view shown first. */
interface FlowAt {
  readonly changes: BoardChangesView;
  readonly places: ReadonlyArray<PlaceLine>;
  readonly shown: BoardShown;
}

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
      ["page-review", "a change in review", WISHLIST.id],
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
  ...(
    [
      [
        "page-flow",
        "Flow: five open changes, a stage, production and a release ready",
        5,
        [STAGE_PLACE, PRODUCTION_PLACE],
        true,
        "flow",
      ],
      [
        "page-flow-list",
        "List with its switch: the same Board as its lanes",
        5,
        [STAGE_PLACE, PRODUCTION_PLACE],
        true,
        "list",
      ],
      ["page-flow-none", "Flow: no open change", 0, [STAGE_PLACE, PRODUCTION_PLACE], false, "flow"],
      [
        "page-flow-one",
        "Flow: one open change, which asks you",
        1,
        [STAGE_PLACE, PRODUCTION_PLACE],
        true,
        "flow",
      ],
      [
        "page-flow-twenty",
        "Flow: twenty open changes",
        20,
        [STAGE_PLACE, PRODUCTION_PLACE],
        true,
        "flow",
      ],
      [
        "page-flow-no-stage",
        "Flow: no stage, main releases to production",
        5,
        [PRODUCTION_PLACE],
        true,
        "flow",
      ],
      [
        "page-flow-no-production",
        "Flow: no production yet",
        5,
        [STAGE_PLACE, NO_PRODUCTION],
        false,
        "flow",
      ],
      ["page-flow-reading", "Flow: the places not read yet", 5, [], false, "flow"],
    ] as const
  ).map(([id, title, count, places, release, shown]) => ({
    id,
    title: `The Board's page, ${title}`,
    view: (
      <BoardPageAt
        admin={ADMIN}
        flow={{ changes: flowChanges(count), places, shown }}
        open={null}
        view={board(
          count === 0 ? BOARD_TASKS.filter((each) => each.id !== WISHLIST.id) : BOARD_TASKS,
          "$9.12 of $50",
          { live: BOARD_LIVE, ...(release ? { release: RELEASE_READY } : {}) },
        )}
      />
    ),
  })),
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
        view={board(DIRECT_TASKS, "$4.20 of $50", { live: DIRECT_LIVE })}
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
    "In review, change in Mate",
    {
      ...AT,
      status: "review",
      workedMs: 1_200_000,
      spentUsd: 1.37,
      change: { repo: "web", number: 3 },
    },
  ],
  [
    "In review, PR open, checks passing",
    {
      ...AT,
      status: "review",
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
 * the way to the project page's *Add an automated Mate* — its room held while the lanes read.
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
        board === undefined ? undefined : board.read.state === "reading" ? (
          <CrewLineHeld />
        ) : (
          <CrewLine
            add={
              <InlineButton render={<a href="/group/plant-shop/flow" />}>
                {NO_CREW_WORDS.add}
              </InlineButton>
            }
            board={board}
            onOpenMate={nothing}
            pool={pool}
            workingOf={at}
          />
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
  flow,
}: {
  readonly view: BoardView;
  readonly open: string | null;
  readonly admin?: AutomationControls | undefined;
  /** The head's List and Flow, and what Flow draws; absent, the list alone. */
  readonly flow?: FlowAt | undefined;
}) {
  const [selected, setSelected] = useState(open);
  const [shown, setShown] = useState<BoardShown>(flow?.shown ?? "list");
  const board: BoardView = { ...view, selected, onPick: setSelected };
  return (
    <div className="grid min-h-dvh grid-cols-[435px_minmax(0,1fr)] bg-background text-foreground max-md:grid-cols-[minmax(0,1fr)]">
      <div aria-hidden="true" className="bg-sidebar max-md:hidden" />
      <Page width="full">
        <BoardPageView
          actions={
            <>
              {flow === undefined ? null : <BoardViewSwitch onShow={setShown} shown={shown} />}
              <Button size="sm" variant="secondary">
                <PlusIcon aria-hidden="true" />
                New task
              </Button>
            </>
          }
          board={board}
          crew={
            <CrewLine
              board={board}
              onOpenMate={nothing}
              pool={BUSY_POOL}
              workingOf={working(SOL)}
            />
          }
          list={
            flow !== undefined && shown === "flow" ? (
              <BoardFlow
                board={board}
                changes={flow.changes}
                onList={() => {
                  setShown("list");
                }}
                places={flow.places}
              />
            ) : (
              <ProjectAutomationView
                admin={admin}
                board={board}
                changes={flow?.changes}
                sources={SOURCES(2)}
              />
            )
          }
          onClose={() => {
            setSelected(null);
          }}
          shown={shown}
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
type NewTaskState = "open" | "writing" | "too-long" | "putting" | "refused";
function NewTask({ state }: { readonly state: NewTaskState }) {
  const [title, setTitle] = useState(state === "open" ? "" : PICKUP_TITLE);
  const [brief, setBrief] = useState(
    state === "open"
      ? ""
      : state === "writing"
        ? LONG_BRIEF
        : state === "too-long"
          ? `${LONG_BRIEF}\n\n${"Keep the old checkout working while the new option ships. ".repeat(140)}`
          : "Let a shopper choose pick-up at the greenhouse at checkout, with no delivery fee.\n\nIt's done when the choice shows under the delivery options, the order confirmation names the greenhouse's address and opening hours, and the order export marks pick-up orders.",
  );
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
          put={
            state === "putting"
              ? { kind: "working", verb: "task-put" }
              : state === "refused"
                ? { kind: "failed", words: "HQ is not answering right now." }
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

function Harness() {
  const page = PAGE_STATES.find((state) => state.id === STATE);
  if (page !== undefined) return page.view;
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
