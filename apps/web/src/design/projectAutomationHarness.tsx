import { hqFiled } from "@t3tools/client-runtime/zerops/__fixtures__/hqTaskFiled";
import type { ReleaseStanding } from "@t3tools/client-runtime/data";
const PLACES = { draft: "Draft", preview: "Preview", stage: "Stage", production: "Production" };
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
 * `?source=github|slack|discord|webhook|schedule` draws that source's form; `?merging=all`, or
 * one state's name, draws who can merge instead: `projectMergingFixtures.tsx`). Open it at the
 * owner's 1786 × 1000. The change's page with its pull request is `/design-change-review.html?state=page-pr`.
 *
 * Fixtures only. Nothing here ships — `design-project-automation.html` is not `index.html`, and no
 * route imports this module.
 */
import type { AppIntakeRead, TaskSourceSettingValue } from "@t3tools/client-runtime/data";
import type { ChangeStatus, LiveVersion } from "@t3tools/client-runtime/zerops";
import type { MateTaskSource } from "@t3tools/contracts";
import { StrictMode, useEffect, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";

import { TaskChapterView } from "~/components/zerops/MateTaskCard";
import {
  PoolLine,
  PoolLineHeld,
  ProjectAutomationView,
} from "~/components/zerops/projectAutomation/ProjectAutomation";
import type { PoolMate } from "~/components/zerops/automation/useProjectAutomation";
import type { SourceKind } from "~/components/zerops/automation/sourceKinds";
import { TaskSourcesView } from "~/components/zerops/projectAutomation/TaskSourcesPage";
import type { SourceControls } from "~/components/zerops/projectAutomation/boardView";
import { Button } from "~/components/ui/button";
import { Dialog } from "~/components/ui/dialog";
import {
  changeRowHolder,
  type BoardChangeOverview,
  type BoardChangeRow,
} from "~/components/zerops/projectAutomation/boardChanges.logic";
import { changeWorkPeople } from "@t3tools/client-runtime/zerops/work/workCard";
import { CHANGE_PRESS_WORDS } from "@t3tools/client-runtime/zerops/work/changePress";
import { changeByline } from "@t3tools/client-runtime/zerops/work/changeByline";
import type {
  BoardChangesView,
  BoardVerbs,
  BoardView,
} from "~/components/zerops/projectAutomation/boardView";
import type { ReleaseOffer } from "~/components/zerops/ZeropsReleaseVerb";
import { BoardPageView } from "~/components/zerops/projectAutomation/BoardPage";
import { BoardTop, SourcesPress } from "~/components/zerops/projectAutomation/BoardWay";
import { useWorkSheetWide } from "~/components/zerops/review/WorkSheet";
import { Page } from "~/components/ui/page";
import { boardOf, type BoardContext } from "~/components/zerops/projectAutomation/taskBoard.logic";
import {
  NewBoardTaskView,
  NewTaskPress,
  type NewTaskAt,
} from "~/components/zerops/projectAutomation/NewBoardTask";
import { useComposerDraftStore } from "~/composerDraftStore";
import { DraftId } from "~/composerDraftId";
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
import { boardTaskOffer, monthSpend, type BoardTaskOffer } from "@t3tools/client-runtime/data";
import { boardTaskOf, type HqAppTask, type HqTaskProgressState } from "@t3tools/shared/hqIntake";
import type { BoardMate, TaskReader } from "@t3tools/shared/zeropsPermissions";
import { roleAtLeast } from "@t3tools/shared/zeropsRoles";
import {
  connectionMissing,
  sourceRows,
} from "~/components/zerops/projectAutomation/projectAutomation.logic";
import {
  AppChannelView,
  AppIntakeView,
  AppSchedulesView,
  AppWebhooksView,
} from "~/components/zerops/projectAutomation/sourceForms";

import type { TaskSession } from "~/zerops/taskSession.logic";
import type { BoardFace } from "~/zerops/useBoardTasks";
import type { TakeCrew } from "~/zerops/crew/useBoardCrewGive";
import { takeMenu } from "~/components/zerops/projectAutomation/takeMenu.logic";
import { isModeState, MergingHarness } from "./projectMergingFixtures";
import { heard, neverHeard, notYet, sourceHooks } from "./taskSources.fixtures";
import "../index.css";

const params = new URLSearchParams(location.search);
const SOURCE_FORM = params.get("source") as SourceKind | null;
const MERGING = params.get("merging");
const STATE = params.get("state");
/** The section's width: the page's main column at the reference viewport is 871 px. */
const COLUMNS =
  params.get("width") === "871"
    ? "grid grid-cols-[minmax(0,871px)_minmax(0,1fr)] gap-10 bg-background p-8 text-foreground"
    : "grid grid-cols-[minmax(0,700px)_minmax(0,1fr)] gap-10 bg-background p-8 text-foreground";
const nothing = () => {};

const known = <T,>(held: T) => ({ state: "known", held, stale: false, checking: false }) as const;
function controls(setting: unknown, revealed: unknown = null) {
  return {
    read: { setting, action: { kind: "idle" }, revealed } as TaskSourceSettingValue<never>,
    write: nothing,
    again: nothing,
  };
}

const ADMIN: SourceControls = {
  onTakeFrom: nothing,
  onEdit: nothing,
  onReadAgain: nothing,
  onOpenSettings: nothing,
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
  ...hqFiled(patch.id, patch.title, patch.state, patch.change ?? null, patch.work),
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
/** HQ's Work on a task that went live with `since`, as the task's own record carries it. */
const liveWith = (number: number, since: string) => ({
  work: {
    key: `c:${String(number)}`,
    title: "Work title",
    state: "live" as const,
    stands: { stage: true, release: null, reason: null, liveIn: since, since },
  },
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
/** A title longer than its row's room beside its line: it takes the line's unused room, then is cut. */
const LONG_TITLE = task({
  id: "32",
  title:
    "Let people filter the plant list by light, water and pet safety, and keep their filters for the next visit and every device they sign in on",
  state: "working",
  mate: by(BO),
  startedAt: ago(25),
  spentUsd: 0.41,
  workedMs: 12 * 60_000,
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
/** Mara as HQ answers of her role: an owner or admin may act on any task. */
const reader = (roleCode: string): TaskReader => ({
  member: { userId: ME, roleCode, canCreateProjects: true },
  anyTask: roleAtLeast(roleCode, "ADMIN"),
});
/** Each task's verbs as the rules offer them to Mara in `roleCode`, her Mates `mates`. */
function offers(
  tasks: ReadonlyArray<HqAppTask>,
  roleCode: string,
  mates: ReadonlyArray<BoardMate> = MATES,
) {
  const byId = new Map(tasks.map((each) => [each.id, boardTaskOf(each)] as const));
  const who = reader(roleCode);
  // A New task's own rule, as the Board's head press reads it: wherever she develops.
  const put = roleAtLeast(roleCode, "BASIC_USER");
  return (taskId: string): BoardTaskOffer | undefined => {
    const board = byId.get(taskId);
    return board === undefined ? undefined : boardTaskOffer(who, board, mates, put);
  };
}
/**
 * Lark's crews as Take reads them: two that can take a task, the second ran last; one at work; one
 * whose builder's dev service is on a Draft.
 */
const LARK_CREWS: ReadonlyArray<TakeCrew> = [
  {
    crewId: "guestbook",
    name: "Guestbook crew",
    line: { kind: "give", off: null, need: null },
    current: true,
    held: null,
    meter: "plan",
    hasLead: true,
  },
  {
    crewId: "checkout",
    name: "Checkout crew",
    line: { kind: "give", off: null, need: null },
    current: true,
    held: null,
    meter: "plan",
    hasLead: true,
  },
  {
    crewId: "docs",
    name: "Docs crew",
    line: { kind: "work" },
    current: true,
    held: null,
    meter: "plan",
    hasLead: true,
  },
  {
    crewId: "check",
    name: "Check crew",
    line: { kind: "give", off: null, need: null },
    current: true,
    held: "appdev is on Draft #7's work",
    meter: "plan",
    hasLead: true,
  },
];
const VERBS: BoardVerbs = {
  offerOf: () => undefined,
  takeMenuOf: () => ({ kind: "menu", mates: [] }),
  pressOf: () => ({ kind: "idle" }),
  onAsk: nothing,
  onKeep: nothing,
  onStop: nothing,
  onTake: nothing,
  onGive: nothing,
  onRelease: nothing,
  onDone: nothing,
  onApprove: nothing,
  onDismiss: nothing,
  onRetry: nothing,
  onDropNeed: nothing,
  onPutBack: nothing,
  wordsOf: () => ({ kind: "reading" }),
  onWords: nothing,
  onWordsClose: nothing,
  onSaveWords: nothing,
};
/** "$9.12 of $50": the month's spend against the budget, as the head's meter reads it. */
function spendOf(words: string) {
  const [spent, budget] = words.split(" of ").map((figure) => Number(figure.replace("$", "")));
  return monthSpend({ spentThisMonthUsd: spent ?? 0, monthlyBudgetUsd: budget ?? null });
}

function board(
  tasks: ReadonlyArray<HqAppTask>,
  spend: string,
  more: {
    readonly pressOf?: BoardVerbs["pressOf"];
    /** Where each task's words stand in its panel: read by default. */
    readonly wordsOf?: BoardVerbs["wordsOf"];
    readonly live?: BoardContext["live"];
    /** Where a merged task's change stands in production; the shop's standings by default. */
    readonly released?: BoardContext["released"];
    /** Mara's role in the organization: what the rules offer her. */
    readonly role?: string;
    /** The application's Mates, whose each and what its server reads: where Mara's Take opens. */
    readonly mates?: ReadonlyArray<BoardMate>;
    /** Tasks Mara took whose brief waits in her Mate's main conversation behind its turn: HQ has heard no start. */
    readonly queued?: ReadonlyArray<string>;
    /** What goes to production next, which the Merged lane's heading offers (the Board's page only). */
    readonly release?: ReleaseOffer;
    /**
     * The tasks that wait on Mara, as HQ's Work says. By default, as HQ says it: the questions
     * their Mates ask her, the tasks she put.
     */
    readonly waiting?: ReadonlySet<string>;
    /** Whether HQ says the shop's work can reach Production (its tasks' `work.reach`): it does by default. */
    readonly reaches?: boolean;
    /** Mara's Mates' crews, by project, as Take offers them: none by default. */
    readonly crews?: Readonly<Record<string, ReadonlyArray<TakeCrew>>>;
    /** Mara's Mates at work now, which Take says take a task up next: none by default. */
    readonly working?: ReadonlySet<string>;
  } = {},
): BoardView {
  const offerOf = offers(tasks, more.role ?? "OWNER", more.mates);
  return {
    ...(more.release === undefined ? {} : { release: more.release }),
    read: {
      state: "known",
      board: boardOf(
        tasks.map((each) => {
          const task =
            more.queued?.includes(each.id) === true ? { ...each, startedAt: null } : each;
          return task.work === undefined
            ? task
            : { ...task, work: { ...task.work, reach: { production: more.reaches !== false } } };
        }),
        NOW,
        {
          appId: "plant-shop",
          live: more.live ?? LIVE,
          released: more.released ?? standingOf(),
          waitingTasks:
            more.waiting ??
            new Set(
              tasks.flatMap((each) =>
                each.state === "waiting" &&
                each.source?.kind === "conversation" &&
                each.source.putBy === ME
                  ? [each.id]
                  : [],
              ),
            ),
          viewerId: ME,
          personName: (userId) => PEOPLE[userId],
          viewerName: PEOPLE[ME],
          mateName: (projectId) => OWN_MATES[projectId]?.name,
          takenConversation: (taskId) =>
            more.queued?.includes(taskId) === true
              ? { environmentId: "env-lark", conversationId: "c-main" }
              : undefined,
          mateOpens: (projectId) => OPENS_FOR_ME.has(projectId),
        },
      ),
    },
    spend: spendOf(spend),
    onReadAgain: nothing,
    onOpen: nothing,
    onOpenConversation: nothing,
    onOpenCrew: nothing,
    faceOf,
    verbs: {
      ...VERBS,
      offerOf,
      takeMenuOf: (taskId) =>
        takeMenu({
          takeInto: offerOf(taskId)?.takeInto ?? [],
          mateName: (projectId) => OWN_MATES[projectId]?.name ?? "Your Mate",
          faceOf: (projectId) => OWN_MATES[projectId],
          working: (projectId) => more.working?.has(projectId) === true,
          stopped: () => false,
          crewsOf: (projectId) => more.crews?.[projectId],
        }),
      pressOf: more.pressOf ?? VERBS.pressOf,
      wordsOf: more.wordsOf ?? VERBS.wordsOf,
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
  // Rhea took it into her Mate first and put it back, then into one that left the project; Mara took it into Lark.
  history: [
    { kind: "taken", at: ago(DAY), by: RHEA, mateProjectId: "p-moss" },
    { kind: "released", at: ago(5 * HOUR), by: RHEA },
    { kind: "taken", at: ago(4 * HOUR), by: RHEA, mateProjectId: "p-moss" },
    { kind: "released", at: ago(3 * HOUR) },
    { kind: "taken", at: ago(2 * HOUR), by: ME, mateProjectId: "p-lark" },
  ],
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
  history: [{ kind: "taken", at: ago(6 * DAY), by: RHEA, mateProjectId: "p-moss" }],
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
  history: [{ kind: "taken", at: ago(DAY), by: ME, mateProjectId: "p-quill" }],
  startedAt: ago(DAY),
  changes: [47],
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
  history: [{ kind: "taken", at: ago(5 * HOUR), by: RHEA, mateProjectId: "p-moss" }],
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
/** The greenhouse pick-up while Sol works on it, no question asked: its putter tells Sol. */
const PICKUP_WORKING: HqAppTask = {
  ...PICKUP,
  state: "working",
  detail: null,
  history: [],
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
/** The whole Board, the repotting guide one Mara's Lark could not begin, as HQ says it. */
const NOT_BEGUN: ReadonlyArray<HqAppTask> = BOARD_TASKS.map((each) =>
  each.id === REPOT.id
    ? {
        ...each,
        startedAt: null,
        stands: {
          word: "not-begun",
          label: "Not begun",
          line: "Lark could not begin it: Claude Code’s login on this project no longer works. Sign in again.",
          tone: "danger",
          moving: false,
          since: ago(2 * HOUR),
          seen: ago(3),
        },
      }
    : each,
);
/** The whole Board, the wishlist finished by Mara while its change is still open. */
const DONE_OPEN: ReadonlyArray<HqAppTask> = BOARD_TASKS.map((each) =>
  each.id === WISHLIST.id ? { ...each, state: "review", stored: "done" } : each,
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
  stands: notYet,
};
const madeHook = {
  ...sourceHooks[0],
  id: "w3",
  name: "Sentry",
  url: "https://example.test/w3",
  stands: neverHeard,
};
const SOURCES = (waiting: number) =>
  sourceRows({
    intake: { repo: SHOP, label: "mate", waiting, health: null },
    slack: known({ channel: { appId: "plant-shop", channelId: "C042", channel: "shop-requests" } }),
    discord: known({ channel: null }),
    webhooks: known([]),
    schedules: known([]),
    slackConnected: true,
    discordConnected: true,
  });
/** Eight sources, Discord not connected to the organization. */
const EIGHT = sourceRows({
  intake: {
    repo: SHOP,
    label: "mate",
    waiting: 1,
    health: null,
    approval: "outside",
    stands: heard,
  },
  slack: known({
    channel: {
      appId: "plant-shop",
      channelId: "C042",
      channel: "shop-requests",
      approval: "none",
      stands: heard,
    },
  }),
  discord: known({
    channel: { appId: "plant-shop", channelId: "D7", channel: "greenhouse", stands: neverHeard },
  }),
  webhooks: known(sourceHooks),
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
  schedules: { state: "failed", words: "No answer right now." },
  slackConnected: false,
  discordConnected: false,
});

const BUSY_POOL = [on(SOL, DATES.title), on(PIM, ROUNDING.title, true)];

/** The next release as the Board's page reads it (`useReleaseOffer`). */
const offer = (patch: Partial<ReleaseOffer>): ReleaseOffer => ({
  offered: true,
  releasing: false,
  failed: undefined,
  tag: "v0.4.2",
  reason: undefined,
  onReview: nothing,
  ...patch,
});
const RELEASE_READY = offer({ carries: 3 });
/** A reader who can't release asks for it, then reads that they did (`releaseAskOf`). */
const RELEASE_MAY_ASK = offer({ offered: false, ask: "may" });
const RELEASE_ASKED = offer({ offered: false, ask: "asked" });
const RELEASE_GOING = offer({ offered: false, releasing: true, inFlight: "v0.4.2" });
/** A roll back on its way: HQ's v0.4.3 puts v0.4.1 back. */
const ROLLBACK_GOING = offer({
  offered: false,
  releasing: true,
  inFlight: "v0.4.3",
  standing: { inFlight: "v0.4.3", rollsBackTo: "v0.4.1" },
});
/** HQ's words on its gate, as it writes them (`gateOf`): open, and closed. */
const RELEASE_FROM_ROOT = offer({
  carries: 19,
  tag: "v0.1.31",
  note: "Mate can't tell which of these Production already has · a release takes everything merged",
});
const RELEASE_NOT_RUN = offer({
  offered: false,
  reason:
    "Production runs only dakar · the merged changes are in firma, medusa and nextstore, which it does not run.",
});
const BUSY_TASKS = [...QUEUE, DATES, ROUNDING, SORT, IMAGES, GUIDES];

/**
 * A small shop's Board around one release: a task Mara took into Lark that waits in the Backlog,
 * one Lark is on, three merged waiting for v0.4.2 and one that went live with v0.4.1. `released`
 * puts the three in Merged, or, once v0.4.2 went out, in Live with it.
 */
const releaseBoardTasks = (released: boolean): ReadonlyArray<HqAppTask> => [
  task({
    id: "73",
    title: "Remember the last address at checkout",
    state: "taken",
    createdAt: ago(40),
    ...putFrom(ME, "p-lark", "Remember the last address at checkout"),
    taker: { kind: "person", userId: ME, mateProjectId: "p-lark" },
    takenAt: ago(20),
    history: [{ kind: "taken", at: ago(20), by: ME, mateProjectId: "p-lark" }],
    // Taken into Lark, next after its gift notes: HQ's Work has it not started.
    work: { key: "t:73", title: "Work title", state: "notStarted", stands: null },
  }),
  task({
    id: "74",
    title: "Add gift notes at checkout",
    state: "taken",
    createdAt: ago(3 * HOUR),
    ...putFrom(ME, "p-lark", "Add gift notes at checkout"),
    taker: { kind: "person", userId: ME, mateProjectId: "p-lark" },
    takenAt: ago(16),
    history: [{ kind: "taken", at: ago(16), by: ME, mateProjectId: "p-lark" }],
    startedAt: ago(16),
  }),
  ended(
    "70",
    "Offer gift wrapping at checkout",
    SOL,
    "merged",
    released ? 3 * HOUR : 2 * HOUR,
    0.42,
    { ...pr(70), ...(released ? liveWith(70, "v0.4.2") : {}) },
  ),
  ended(
    "71",
    "Move the newsletter sign-up to the footer",
    PIM,
    "merged",
    released ? 5 * HOUR : 4 * HOUR,
    0.18,
    { ...pr(71), ...(released ? liveWith(71, "v0.4.2") : {}) },
  ),
  ended(
    "72",
    "Serve plant photos in smaller sizes",
    WREN,
    "merged",
    released ? 7 * HOUR : 6 * HOUR,
    0.27,
    { ...pr(72), ...(released ? liveWith(72, "v0.4.2") : {}) },
  ),
  ended("69", "Show opening hours", SOL, "merged", 2 * DAY, 0.12, {
    ...pr(69),
    ...liveWith(69, "v0.4.1"),
  }),
];
const releaseStandings = (released: boolean) =>
  standingOf(
    released
      ? { 69: "live", 70: "live", 71: "live", 72: "live" }
      : { 69: "live", 70: "waiting", 71: "waiting", 72: "waiting" },
  );
/** The versions production ran, newest first, as `liveVersions` reads them from the release history. */
const releaseVersions = (released: boolean): ReadonlyArray<LiveVersion> => [
  ...(released
    ? [
        {
          tag: "v0.4.2",
          live: true,
          when: "Production runs it, released an hour ago",
          at: "2026-12-03T10:00:00Z",
        },
      ]
    : []),
  {
    tag: "v0.4.1",
    live: !released,
    when: released ? "Released 2 days ago" : "Production runs it, released 2 days ago",
    at: "2026-12-01T10:00:00Z",
  },
  {
    tag: "v0.4.0",
    live: false,
    when: "Released 5 days ago",
    at: "2026-11-28T10:00:00Z",
  },
];
const releaseBoard = (released: boolean, release?: ReleaseOffer): BoardView => ({
  ...board(releaseBoardTasks(released), "$9.12 of $50", {
    live: new Map(),
    released: releaseStandings(released),
    ...(release === undefined ? {} : { release }),
  }),
  versions: releaseVersions(released),
  mainHistory: [{ appId: "g-1", repo: "shop" }],
});

/**
 * Presses `trigger` once the page shows, as the reader would with the pointer: Live's version
 * picker by default.
 */
function OpenVersions({
  children,
  trigger: selector = '[aria-label^="Live, "]',
}: {
  readonly children: ReactNode;
  readonly trigger?: string;
}) {
  // On the next frame, cancelled with the effect: StrictMode's second run would close it again.
  // A pointer's press, not `click()`: a press with no pointer opens it as the keyboard does, its
  // first row focused and that row's tooltip open.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const trigger = document.querySelector<HTMLElement>(selector);
      const press = { bubbles: true, cancelable: true, button: 0, detail: 1 } as const;
      const pointer = { ...press, pointerType: "mouse", isPrimary: true } as const;
      trigger?.dispatchEvent(new PointerEvent("pointerdown", pointer));
      trigger?.dispatchEvent(new MouseEvent("mousedown", press));
      trigger?.dispatchEvent(new PointerEvent("pointerup", pointer));
      trigger?.dispatchEvent(new MouseEvent("mouseup", press));
      trigger?.dispatchEvent(new MouseEvent("click", press));
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [selector]);
  return children;
}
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
    id: "task-sources",
    title: "Task sources: the Board's page for them, each source a row, Add… offering every kind",
    view: <TaskSourcesView admin={ADMIN} onBoard={nothing} sources={EIGHT} />,
  },
  {
    id: "task-sources-none",
    title: "Task sources with none yet: what a source does, over the kinds to pick from",
    view: (
      <TaskSourcesView admin={ADMIN} onBoard={nothing} sources={{ rows: [], withheld: false }} />
    ),
  },
  {
    id: "task-sources-disconnected",
    title: "Task sources while Slack is not connected and schedules could not be read",
    view: <TaskSourcesView admin={ADMIN} onBoard={nothing} sources={DISCONNECTED} />,
  },
  {
    id: "task-sources-reader",
    title: "Task sources to a reader: only what HQ lets them read, and that others see more",
    view: (
      <TaskSourcesView
        admin={undefined}
        onBoard={nothing}
        sources={{ rows: SOURCES(1).rows.slice(0, 1), withheld: true }}
      />
    ),
  },
  {
    id: "new-task",
    title: "An empty Board: New task in its head, no automated Mate, then where tasks come from",
    view: <Automation board={board([], "$0.00 of $50")} pool={[]} />,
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
      "for-crew",
      "already",
      "checking",
      "may-not",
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
      "for-crew":
        "New task from a crew's Give it a task: the same dialog, its press gives it to the crew",
      already: "New task pressed again after its task was made: the draft stays, Open task beside",
      checking: "New task whose answer was lost: Mate asks what became of it",
      "may-not": "New task whose writer may no longer put: the draft kept, the held press says why",
    }[state],
    view: <NewTask state={state} />,
  })),
  {
    id: "board",
    title: "The Board: put from conversations, taken by people, every lane (Mara, an Owner, reads)",
    view: <Automation board={board(BOARD_TASKS, "$9.12 of $50", { live: BOARD_LIVE })} />,
  },
  {
    id: "take-press",
    title: "Take on a Backlog task: Mara's one Mate it may go into, with no crew, takes it at once",
    view: (
      <Automation
        board={board(BOARD_TASKS, "$9.12 of $50", {
          live: BOARD_LIVE,
          mates: MATES.filter((mate) => mate.projectId !== "p-quill"),
        })}
      />
    ),
  },
  {
    id: "take-crews",
    title:
      "Take's menu: each of Mara's Mates, under Lark every crew, the two that can take a task and, off with why, one at work and one whose dev service is on a Draft, and what their task may use",
    view: (
      <OpenVersions trigger='[aria-label$="” into…"]'>
        <Automation
          board={board(BOARD_TASKS, "$9.12 of $50", {
            live: BOARD_LIVE,
            crews: { "p-lark": LARK_CREWS },
          })}
        />
      </OpenVersions>
    ),
  },
  {
    id: "take-busy",
    title:
      "Take's menu while Lark is at work: its face at work with Up next, its crew at work listed off with why, Quill free",
    view: (
      <OpenVersions trigger='[aria-label$="” into…"]'>
        <Automation
          board={board(BOARD_TASKS, "$9.12 of $50", {
            live: BOARD_LIVE,
            crews: { "p-lark": LARK_CREWS.filter(({ line }) => line.kind === "work") },
            working: new Set(["p-lark"]),
          })}
        />
      </OpenVersions>
    ),
  },
  ...(
    [
      [
        "board-release",
        "The next release waiting: Release v0.4.2 after the Merged lane's heading, over its tasks",
        RELEASE_READY,
      ],
      [
        "board-release-going",
        "The release on its way: Releasing… after the Merged lane's heading",
        RELEASE_GOING,
      ],
      [
        "board-rollback-going",
        "A roll back on its way: Rolling back… after the Merged lane's heading",
        ROLLBACK_GOING,
      ],
      [
        "board-release-none",
        "Every merged change live: no release waits, so the Merged lane's heading offers none",
        undefined,
      ],
      [
        "board-release-unknown",
        "Production's content unknown: HQ's words beside Release v0.1.31, a release takes everything merged",
        RELEASE_FROM_ROOT,
      ],
      [
        "board-release-not-run",
        "Merges only in parts Production does not run: HQ's words in Release's place, naming the parts",
        RELEASE_NOT_RUN,
      ],
    ] as const
  ).map(([id, title, release]) => ({
    id,
    title,
    view: (
      <Automation
        board={board(BOARD_TASKS, "$9.12 of $50", {
          live: BOARD_LIVE,
          ...(release === undefined ? {} : { release }),
        })}
      />
    ),
  })),
  {
    id: "board-live",
    title:
      "Live: the tasks whose change runs in production, this week's first and the earlier ones asked for; Merged above it, Done below",
    view: <Automation board={board([...FOURTEEN, TAGS], "$9.12 of $50")} />,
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
        board={board(FOURTEEN, "$9.12 of $50", { released: standingOf({ 36: "merged" }) })}
      />
    ),
  },
  {
    id: "board-merged-outside",
    title:
      "Production deployed outside Mate, or none yet: the flow ends at merge, so merged tasks stand under Merged, the last lane; no Live",
    view: <Automation board={board(FOURTEEN, "$9.12 of $50", { released: () => "final" })} />,
  },
  {
    id: "board-direct",
    title:
      "Tasks put on the Board itself: by whom, no way back; Take only into Lark, whose server reads them",
    view: <Automation board={board(DIRECT_TASKS, "$4.20 of $50", { live: DIRECT_LIVE })} />,
  },
  {
    id: "board-needs",
    title:
      "Needs: a plan's tasks held on the one at work, one whose need broke, one queued once its need merged",
    view: <Automation board={board(NEEDS_TASKS, "$9.12 of $50", { live: new Map() })} />,
  },
  {
    id: "board-answer",
    title: "A direct put waiting on you: its question and your answer in its row",
    view: <Automation board={board([LABELS, PICKUP], "$4.20 of $50", { live: DIRECT_LIVE })} />,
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
      />
    ),
  },
  {
    id: "board-presses",
    title: "Presses: a Take under way and a Stop asking",
    view: (
      <Automation
        board={board(BOARD_TASKS, "$9.12 of $50", {
          live: BOARD_LIVE,
          pressOf: (id) =>
            id === GIFT_WRAP.id
              ? { kind: "working", words: "Taking it…" }
              : id === STALE.id
                ? { kind: "asking" }
                : { kind: "idle" },
        })}
      />
    ),
  },
  {
    id: "board-press-checking",
    title: "A Take whose answer was lost, and a Try again pressed after the task failed anew",
    view: (
      <Automation
        board={board(BOARD_TASKS, "$9.12 of $50", {
          live: BOARD_LIVE,
          pressOf: (id) =>
            id === GIFT_WRAP.id
              ? { kind: "working", words: CHANGE_PRESS_WORDS.checking }
              : id === STALE.id
                ? {
                    kind: "refused",
                    words: "This task failed again. Check the latest failure.",
                  }
                : { kind: "idle" },
        })}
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
      />
    ),
  },
  {
    id: "idle",
    title: "Idle: nothing queued, a few finished",
    view: <Automation board={board([SORT, IMAGES, GUIDES], "$6.44 of $50")} />,
  },
  {
    id: "busy",
    title: "At work: one Mate working, one asking, two tasks queued",
    view: <Automation board={board(BUSY_TASKS, "$7.94 of $50")} />,
  },
  {
    id: "failed",
    title: "A failure: one task failed, one was stopped, one has an open change",
    view: <Automation board={board([SORT, CATALOGUE, PRICE, RENAME, GUIDES], "$9.74 of $50")} />,
  },
  {
    id: "long",
    title:
      "A long list: fourteen finished, five shown until the rest are opened; a title longer than its row",
    view: <Automation board={board([SEARCH, LONG_TITLE, ...FOURTEEN], "$21.40 of $50")} />,
  },
  {
    id: "first",
    title: "First run: no tasks or sources yet",
    view: <Automation board={board([], "$0.00 of $50")} />,
  },
  {
    id: "sources",
    title: "Several sources: eight, one not connected",
    view: <Automation board={board([SORT, IMAGES], "$6.44 of $50")} />,
  },
  {
    id: "asking",
    title: "Stop pressed: it asks in the row",
    view: (
      <Automation
        board={board(BUSY_TASKS, "$7.94 of $50", {
          pressOf: (id) => (id === DATES.id ? { kind: "asking" } : { kind: "idle" }),
        })}
      />
    ),
  },
  {
    id: "stopping",
    title: "A task stopping, a queued task's Stop refused",
    view: (
      <Automation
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
      />
    ),
  },
  {
    id: "reading",
    title: "The board while it reads",
    view: (
      <Automation
        board={{
          ...board([], "$7.94 of $50"),
          read: { state: "reading" },
        }}
      />
    ),
  },
  {
    id: "unread",
    title: "The board's read failed",
    view: (
      <Automation
        board={{
          ...board([], "$7.94 of $50"),
          read: {
            state: "failed",
            words: "Couldn’t read its tasks: No answer right now.",
          },
        }}
      />
    ),
  },
  {
    id: "empty",
    title: "Nothing set up yet",
    view: <Automation board={board([], "$0.00 of $50")} pool={[]} />,
  },
  {
    id: "disconnected",
    title: "Slack not connected, a source's read failed",
    view: <Automation board={board([], "$0.00 of $50")} pool={[]} />,
  },
  {
    id: "sources-reading",
    title: "Its sources still read",
    view: <Automation board={board([], "$0.00 of $50")} pool={[]} />,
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
      board={board(FOURTEEN, "$9.12 of $50", {
        released: standingOf({ 38: live ? "live" : "waiting" }),
      })}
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
      open={null}
      view={board(
        BOARD_TASKS.map((each) => (each.id === GIFT_WRAP.id ? moved : each)),
        "$9.12 of $50",
        { live: BOARD_LIVE },
      )}
    />
  );
}

/**
 * The Board's moves, played a step at a time from the menu's stand-in, the repotting guide open in
 * its sheet: Mark done (its press, or the step) moves it from In progress to Done 700 ms later, as
 * HQ answers; then Sol's change goes to In review (its lane's first row), on to Merged (the lane
 * empties), the sorting goes live (Live's first row); Reload paints what the client held, then the fresh read
 * 700 ms later drops Live's one row and a row of In progress; Many puts 25 tasks on at once.
 */
const MOTION_STEPS = [
  "Start",
  "Mark done",
  "To In review",
  "In review empties",
  "Live's first row",
  "Fresh read lands",
  "Many at once",
] as const;
const MANY: ReadonlyArray<HqAppTask> = Array.from({ length: 25 }, (_, index) =>
  task({
    id: String(100 + index),
    title: `Care sheet for plant ${String(index + 1)}`,
    state: "queued",
    position: index + 4,
    createdAt: ago(2),
    link: null,
  }),
);
function motionTasks(step: number): ReadonlyArray<HqAppTask> {
  return BOARD_TASKS.flatMap((each): ReadonlyArray<HqAppTask> => {
    if (each.id === REPOT.id && step >= 1) return [{ ...each, state: "done", endedAt: ago(0) }];
    if (step >= 5 && (each.id === SORT.id || each.id === STALE.id)) return [];
    if (each.id === GUIDES.id && step >= 6) return [each, ...MANY];
    return [each];
  });
}
/** Sol's change on the footer at `step`: built, ready to merge, then merged and on Stage. */
function motionChanges(step: number): BoardChangesView {
  const change = grammarChange({
    number: 63,
    title: "Tidy the footer links",
    mate: SOL.projectId,
    who: "Sol",
    state: step < 2 ? "making" : step === 2 ? "checked" : "merged",
    place: step < 2 ? "draft" : step === 2 ? "preview" : "stage",
    kind: step < 3 ? "open" : "arrived",
    word: step < 2 ? "building" : step === 2 ? "ready to merge" : "on Stage",
    ...(step < 2
      ? { next: { who: "mate", move: "wait-build" } }
      : step === 2
        ? { next: { who: "mergers", move: "merge" } }
        : {}),
    minutes: 10,
  });
  return {
    ...GRAMMAR_CHANGES,
    read: {
      state: "known",
      sections: {
        inProgress: step < 2 ? [change] : [],
        inReview: step === 2 ? [change] : [],
        dropped: [],
        merged: step < 3 ? [] : [{ ...change, release: "waiting" }],
      },
    },
  };
}
function BoardMotionPage() {
  const [step, setStep] = useState(0);
  // A remount paints what the client held, then the fresh read lands.
  const [mount, setMount] = useState(0);
  const go = (next: number) => {
    if (next !== 5) {
      setStep(next);
      return;
    }
    setStep(4);
    setMount((at) => at + 1);
    setTimeout(() => {
      setStep(5);
    }, 700);
  };
  const view = board(motionTasks(step), "$9.12 of $50", {
    live: BOARD_LIVE,
    released: standingOf({ 38: step >= 4 ? "live" : "waiting" }),
  });
  const verbs = view.verbs;
  return (
    <BoardPageAt
      changes={motionChanges(step)}
      aside={
        <ol className="m-0 grid list-none gap-1 p-6">
          {MOTION_STEPS.map((name, index) => (
            <li key={name}>
              <Button
                data-motion-step={index}
                onClick={() => {
                  go(index);
                }}
                size="sm"
                variant={index === step ? "secondary" : "ghost"}
              >
                {name}
              </Button>
            </li>
          ))}
        </ol>
      }
      key={mount}
      open={REPOT.id}
      view={
        verbs === undefined
          ? view
          : {
              ...view,
              verbs: {
                ...verbs,
                onDone: () => {
                  setTimeout(() => {
                    setStep((at) => Math.max(at, 1));
                  }, 700);
                },
              },
            }
      }
    />
  );
}

/** The reader the harness's rows name people for: Mara, and each change's Mate by its face. */
const bylineReader = (mate: string) => ({
  userId: ME,
  person: (id: string) => PEOPLE[id],
  mateName: faceOf(mate)?.name ?? "Its Mate",
});

/** One of the shop's open changes that asks Mara, as the Board's box reads it. */
const waitingChange = (
  number: number,
  title: string,
  mateProjectId: string,
  who: string,
  place: NonNullable<ChangeStatus["place"]>,
  short: string,
  move: string | undefined,
  stuck = false,
): BoardChangeRow => ({
  pull: {
    repos: [{ repo: "shop" }],
    number,
    title,
    kind: "code",
    mateProjectId,
    url: undefined,
    merged: false,
    mergedAt: undefined,
    baseBranch: "main",
    line: `shop #${String(number)}`,
    updatedAt: ago(40),
  },
  title,
  state: place === "draft" ? "making" : "checked",
  holder: { kind: "person", userId: ME, name: "you" },
  who,
  byline: changeByline({ authorUserId: ME }, bylineReader(mateProjectId)),
  numberLabel: `#${String(number)}`,
  status: {
    place,
    kind: stuck ? "stuck" : "asks",
    word: short,
    sentence: `${title} · ${PLACES[place]} · ${short}`,
  },
  button: "Review",
  tone: stuck ? "failed" : "your-turn",
  ...(move === undefined ? {} : { move }),
});
/** Three of the shop's changes that ask Mara, each in its stop's lane: a merge, a conflict, a Draft. */
const WAITING_CHANGES = {
  read: {
    state: "known" as const,
    sections: {
      inProgress: [
        waitingChange(
          59,
          "Show care tips on each plant",
          "p-lark",
          "You",
          "draft",
          "ready",
          "Accept it",
        ),
      ],
      inReview: [
        waitingChange(
          47,
          WISHLIST.title,
          "p-quill",
          "You",
          "preview",
          "ready to merge",
          "Merge it",
        ),
        waitingChange(
          56,
          "Fix the search on phones",
          SOL.projectId,
          "Sol",
          "preview",
          "conflicts with the merged code",
          undefined,
          true,
        ),
      ],
      dropped: [],
      merged: [],
    },
  },
  appId: "plant-shop",
  mateOf: (projectId: string) => {
    const face = faceOf(projectId);
    return face === undefined ? undefined : { name: face.name, tint: face.tint, shape: face.shape };
  },
  onOpenChange: nothing,
  onReconnectGithub: nothing,
};

/**
 * Four checked changes GitHub's lost connection holds, each asking Mara to reconnect it — the
 * review lane says the cause and its one press once, its rows do not — beside a Draft that asks
 * her own Accept in its lane.
 */
const githubHeld = (number: number, title: string, mateProjectId: string, who: string) => ({
  ...waitingChange(number, title, mateProjectId, who, "preview", "can’t merge", undefined, true),
  need: "reconnect" as const,
});
const HELD_CHANGES: BoardChangesView = {
  ...WAITING_CHANGES,
  read: {
    state: "known",
    sections: {
      inProgress: [
        {
          ...waitingChange(
            64,
            "Mark plants that are safe for pets",
            "p-lark",
            "You",
            "draft",
            "ready",
            undefined,
          ),
          need: "accept",
        },
      ],
      inReview: [
        githubHeld(52, "Remember the basket between visits", "p-quill", "You"),
        githubHeld(53, "Show the delivery day before paying", "p-lark", "You"),
        githubHeld(57, "Let buyers add a card message", SOL.projectId, "Sol"),
        githubHeld(58, "Group pots by size on the shop page", "p-quill", "You"),
      ],
      dropped: [],
      merged: [],
    },
  },
} satisfies BoardChangesView;

/** One change waiting for the reader, the merge of `WAITING_CHANGES`, beside the Mates' questions. */
const ONE_WAITING_CHANGE: BoardChangesView = {
  ...WAITING_CHANGES,
  read: {
    state: "known",
    sections: {
      ...WAITING_CHANGES.read.sections,
      inProgress: [],
      inReview: WAITING_CHANGES.read.sections.inReview.slice(0, 1),
    },
  },
};

/**
 * A busy shop's Board in one grammar, every lane at once. The box: Wren's question to Mara and a
 * Draft that asks her to accept it. Working on: tasks Lark, Sol and Rhea's Moss have, a Draft Quill
 * is building, and a Draft that waits on Rhea. Checked: the wishlist task and its change as one row,
 * waiting for any merger, and a change that conflicts with main. Not started: the queue and a task
 * that waits for another. Merged and Live: work nothing more is asked of. Done: work that ended
 * without its code reaching main. Who holds each change is the client layer's answer
 * (`changeWorkPeople`) to what HQ names next.
 */

const grammarChange = (input: {
  readonly number: number;
  readonly title: string;
  readonly mate: string;
  readonly who: string;
  readonly state: BoardChangeRow["state"];
  readonly place: NonNullable<ChangeStatus["place"]>;
  readonly kind: ChangeStatus["kind"];
  readonly word: string;
  readonly next?: NonNullable<BoardChangeRow["pull"]["next"]>;
  readonly asks?: string;
  readonly stuck?: boolean;
  readonly minutes: number;
  /** Who asked for it; absent: the reader, `null`: nobody, its Mate's own. */
  readonly author?: string | null;
  readonly acceptedBy?: string;
  readonly mergedBy?: string;
}): BoardChangeRow => {
  const merged = input.state === "merged" || input.state === "live";
  const facts = {
    authorUserId: input.author === undefined ? ME : input.author,
    ...(input.acceptedBy === undefined
      ? {}
      : {
          acceptedVersion: {
            number: 1,
            title: input.title,
            acceptedAt: ago(input.minutes),
            acceptedBy: input.acceptedBy,
          },
        }),
    ...(input.mergedBy === undefined ? {} : { mergedBy: input.mergedBy }),
  };
  return {
    pull: {
      repos: [{ repo: "shop" }],
      number: input.number,
      title: input.title,
      kind: "code",
      mateProjectId: input.mate,
      url: undefined,
      merged,
      mergedAt: merged ? ago(input.minutes) : undefined,
      baseBranch: "main",
      line: `shop #${String(input.number)}`,
      updatedAt: ago(input.minutes),
      ...(input.next === undefined ? {} : { next: input.next }),
      ...facts,
    },
    byline: changeByline(facts, bylineReader(input.mate)),
    title: input.title,
    state: input.state,
    // Merged and live work holds nobody, as the Board's landed rows say (`overviewSections`).
    holder: merged
      ? { kind: "nobody" }
      : changeRowHolder(
          changeWorkPeople(
            { next: input.next },
            { accept: false, merge: false, waits: input.asks !== undefined },
            { userId: ME, person: (id) => PEOPLE[id], mateName: faceOf(input.mate)?.name ?? "" },
          ).holder,
          { userId: ME },
        ),
    who: input.who,
    numberLabel: `#${String(input.number)}`,
    status: {
      place: input.place,
      kind: input.kind,
      word: input.word,
      sentence: `${input.title} · ${PLACES[input.place]} · ${input.word}`,
    },
    button: input.asks === undefined ? undefined : "Review",
    tone:
      input.stuck === true
        ? "failed"
        : input.asks !== undefined
          ? "your-turn"
          : input.kind === "building"
            ? "busy"
            : "quiet",
    ...(input.asks === undefined ? {} : { move: input.asks }),
  };
};
const CARE_TIPS = grammarChange({
  number: 59,
  title: "Show care tips on each plant",
  mate: "p-lark",
  who: "You",
  state: "making",
  place: "draft",
  kind: "asks",
  word: "ready",
  asks: "Accept it",
  minutes: 20,
});
const GRAMMAR_CHANGES: BoardChangesView = {
  read: {
    state: "known",
    sections: {
      inProgress: [
        CARE_TIPS,
        grammarChange({
          number: 61,
          title: "Tidy the footer links",
          mate: "p-quill",
          who: "You",
          state: "making",
          place: "draft",
          kind: "building",
          word: "building",
          next: { who: "mate", move: "wait-build" },
          minutes: 5,
        }),
        grammarChange({
          number: 62,
          title: "Add care reminders by e-mail",
          mate: "p-moss",
          who: "Rhea",
          state: "making",
          place: "draft",
          kind: "open",
          word: "ready",
          next: { who: [RHEA], move: "accept" },
          minutes: 50,
        }),
      ],
      inReview: [
        grammarChange({
          number: 47,
          title: "Wishlist",
          mate: "p-quill",
          who: "You",
          state: "checked",
          place: "preview",
          kind: "open",
          word: "ready to merge",
          next: { who: "mergers", move: "merge" },
          minutes: 90,
        }),
        grammarChange({
          number: 56,
          title: "Fix the search on phones",
          mate: SOL.projectId,
          who: "Sol",
          state: "checked",
          place: "preview",
          kind: "stuck",
          word: "conflicts with the merged code",
          next: { who: "mate", move: "merge-main" },
          stuck: true,
          minutes: 2 * HOUR,
        }),
      ],
      dropped: [],
      merged: [
        {
          ...grammarChange({
            number: 57,
            title: "Show the watering schedule on each plant",
            mate: WREN.projectId,
            who: "Wren",
            state: "merged",
            place: "stage",
            kind: "arrived",
            word: "on Stage",
            minutes: 3 * HOUR,
          }),
          release: "waiting",
        },
      ],
    },
  },
  appId: "plant-shop",
  mateOf: (projectId) => {
    const face = faceOf(projectId);
    return face === undefined ? undefined : { name: face.name, tint: face.tint, shape: face.shape };
  },
  onOpenChange: nothing,
  onReconnectGithub: nothing,
};

/**
 * Who each change is by, shaped as a real application's list stands (In progress one, In review one,
 * Merged five, Stopped one): one person's own work, a colleague's merged by another, accepted by one
 * and merged by a third, and a Mate's own with no person behind it.
 */
const BYLINE_SECTIONS: BoardChangeOverview = {
  inProgress: [
    grammarChange({
      number: 69,
      title: "Design kit pages scroll; the kit shows a two-paragraph thought",
      mate: "p-lark",
      who: "Ivo",
      author: "u-ivo",
      state: "making",
      place: "draft",
      kind: "open",
      word: "Ready to accept",
      next: { who: ["u-ivo"], move: "accept" },
      minutes: 40,
    }),
  ],
  inReview: [
    grammarChange({
      number: 86,
      title: "Project page: Publishing, Previews, Mates and Access redesign",
      mate: "p-moss",
      who: "Rhea",
      author: RHEA,
      acceptedBy: RHEA,
      state: "checked",
      place: "preview",
      kind: "stuck",
      word: "Check didn't pass",
      stuck: true,
      minutes: 3 * HOUR,
    }),
  ],
  merged: [
    {
      ...grammarChange({
        number: 101,
        title: "Mine / All switch at the top of the project list",
        mate: "p-lark",
        who: "You",
        acceptedBy: ME,
        mergedBy: ME,
        state: "merged",
        place: "stage",
        kind: "arrived",
        word: "merged",
        minutes: 2 * HOUR,
      }),
      release: "waiting" as const,
    },
    {
      ...grammarChange({
        number: 92,
        title: "Persona fits a phone's composer",
        mate: "p-lark",
        who: "Ivo",
        author: "u-ivo",
        acceptedBy: "u-ivo",
        mergedBy: "u-ivo",
        state: "merged",
        place: "stage",
        kind: "arrived",
        word: "merged",
        minutes: 5 * HOUR,
      }),
      release: "waiting" as const,
    },
    {
      ...grammarChange({
        number: 85,
        title: "New Mate notice asks for any AI subscription",
        mate: "p-moss",
        who: "Rhea",
        author: RHEA,
        acceptedBy: RHEA,
        mergedBy: "u-ivo",
        state: "merged",
        place: "stage",
        kind: "arrived",
        word: "merged",
        minutes: 9 * HOUR,
      }),
      release: "waiting" as const,
    },
    {
      ...grammarChange({
        number: 72,
        title: "Sidebar layout tweaks",
        mate: "p-moss",
        who: "Rhea",
        author: RHEA,
        acceptedBy: "u-ivo",
        mergedBy: ME,
        state: "merged",
        place: "stage",
        kind: "arrived",
        word: "merged",
        minutes: 20 * HOUR,
      }),
      release: "waiting" as const,
    },
    {
      ...grammarChange({
        number: 95,
        title: "Bring HQ main in step with GitHub main",
        mate: WREN.projectId,
        who: "Wren",
        author: null,
        state: "merged",
        place: "stage",
        kind: "arrived",
        word: "merged",
        minutes: 26 * HOUR,
      }),
      release: "waiting" as const,
    },
  ],
  dropped: [
    grammarChange({
      number: 82,
      title: "Hand work off from any conversation to a crewmate",
      mate: WREN.projectId,
      who: "Wren",
      author: null,
      state: "ended",
      place: "draft",
      kind: "open",
      word: "Dropped",
      minutes: 30 * HOUR,
    }),
  ],
};
const BYLINE_CHANGES: BoardChangesView = {
  ...GRAMMAR_CHANGES,
  read: { state: "known", sections: BYLINE_SECTIONS },
};

/** The tasks of the Board in one grammar: one in every lane but the merged ones, which are changes. */
const GRAMMAR_TASKS: ReadonlyArray<HqAppTask> = [
  FERTILISER,
  REPOT,
  DATES,
  STALE,
  WISHLIST,
  GIFT_WRAP,
  ...QUEUE.map((each) => ({ ...each, position: (each.position ?? 0) + 1 })),
  task({
    id: "46",
    title: "Send a gift receipt by e-mail",
    state: "held",
    needs: [{ taskId: GIFT_WRAP.id, state: "waiting" }],
  }),
  IMAGES,
  PRICE,
  CATALOGUE,
  GUIDES,
];

/**
 * Where each row of the Board ends, lane by lane: two tasks in Backlog; In progress a Draft that
 * waits on Mara, a task her Lark's crew builds, 3 of its 17 pieces in, a task Sol works on that
 * waits on nobody, and Wren's question to Rhea, led by Wren, Rhea's face at its end; In review a
 * change led by Rhea, whose merge it waits on, and one whose check runs; three changes merged.
 */
const ROW_ENDS_TASKS: ReadonlyArray<HqAppTask> = [
  GIFT_WRAP,
  ...QUEUE.slice(0, 1).map((each) => ({ ...each, position: 2 })),
  { ...REPOT, progress: { state: "working", done: 3, total: 17, at: ago(4) } },
  DATES,
  { ...FERTILISER, ...putFrom(RHEA, "p-moss", FERTILISER.title) },
];
const rowEndsMerged = (
  number: number,
  title: string,
  mate: string,
  who: string,
  hours: number,
) => ({
  ...grammarChange({
    number,
    title,
    mate,
    who,
    state: "merged",
    place: "stage",
    kind: "arrived",
    word: "merged · not live yet",
    minutes: hours * HOUR,
  }),
  release: "waiting" as const,
});
const ROW_ENDS_CHANGES: BoardChangesView = {
  ...GRAMMAR_CHANGES,
  read: {
    state: "known",
    sections: {
      inProgress: [CARE_TIPS],
      inReview: [
        grammarChange({
          number: 63,
          title: "Show which plants are safe for pets",
          mate: "p-moss",
          who: "Rhea",
          state: "checked",
          place: "preview",
          kind: "open",
          word: "ready to merge",
          next: { who: [RHEA], move: "merge" },
          minutes: 3 * HOUR,
        }),
        grammarChange({
          number: 65,
          title: "Sort plants by light needs",
          mate: SOL.projectId,
          who: "Sol",
          state: "checked",
          place: "preview",
          kind: "building",
          word: "checking",
          next: { who: "mate", move: "wait-build" },
          minutes: 6,
        }),
      ],
      dropped: [],
      merged: [
        rowEndsMerged(57, "Show the watering schedule on each plant", WREN.projectId, "Wren", 3),
        rowEndsMerged(55, "Name the page Plant shop", SOL.projectId, "Sol", 20),
        rowEndsMerged(54, "Trim spaces around a name", PIM.projectId, "Pim", 30),
      ],
    },
  },
};

/** Two ready Drafts asking the reader to accept them; Lark is at work on #66 again (its mark, `draftMarks`). */
const AT_WORK_CHANGES: BoardChangesView = {
  ...GRAMMAR_CHANGES,
  read: {
    state: "known",
    sections: {
      inProgress: [
        grammarChange({
          number: 66,
          title: "Email a reminder when a plant needs water",
          mate: "p-lark",
          who: "Lark",
          state: "making",
          place: "draft",
          kind: "building",
          word: "Lark is working",
          minutes: 12,
        }),
        grammarChange({
          number: 67,
          title: "Show each plant's pot size",
          mate: "p-quill",
          who: "You",
          state: "making",
          place: "draft",
          kind: "asks",
          word: "ready",
          asks: "Accept it",
          minutes: 30,
        }),
      ],
      inReview: [],
      dropped: [],
      merged: [],
    },
  },
};

/**
 * A busy shop's Board as a reload meets it, its reads landing in the order production answers
 * them: HQ's changes with their Work first, the tasks' read once HQ answered for the application,
 * HQ's navigation seconds later. Every lane stands reading until the last.
 */
const LOAD_STEPS = [
  "Opened",
  "HQ's changes and Work, 0.9 s",
  "Its tasks, 1.2 s",
  "HQ's navigation, 8.2 s",
] as const;
const loadDraft = (number: number, title: string, minutes: number) =>
  grammarChange({
    number,
    title,
    mate: SOL.projectId,
    who: "Sol",
    state: "making",
    place: "draft",
    kind: "building",
    word: "building",
    next: { who: "mate", move: "wait-build" },
    minutes,
  });
const loadMerged = (number: number, release: ReleaseStanding, minutes: number) => ({
  ...grammarChange({
    number,
    title: `Catalogue fix ${String(number)}`,
    mate: PIM.projectId,
    who: "Pim",
    state: release === "live" ? "live" : "merged",
    place: release === "live" ? "production" : "stage",
    kind: "arrived",
    word: release === "live" ? "live" : "on Stage",
    minutes,
  }),
  release,
});
/** Sixteen merges that went live this week, the newest four with v0.4.1. */
const LOAD_LIVE = Array.from({ length: 16 }, (_, at) =>
  loadMerged(75 - at, "live", DAY + at * 7 * HOUR),
);
const LOAD_SECTIONS = {
  inProgress: [
    loadDraft(84, "Show stock levels on each plant", 10),
    loadDraft(83, "Let shoppers save a wishlist", 25),
    loadDraft(82, "Add a care calendar", 40),
    loadDraft(81, "Group plants by room", 55),
  ],
  inReview: [],
  dropped: [],
  merged: [
    loadMerged(80, "waiting", 2 * HOUR),
    loadMerged(79, "waiting", 3 * HOUR),
    loadMerged(78, "waiting", 4 * HOUR),
    ...LOAD_LIVE,
  ],
};
const LOAD_TASKS: ReadonlyArray<HqAppTask> = [
  task({
    id: "90",
    title: "Answer the wholesale enquiry",
    state: "working",
    mate: by(WREN),
    startedAt: ago(12),
  }),
  ended("85", "Write the autumn newsletter", SOL, "done", 2 * HOUR, 0.21),
  ended("86", "Check the shipping rates", PIM, "done", 5 * HOUR, 0.09),
  ended("87", "Import the spring catalogue", SOL, "failed", 9 * HOUR, 1.4, {
    detail: "The catalogue file was not in the repository.",
  }),
  ended("88", "Rename the gift cards", WREN, "stopped", DAY, 0.03, { detail: "Mara stopped it." }),
  ended("89", "Tidy the plant tags", PIM, "done", 2 * DAY, 0.12),
  ended("91", "Count last month's returns", SOL, "done", 3 * DAY, 0.18),
  ended("92", "Translate the returns page", WREN, "closed", 4 * DAY, 0.33),
  ended("93", "Answer the supplier's questions", PIM, "done", 5 * DAY, 0.07),
  ended("94", "Sum up the week's orders", SOL, "done", 6 * DAY, 0.11),
  ended("80", "Catalogue fix 80", PIM, "merged", 2 * HOUR, 0.4, pr(80)),
  ended("70", "Catalogue fix 70", PIM, "merged", DAY + 5 * 7 * HOUR, 0.2, pr(70)),
];
const loadVersions: ReadonlyArray<LiveVersion> = [
  {
    tag: "v0.4.1",
    live: true,
    when: "Production runs it, released a day ago",
    at: ago(DAY),
  },
  {
    tag: "v0.4.0",
    live: false,
    when: "Released 3 days ago",
    at: ago(3 * DAY),
  },
  {
    tag: "v0.3.9",
    live: false,
    when: "Released 5 days ago",
    at: ago(5 * DAY),
  },
];
/** What the Board's hooks hand its page once `step` reads have landed. */
function loadedBoard(step: number): {
  readonly view: BoardView;
  readonly changes: BoardChangesView;
} {
  const tasks = step >= 2;
  const navigation = step >= 3;
  const known = board(LOAD_TASKS, "$9.12 of $50", {
    live: new Map(),
    released: standingOf({ 80: "waiting", 70: "live" }),
    ...(navigation ? { release: offer({ tag: "v0.4.2", carries: 3 }) } : {}),
  });
  const view: BoardView = {
    ...known,
    read: tasks ? known.read : { state: "reading" },
    ...(navigation ? { versions: loadVersions } : {}),
  };
  return {
    view,
    changes: {
      ...GRAMMAR_CHANGES,
      read:
        step < 1
          ? { state: "reading" }
          : navigation
            ? { state: "known", sections: LOAD_SECTIONS }
            : { state: "reading", sections: LOAD_SECTIONS },
    },
  };
}
function BoardLoadPage() {
  const [step, setStep] = useState(() => {
    const asked = Number(new URLSearchParams(window.location.search).get("step"));
    return Number.isInteger(asked) && asked > 0 && asked < LOAD_STEPS.length ? asked : 0;
  });
  const { view, changes: loaded } = loadedBoard(step);
  return (
    <BoardPageAt
      changes={loaded}
      aside={
        <ol className="m-0 grid list-none gap-1 p-6">
          {LOAD_STEPS.map((name, index) => (
            <li key={name}>
              <Button
                data-load-step={index}
                onClick={() => {
                  setStep(index);
                }}
                size="sm"
                variant={index === step ? "secondary" : "ghost"}
              >
                {name}
              </Button>
            </li>
          ))}
        </ol>
      }
      open={null}
      view={view}
    />
  );
}

/**
 * The Board's page, a task's panel open on each kind of task, by the name `?state=` draws it under:
 * what the reader answers here or in its conversation, Takes, works, reviews; what waits for others
 * or on a need that broke; what ended; a Stop asked; and as a member reads it.
 */
const RETRY_WAITS = [
  [
    "page-retry-asked",
    "asked to try again, its Mate not at it yet",
    {
      stands: {
        word: "retry-asked",
        label: "Waits for its Mate",
        line: "Sol was asked to try it again and has not begun.",
        tone: "neutral",
        moving: false,
        since: null,
        seen: null,
      },
    },
  ],
  [
    "page-retry-budget",
    "asked to try again in a month whose budget is spent",
    {
      repair: "limit",
      stands: {
        word: "month-spent",
        label: "Waits for budget",
        line: "This month's budget for automated work is spent.",
        tone: "warning",
        moving: false,
        since: null,
        seen: null,
      },
    },
  ],
] as const;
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
      <BoardPageAt open={open} view={board(BOARD_TASKS, "$9.12 of $50", { live: BOARD_LIVE })} />
    ),
  })),
  ...RETRY_WAITS.map(([id, what, said]) => ({
    id,
    title: `The Board's page, a failed task ${what}`,
    view: (
      <BoardPageAt
        open={CATALOGUE.id}
        view={board(
          BOARD_TASKS.map((each) => (each.id === CATALOGUE.id ? { ...each, ...said } : each)),
          "$50.00 of $50",
          { live: BOARD_LIVE },
        )}
      />
    ),
  })),
  {
    id: "page-grammar",
    title:
      "The Board's page in one grammar, every lane at once: who holds each piece of work, its line lit at its lane, one word where something is wrong",
    view: (
      <BoardPageAt
        changes={GRAMMAR_CHANGES}
        open={null}
        view={board(GRAMMAR_TASKS, "$9.12 of $50", {
          live: new Map(),
          waiting: new Set([FERTILISER.id]),
        })}
      />
    ),
  },
  {
    id: "page-byline",
    title:
      "The Board's page, who each change is by right after its title: its author, and another person who accepted or merged it",
    view: (
      <BoardPageAt
        changes={BYLINE_CHANGES}
        open={null}
        view={board([], "$9.12 of $50", { live: new Map() })}
      />
    ),
  },
  {
    id: "page-row-ends",
    title:
      "The Board's page, where each row ends: the colleague it waits on by their avatar, and where its work stands; the reader's turn is the mark on its phase glyph",
    view: (
      <BoardPageAt
        changes={ROW_ENDS_CHANGES}
        open={null}
        view={board(ROW_ENDS_TASKS, "$9.12 of $50", { live: new Map() })}
      />
    ),
  },
  {
    id: "page-draft-at-work",
    title:
      "The Board's page with two ready Drafts asking the reader: its Mate is at work on one again, which stands as its card does",
    view: (
      <BoardPageAt
        changes={AT_WORK_CHANGES}
        open={null}
        view={board([], "$9.12 of $50", { live: new Map() })}
      />
    ),
  },
  {
    id: "page-row-ends-sheet",
    title: "The Board's page, where each row ends, beside the open sheet of the task a crew builds",
    view: (
      <BoardPageAt
        changes={ROW_ENDS_CHANGES}
        open={REPOT.id}
        view={board(ROW_ENDS_TASKS, "$9.12 of $50", { live: new Map() })}
      />
    ),
  },
  {
    id: "page-grammar-no-production",
    title:
      "The Board's page in one grammar where no production Mate delivers to: every line ends at Merged",
    view: (
      <BoardPageAt
        changes={GRAMMAR_CHANGES}
        open={null}
        view={board(GRAMMAR_TASKS, "$9.12 of $50", {
          live: new Map(),
          waiting: new Set([FERTILISER.id]),
          released: () => "final",
          reaches: false,
        })}
      />
    ),
  },
  {
    id: "page-waits-one",
    title: "The Board's page, one change that needs you in its lane, beside Mates' questions",
    view: (
      <BoardPageAt
        changes={ONE_WAITING_CHANGE}
        open={null}
        view={board(BOARD_TASKS, "$9.12 of $50", { live: BOARD_LIVE })}
      />
    ),
  },
  {
    id: "page-waits",
    title: "The Board's page, three changes that need you, each in its lane, and nothing else",
    view: (
      <BoardPageAt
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
    id: "page-held-github",
    title:
      "The Board's page, four checked changes GitHub's lost connection holds: their lane says it once with Reconnect GitHub",
    view: (
      <BoardPageAt
        changes={HELD_CHANGES}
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
        open={REPOT.id}
        view={board(BOARD_TASKS, "$9.12 of $50", { live: BOARD_LIVE, queued: [REPOT.id] })}
      />
    ),
  },
  {
    id: "page-message-refused",
    title: "The Board's page, a task whose Mate could not take a follow-up message",
    view: (
      <BoardPageAt
        open={WISHLIST.id}
        view={board(
          BOARD_TASKS.map((each) =>
            each.id === WISHLIST.id
              ? {
                  ...each,
                  link: "https://mate.zerops.io/mate/p-quill",
                  messageRefusal: "Quill couldn't take your message.",
                  refusedMessage: {
                    text: "Keep the heart on the card too, not only on the plant's own page.",
                    author: "Mara",
                  },
                }
              : each,
          ),
          "$9.12 of $50",
          { live: BOARD_LIVE },
        )}
      />
    ),
  },
  {
    id: "page-queue-reason",
    title: "A task waits in line for an AI key",
    view: (
      <BoardPageAt
        open={GIFT_WRAP.id}
        view={board(
          [
            {
              ...GIFT_WRAP,
              stands: {
                word: "no-key",
                label: "Waits for a key",
                line: "An AI key is missing.",
                tone: "warning",
                moving: false,
                since: null,
                seen: null,
              },
            },
          ],
          "$0 of $50",
        )}
      />
    ),
  },
  {
    id: "page-not-begun",
    title: "The Board's page, a task you took that your Mate could not begin: HQ's word and why",
    view: (
      <BoardPageAt open={REPOT.id} view={board(NOT_BEGUN, "$9.12 of $50", { live: BOARD_LIVE })} />
    ),
  },
  {
    id: "page-done-open",
    title:
      "The Board's page, a task you finished with its change still open: no press of a taken one",
    view: (
      <BoardPageAt
        open={WISHLIST.id}
        view={board(DONE_OPEN, "$9.12 of $50", { live: BOARD_LIVE })}
      />
    ),
  },
  {
    id: "page-asks",
    title: "The Board's page, a question put on the Board itself: answered in its panel",
    view: (
      <BoardPageAt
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
      <BoardPageAt open={open} view={board(NEEDS_TASKS, "$9.12 of $50", { live: new Map() })} />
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
                        ? "A Mate has this task now, so its words stay as they are. Tell it what changed instead."
                        : null,
                  },
          },
        )}
      />
    ),
  })),
  ...(
    [
      ["page-tell", "your task a pool Mate works: Tell Sol… beside its title", false],
      ["page-tell-open", "Tell Sol… pressed: the message box under the title", true],
    ] as const
  ).map(([id, what, open]) => ({
    id,
    title: `The Board's page, ${what}`,
    view: (
      <BoardPageAt
        open={PICKUP.id}
        view={board(
          DIRECT_TASKS.map((each) => (each.id === PICKUP.id ? PICKUP_WORKING : each)),
          "$4.20 of $50",
          {
            live: new Map(),
            wordsOf: (taskId) =>
              open && taskId === PICKUP.id ? { kind: "telling" } : { kind: "reading" },
          },
        )}
      />
    ),
  })),
  {
    id: "page-release",
    title:
      "The Board's page, three changes merged since v0.4.1: Release v0.4.2 after Merged's count, Live holds every live change",
    view: <BoardPageAt open={null} view={releaseBoard(false, RELEASE_READY)} />,
  },
  {
    id: "page-release-ask",
    title: "The Board's page of a reader who can't release: main's heading asks for a release",
    view: <BoardPageAt open={null} view={releaseBoard(false, RELEASE_MAY_ASK)} />,
  },
  {
    id: "page-release-asked",
    title: "The Board's page once that reader asked: main's heading says so and takes it back",
    view: <BoardPageAt open={null} view={releaseBoard(false, RELEASE_ASKED)} />,
  },
  {
    id: "page-released",
    title: "The Board's page once v0.4.2 went out: Live holds every live change, no version picked",
    view: <BoardPageAt open={null} view={releaseBoard(true)} />,
  },
  {
    id: "page-versions",
    title:
      "Live's version pressed: All versions, then the versions production ran, newest first, each with how many it brought live, production's marked",
    view: (
      <OpenVersions>
        <BoardPageAt open={null} view={releaseBoard(true)} />
      </OpenVersions>
    ),
  },
  {
    id: "page-live",
    title: "The Board's page live: a task moving from lane to lane",
    view: <LiveBoardPage />,
  },
  {
    id: "page-motion",
    title: "The Board's page, its moves a step at a time: lanes, rows and the sheet",
    view: <BoardMotionPage />,
  },
  {
    id: "page-load",
    title:
      "The Board's page loading, a read at a time in production's order: HQ's changes, its navigation, the tasks",
    view: <BoardLoadPage />,
  },
  {
    id: "page-stop",
    title: "The Board's page, Stop asked in the panel",
    view: (
      <BoardPageAt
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
  ["Needs you", { ...AT, status: "waiting", stoppable: true, workedMs: 1_200_000, spentUsd: 1.37 }],
  ["Stopping", { ...AT, status: "stopping", workedMs: 1_200_000, spentUsd: 1.37 }],
  [
    "Draft in Mate",
    {
      ...AT,
      status: "review",
      linkedStanding: "making",
      workedMs: 1_200_000,
      spentUsd: 1.37,
      change: 3,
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
      change: 3,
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
    "Dropped",
    {
      ...AT,
      status: "closed",
      workedMs: 900_000,
      spentUsd: 0.66,
      change: 1,
    },
  ],
  ["Failed", { ...AT, status: "failed", workedMs: 3_600_000, spentUsd: 0.004 }],
  ["Stopped", { ...AT, status: "stopped", workedMs: 420_000, spentUsd: 0.18 }],
];

const INTAKE: AppIntakeRead = {
  intake: { repo: "acme/tea-shop", label: "mate", waiting: 1, health: null },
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

/** One source's form as the Task sources page's next level draws it. */
function SourceFormFor({ kind }: { readonly kind: SourceKind }) {
  const missing = connectionMissing(kind, { slack: true, discord: false });
  const body = (
    <>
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
          controls={controls(known([...sourceHooks, madeHook]), {
            ...madeHook,
            secret: ["whsec", "4f9a", "sentry", "c7e2"].join("_"),
          })}
          name="Tea Shop"
        />
      ) : (
        <AppSchedulesView controls={controls(known([SCHEDULE]))} name="Tea Shop" />
      )}
    </>
  );
  return (
    <TaskSourcesView
      admin={ADMIN}
      form={{ kind, body, onBack: nothing }}
      onBoard={nothing}
      sources={SOURCES(2)}
    />
  );
}

/**
 * The Board's head as its page draws it, without its drawing: its Task sources, and its crew under
 * them — its room held while the lanes read, nothing with no crew.
 */
function BoardHead({
  board,
  pool,
  working: at = working(SOL),
}: {
  readonly board: BoardView;
  readonly pool: ReadonlyArray<PoolMate>;
  readonly working?: (projectId: string) => boolean;
}) {
  return (
    <BoardTop
      pool={
        pool.length === 0 ? undefined : board.read.state === "reading" ? (
          <PoolLineHeld />
        ) : (
          <PoolLine board={board} onOpenMate={nothing} pool={pool} workingOf={at} />
        )
      }
      sources={<SourcesPress onPress={nothing} open={false} />}
    />
  );
}

/** New task, as the Board offers it where it stands; its dialog is the Board's. */
const NEW_TASK = (at: NewTaskAt) => <NewTaskPress at={at} />;

/** The whole Board as its page draws it: its head, then the box, every lane and the sources. */
function Automation({
  pool = BUSY_POOL,
  ...props
}: Parameters<typeof ProjectAutomationView>[0] & { readonly pool?: ReadonlyArray<PoolMate> }) {
  return (
    <ProjectAutomationView
      head={() => <BoardHead board={props.board} pool={pool} />}
      newTask={NEW_TASK}
      {...props}
    />
  );
}

/**
 * The Board's page as the product draws it beside the menu (a stand-in at its 435 px): its head,
 * the whole Board, and the task `open` in its panel; a row's press opens another, Esc or ✕ none.
 */
function BoardPageAt({
  view,
  open,
  changes,
  aside,
}: {
  readonly view: BoardView;
  /** What stands in the menu's place: a harness's own controls. */
  readonly aside?: ReactNode;
  readonly open: string | null;
  /** The open changes HQ answered. */
  readonly changes?: BoardChangesView | undefined;
}) {
  const [selected, setSelected] = useState(open);
  const board: BoardView = { ...view, selected, onPick: setSelected };
  // Its sheet stands over the page, which keeps its width (`WorkSheetCard`).
  const wide = useWorkSheetWide(selected);
  return (
    <div className="grid min-h-dvh grid-cols-[435px_minmax(0,1fr)] bg-background text-foreground max-md:grid-cols-[minmax(0,1fr)]">
      <div aria-hidden={aside === undefined} className="bg-sidebar max-md:hidden">
        {aside}
      </div>
      {/* The page beside the menu, as the app's sidebar inset: where a wide sheet starts. */}
      <div className="min-w-0" data-slot="sidebar-inset">
        {/* The app's ScrollArea takes focus to scroll by the keyboard, and it holds the whole page. */}
        <div data-slot="scroll-area-viewport" tabIndex={0}>
          <Page width="full">
            <BoardPageView
              board={board}
              wide={wide}
              list={
                <ProjectAutomationView
                  board={board}
                  changes={changes}
                  head={() => <BoardHead board={board} pool={BUSY_POOL} />}
                  newTask={NEW_TASK}
                />
              }
              onClose={() => {
                setSelected(null);
              }}
            />
          </Page>
        </div>
      </div>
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
  | "picture-refused"
  | "for-crew"
  | "already"
  | "checking"
  | "may-not";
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
      <Automation board={board([], "$0.00 of $50")} pool={[]} />
      <Dialog onOpenChange={nothing} open>
        <NewBoardTaskView
          brief={brief}
          givesTo={state === "for-crew" ? "Docs crew" : undefined}
          onBrief={setBrief}
          onCancel={nothing}
          onOpenMade={state === "already" ? nothing : undefined}
          onPut={state === "may-not" ? undefined : nothing}
          onTitle={setTitle}
          pictures={draft}
          put={
            state === "putting"
              ? { kind: "working", verb: "task-put" }
              : state === "checking"
                ? { kind: "working", verb: "task-put", checking: true }
                : state === "refused"
                  ? { kind: "failed", words: "No answer right now." }
                  : state === "picture-refused"
                    ? { kind: "failed", words: "Picture 2 is too large to keep: 20 MB at most." }
                    : { kind: "idle" }
          }
          title={title}
          waits={state === "may-not" ? "Only developers here can put tasks." : null}
        />
      </Dialog>
    </>
  );
}

/** A state as the Board's page holds it: on the page's own ground. */
function OnPage({ children }: { readonly children: ReactNode }) {
  return <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">{children}</div>;
}

function Harness() {
  if (SOURCE_FORM !== null)
    return (
      <OnPage>
        <SourceFormFor kind={SOURCE_FORM} />
      </OnPage>
    );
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
                session={session}
                task={ISSUE}
              />
            </div>
          ))}
        </div>
      </Panel>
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
