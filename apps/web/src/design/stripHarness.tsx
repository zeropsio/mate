/**
 * The top of a Mate's conversation — one line, the header's — in every state
 * it has, at the width the owner's chat column really gets (1786 wide, the
 * menu at 435), and narrowed to 570 and 390.
 *
 * The line is the real `ConversationStripView` over the models the real
 * `lineMate`, `lineChats` and `lineCrew` make of fixture threads and a fixture
 * crew, and a crewmate's menu the real `CrewmateMenuPopup` over the real
 * `crewmateMenuModel` and the crew address rule; the header around it is drawn with
 * `ChatHeader`'s own classes, since the real header reads the app's stores.
 *
 * The crew's press after the faces is the real `ConversationCrewStanding` over the real
 * `crewRunNow` and `crewStripPress` answers of a fixture crew's run, in each state a run has.
 *
 * Served by the dev server at `/design-strip.html` (`?theme=dark`,
 * `?width=<px>` for every full-width frame, `?open=<frame>` to open that
 * frame's menu, or for a run's frame its press's popover — the writer's menu
 * by default, `none` for none). The `reload`
 * frame paints the crew this browser remembers and turns to the feed's a
 * moment later, as a reload does. The first frame switches on a press
 * (`SwitchFrame`). Fixtures only: nothing here ships, and no route imports
 * this module.
 */
import { StrictMode, useEffect, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { crewSnapshotFixture } from "@t3tools/client-runtime/zerops/crew/testing/fixtures";
import { deriveCrewView } from "@t3tools/client-runtime/zerops/projections/crew";
import {
  EnvironmentId,
  ProjectId,
  ProviderInstanceId,
  ThreadId,
  TurnId,
  type CrewAttention,
  type CrewHost,
  type CrewRun,
  type CrewRunStarting,
  type CrewSnapshot,
  type CrewTask,
  type Crewmate,
} from "@t3tools/contracts";
import type { MateTintId } from "@t3tools/shared/brand";
import { resolveThreadStatus } from "@t3tools/shared/threadStatus";
import { EllipsisIcon } from "lucide-react";

import { HeaderLinksView, SitesButtonView } from "~/components/chat/ChatHeaderLinks";
import { ConversationStripView } from "~/components/chat/ConversationStrip";
import {
  lineChats,
  lineCrew,
  lineMate,
  mateChats,
  type LineCrewmate,
} from "~/components/chat/ConversationStrip.logic";
import { Button } from "~/components/ui/button";
import { threadAgentActivity } from "@t3tools/client-runtime/data";
import { liveStepWords } from "~/zerops/liveStep";
import { WorkspacePageHeader } from "~/components/WorkspacePageHeader";
import { MateLinkMarker } from "~/components/zerops/MateLinkMarker";
import { MateStatusMarker } from "~/components/zerops/MateStatusMarker";
import { HeaderReviewSeat } from "~/components/zerops/SidebarProjectReview";
import type { CrewMeter } from "@t3tools/client-runtime/zerops/crew/crewMeter";
import { ZeropsProjectLink } from "~/components/zerops/ZeropsProjectLink";
import { BoardDoor } from "~/components/zerops/projectAutomation/BoardDoor";
import type { MateStatusAsk } from "~/zerops/mateStatus.logic";
import { CrewmateMenuPopup } from "~/components/zerops/crew/CrewmateMenu";
import { crewmateMenuModel } from "~/components/zerops/crew/CrewmateMenu.logic";
import { crewStripModels, crewStripPress } from "~/components/zerops/crew/CrewStrip.logic";
import { crewRunNow, type CrewRunViewer } from "~/components/ask/crewRunCard.logic";
import { panelDraws } from "~/components/zerops/watcherPanel.logic";
import { crewRowThread } from "~/components/zerops/crew/CrewRows.logic";
import { crewCopyAddress } from "@t3tools/client-runtime/zerops";
import { crewTryPress, crewTryStops } from "@t3tools/client-runtime/zerops/crew/crewTry";
import "../index.css";

const params = new URLSearchParams(location.search);
/** The owner's chat column: 1786 wide, the menu at 435. */
const WIDTH = Number(params.get("width") ?? 1351);
/** Whose menu is open: a frame's id, or `none`. */
const OPEN = params.get("open") ?? "writer";

const ENVIRONMENT = EnvironmentId.make("environment-strip");
const PROJECT = ProjectId.make("project-strip");
const at = (minute: number) => new Date(Date.UTC(2026, 8, 29, 9, minute)).toISOString();

const FEN = { name: "Fen", tint: "amber" as MateTintId, connected: true };
const FEN_TASK = "Build the game server and its rules engine from the spec, tests first.";

type Activity = "idle" | "working" | "needs" | "done";

function shell(
  id: string,
  activity: Activity,
  overrides: Partial<EnvironmentThreadShell> = {},
): EnvironmentThreadShell {
  const turn = (state: "running" | "completed") => ({
    turnId: TurnId.make(`turn-${id}`),
    state,
    requestedAt: at(1),
    startedAt: at(1),
    completedAt: state === "running" ? null : at(20),
    assistantMessageId: null,
  });
  return {
    id: ThreadId.make(id),
    environmentId: ENVIRONMENT,
    projectId: PROJECT,
    title: id,
    modelSelection: {
      instanceId: ProviderInstanceId.make("claudeAgent"),
      model: "claude-opus-5-5",
    },
    runtimeMode: "full-access",
    interactionMode: "default",
    branch: null,
    worktreePath: null,
    latestTurn:
      activity === "working" ? turn("running") : activity === "done" ? turn("completed") : null,
    createdAt: at(0),
    updatedAt: at(0),
    archivedAt: null,
    settledOverride: null,
    settledAt: null,
    session: null,
    latestUserMessageAt: at(1),
    hasPendingApprovals: false,
    hasPendingUserInput: activity === "needs",
    hasActionableProposedPlan: false,
    ...overrides,
  };
}

/** What each thread's reader last saw: a done thread finished after it. */
function visits(shells: ReadonlyArray<EnvironmentThreadShell>): Record<string, string> {
  return Object.fromEntries(
    shells.map((each) => [
      `${ENVIRONMENT}:${each.id}`,
      each.latestTurn?.completedAt ? at(10) : at(30),
    ]),
  );
}

interface CrewSeat {
  readonly handle: string;
  readonly displayName: string;
  readonly tint: MateTintId;
  readonly kind: Crewmate["kind"];
  readonly job: string;
  readonly activity: Activity;
  /** Its own app: running or stopped on a crew port, or none — shown on dev instead. */
  readonly app: "running" | "stopped" | "none" | null;
}

const CREW: ReadonlyArray<CrewSeat> = [
  {
    handle: "lead",
    displayName: "Lead",
    tint: "violet",
    kind: "lead",
    job: "Turns the brief into tasks and reviews each landing.",
    activity: "idle",
    app: null,
  },
  {
    handle: "world-server",
    displayName: "World Server",
    tint: "sky",
    kind: "writer",
    job: "You own the world server under server/ and its tests.",
    activity: "working",
    app: "running",
  },
  {
    handle: "game-rules",
    displayName: "Game Rules",
    tint: "rose",
    kind: "writer",
    job: "You own Game Rules: turns, scoring and their tests. Write the tests first.",
    activity: "needs",
    app: "stopped",
  },
  {
    handle: "web-client",
    displayName: "Web Client",
    tint: "olive",
    kind: "writer",
    job: "Owns the browser client and its end-to-end tests.",
    activity: "done",
    app: "none",
  },
];

const EXTRA_CREW: ReadonlyArray<CrewSeat> = [
  {
    handle: "docs",
    displayName: "Docs",
    tint: "coral",
    kind: "reader",
    job: "Reviews the README and the API reference against each change.",
    activity: "idle",
    app: null,
  },
  {
    handle: "load-tests",
    displayName: "Load Tests",
    tint: "slate",
    kind: "writer",
    job: "Writes and runs the load tests against the stage.",
    activity: "working",
    app: "stopped",
  },
];

/**
 * A crew mid-run on a shop's catalogue, its plan seventeen pieces long: the lead and
 * Catalogue API at work, Product pages' finished work waiting for review, Filters asking, Images'
 * checks failing, the Reviewer with nothing to review yet.
 */
const CATALOGUE_CREW: ReadonlyArray<CrewSeat> = [
  {
    handle: "lead",
    displayName: "Lead",
    tint: "violet",
    kind: "lead",
    job: "Plans the catalogue and splits it between the crew.",
    activity: "working",
    app: null,
  },
  {
    handle: "catalogue-api",
    displayName: "Catalogue API",
    tint: "sky",
    kind: "writer",
    job: "Owns the catalogue's API, its search and its tests.",
    activity: "working",
    app: "running",
  },
  {
    handle: "product-pages",
    displayName: "Product pages",
    tint: "amber",
    kind: "writer",
    job: "Owns the product and category pages.",
    activity: "idle",
    app: "stopped",
  },
  {
    handle: "filters",
    displayName: "Filters",
    tint: "olive",
    kind: "writer",
    job: "Owns filtering and sorting the catalogue.",
    activity: "idle",
    app: "stopped",
  },
  {
    handle: "images",
    displayName: "Images",
    tint: "coral",
    kind: "writer",
    job: "Owns product images: uploads, thumbnails and zoom.",
    activity: "idle",
    app: "stopped",
  },
  {
    handle: "reviewer",
    displayName: "Reviewer",
    tint: "slate",
    kind: "reader",
    job: "Reviews each finished piece against the brief.",
    activity: "idle",
    app: null,
  },
];

const piece = (
  number: number,
  title: string,
  owner: string,
  state: CrewTask["state"],
  fields: Partial<CrewTask> = {},
): CrewTask => ({
  id: `task-${number}`,
  number,
  title,
  owner,
  state,
  source: "lead",
  createdBy: "user-harness",
  createdAt: at(0),
  dependsOn: [],
  fresh: false,
  brief: title,
  doneWhen: "",
  note: null,
  attempts: 1,
  reason: null,
  question: null,
  waitingOn: [],
  diffStat: null,
  report: null,
  check: null,
  review: null,
  landedCommit: state === "landed" ? "5e1a2b7" : null,
  landedAt: state === "landed" ? at(10) : null,
  delivered: false,
  ...fields,
});

const need = (
  kind: CrewAttention["kind"],
  handle: string,
  taskId: string,
  text: string | null = null,
): CrewAttention => ({
  id: `${kind}:${taskId}`,
  kind,
  handle,
  taskId,
  text,
  paths: [],
  host: null,
  at: at(26),
});

/** What the crew's feed holds of its plan, what it needs, its run and a start under way. */
interface CrewBoard {
  readonly tasks: ReadonlyArray<CrewTask>;
  readonly attention: ReadonlyArray<CrewAttention>;
  readonly run: CrewRun | null;
  readonly starting?: CrewRunStarting;
}

const CATALOGUE: CrewBoard = {
  tasks: [
    piece(1, "Catalogue data model", "catalogue-api", "landed"),
    piece(2, "Import products from CSV", "catalogue-api", "landed"),
    piece(3, "Price formatting", "product-pages", "landed"),
    piece(4, "Product search", "catalogue-api", "working"),
    piece(5, "Product detail page", "product-pages", "ready", {
      diffStat: { insertions: 312, deletions: 40 },
    }),
    piece(6, "Size and colour filters", "filters", "blocked", {
      question: "Should sold-out products still show in filters, greyed out?",
    }),
    piece(7, "Image thumbnails", "images", "rework"),
    piece(8, "Search suggestions", "catalogue-api", "queued", { dependsOn: ["task-4"] }),
    piece(9, "Sort by price and newest", "catalogue-api", "queued"),
    piece(10, "Image zoom", "images", "queued", { dependsOn: ["task-7"] }),
    piece(11, "Stock badges", "product-pages", "queued"),
    piece(12, "Related products", "product-pages", "queued"),
    piece(13, "Catalogue sitemap", "catalogue-api", "queued"),
    piece(14, "Product structured data", "product-pages", "queued"),
    piece(15, "Filter by price range", "filters", "queued"),
    piece(16, "Category landing pages", "product-pages", "queued"),
    piece(17, "Review the catalogue against the brief", "reviewer", "queued", {
      dependsOn: ["task-16"],
    }),
  ],
  attention: [
    need("ready-to-land", "product-pages", "task-5"),
    need(
      "question",
      "filters",
      "task-6",
      "Should sold-out products still show in filters, greyed out?",
    ),
    need("check-failed", "images", "task-7", "3 tests fail in thumbnails.test.ts"),
  ],
  run: {
    id: "run-catalogue",
    state: "running",
    reason: null,
    reasonDetail: null,
    startedBy: "user-harness",
    startedAt: at(0),
    elapsedMs: 125 * 60_000,
    countingFrom: null,
    spentUsd: 7.8,
    usagePercent: 41,
    options: {
      budgetUsd: 20,
      timeLimitHours: 8,
      stopAtUsagePercent: 80,
      landing: "person",
      devGrant: false,
      leadMayStart: false,
    },
  },
};

const CATALOGUE_RUN = CATALOGUE.run!;

/** The catalogue's seventeen pieces, each in the state `at` gives it by number, queued otherwise. */
const catalogue = (at: Readonly<Record<number, CrewTask["state"]>>): ReadonlyArray<CrewTask> =>
  CATALOGUE.tasks.map((task) =>
    piece(task.number, task.title, task.owner, at[task.number] ?? "queued", {
      dependsOn: task.dependsOn,
    }),
  );

/** The catalogue's run in another state. */
const runOf = (fields: Partial<CrewRun>): CrewRun => ({ ...CATALOGUE_RUN, ...fields });

const BUILDING = catalogue({ 1: "landed", 2: "landed", 4: "working", 7: "working" });

/** The crew at work and nothing waiting on the person: two of seventeen in Fen's code. */
const RUN_WORKING: CrewBoard = { tasks: BUILDING, attention: [], run: CATALOGUE_RUN };

/** Four finished pieces wait for the person's review. */
const RUN_REVIEW: CrewBoard = {
  tasks: catalogue({
    1: "landed",
    2: "landed",
    3: "landed",
    4: "ready",
    5: "ready",
    6: "ready",
    7: "ready",
    8: "working",
  }),
  attention: [4, 5, 6, 7].map((number) =>
    need("ready-to-land", CATALOGUE.tasks[number - 1]!.owner, `task-${number}`),
  ),
  run: CATALOGUE_RUN,
};

const RUN_QUESTION: CrewBoard = {
  tasks: catalogue({ 1: "landed", 2: "landed", 4: "working", 6: "blocked" }),
  attention: [
    need(
      "question",
      "filters",
      "task-6",
      "Should sold-out sizes still show in the filter, greyed out?",
    ),
  ],
  run: CATALOGUE_RUN,
};

const RUN_FAILED: CrewBoard = {
  tasks: catalogue({ 1: "landed", 2: "landed", 3: "landed", 4: "working", 7: "rework" }),
  attention: [need("check-failed", "images", "task-7", "3 tests fail in thumbnails.test.ts")],
  run: CATALOGUE_RUN,
};

const RUN_PLAN: CrewBoard = {
  tasks: CATALOGUE.tasks.map((task) => ({
    ...task,
    state: "proposed" as const,
    landedCommit: null,
    landedAt: null,
  })),
  attention: [{ ...need("plan", "lead", "plan"), id: "plan:lead", taskId: null }],
  run: CATALOGUE_RUN,
};

const RUN_PLANNING: CrewBoard = { tasks: [], attention: [], run: CATALOGUE_RUN };

const RUN_STARTING: CrewBoard = {
  tasks: [],
  attention: [],
  run: null,
  starting: { run: "run-catalogue", ask: "card-catalogue", draft: { number: 3 }, waiting: 4 },
};

const RUN_LIMIT: CrewBoard = {
  tasks: BUILDING,
  attention: [],
  run: runOf({ state: "paused", reason: "usage", usagePercent: 80 }),
};

const RUN_STOPPED: CrewBoard = {
  tasks: catalogue({
    1: "landed",
    2: "landed",
    3: "landed",
    4: "landed",
    5: "landed",
    7: "working",
  }),
  attention: [],
  run: runOf({ state: "stopped", reason: "person" }),
};

const RUN_ENDED: CrewBoard = {
  tasks: catalogue(Object.fromEntries(CATALOGUE.tasks.map((task) => [task.number, "landed"]))),
  attention: [],
  run: runOf({
    state: "finished",
    draft: { repo: "shop", number: 3, branch: "catalogue" },
  }),
};

/** At work with nothing spent yet, on logins whose accounts are not known. */
const RUN_UNSPENT: CrewBoard = {
  ...RUN_WORKING,
  run: runOf({
    spentUsd: 0,
    usagePercent: 0,
    options: { ...CATALOGUE_RUN.options, budgetUsd: "unlimited" },
  }),
};

/** A run of one piece, finished: its piece in Fen's code. */
const RUN_ENDED_ONE: CrewBoard = {
  tasks: [piece(1, "Catalogue data model", "catalogue-api", "landed")],
  attention: [],
  run: runOf({ state: "finished", draft: { repo: "shop", number: 3, branch: "catalogue" } }),
};

/** The run finished, and Filters asks the person about something outside its pieces. */
const RUN_ENDED_ASKS: CrewBoard = {
  ...RUN_ENDED,
  attention: [need("question", "filters", "task-40", "Should the sale badges come back in May?")],
};

/**
 * The run finished, and its report never reached the conversation that started it: a row naming
 * no crewmate, standing on the lead's seat, that can go again.
 */
const RUN_ENDED_BROKE: CrewBoard = {
  ...RUN_ENDED_ONE,
  attention: [
    {
      ...need(
        "delivery-failed",
        "lead",
        "run-report",
        "The run's report didn't reach the conversation that started the run. Try again to send it.",
      ),
      id: "delivery:run-report",
      handle: null,
      taskId: null,
      retry: true,
    },
  ],
};

/** Eleven pieces, ten in Fen's code, the last one being built. */
const RUN_ELEVEN: CrewBoard = {
  tasks: CATALOGUE.tasks
    .slice(0, 11)
    .map((task) =>
      piece(task.number, task.title, task.owner, task.number === 11 ? "working" : "landed"),
    ),
  attention: [],
  run: CATALOGUE_RUN,
};

/** Thirty-nine pieces, nine in Fen's code, the crew at work on the next ones. */
const RUN_LONG: CrewBoard = {
  tasks: Array.from({ length: 39 }, (_, index) => {
    const owner = CATALOGUE_CREW[1 + (index % 4)]!.handle;
    const state = index < 9 ? "landed" : index < 12 ? "working" : "queued";
    return piece(index + 1, `Catalogue piece ${index + 1}`, owner, state);
  }),
  attention: [],
  run: CATALOGUE_RUN,
};

const RUN_NONE: CrewBoard = { tasks: [], attention: [], run: null };

/** No run; Filters asks the person something, and Images' checks failed. */
const RUN_NONE_ASKS: CrewBoard = {
  ...RUN_NONE,
  attention: [
    need("question", "filters", "task-40", "Should the sale badges come back in May?"),
    need("check-failed", "images", "task-41", "2 tests fail in zoom.test.ts"),
  ],
};

const crewThread = (seat: CrewSeat) => `thread-crew-${seat.handle}-1`;

/** The dev service the writers' copies live on: its own port, then its crew ports. */
const HOST: CrewHost = {
  host: "appdev",
  integration: null,
  crewPorts: [3001, 3002, 3003, 3004, 3005].map((port) => ({ port, routed: true })),
  served: { by: "tree" },
  claim: { state: "none", handle: null, grantWaiting: false },
};
const ROUTES = [3000, 3001, 3002, 3003, 3004, 3005].map((port) => ({
  service: "appdev",
  port,
  url: `https://appdev-${port}.example.test`,
}));
const CREW_INVENTORY = {
  linked: true,
  work: {
    at: at(0),
    lines: [
      {
        kind: "crew-copy",
        repo: "server",
        host: "appdev",
        branch: "crew/world-server",
        head: "a".repeat(40),
        unsaved: 1,
        unpushed: 0,
        at: at(0),
        change: 8,
        holder: { crewmate: { handle: "world-server", name: "World Server" } },
      },
    ],
  },
} as const;

function crewSnapshot(seats: ReadonlyArray<CrewSeat>, board: CrewBoard | undefined): CrewSnapshot {
  const tasks = board?.tasks ?? [];
  const OPEN: ReadonlySet<CrewTask["state"]> = new Set([
    "working",
    "rework",
    "blocked",
    "merging",
    "checking",
    "review",
    "ready",
    "landing",
    "waiting-on-you",
  ]);
  const base = crewSnapshotFixture();
  const writer = base.crewmates[1]!;
  const lead = base.crewmates[0]!;
  const crewmates = seats.map((seat, index): Crewmate => {
    const template = seat.kind === "writer" ? writer : lead;
    return {
      ...template,
      handle: seat.handle,
      displayName: seat.displayName,
      tint: seat.tint,
      kind: seat.kind,
      readOnly: seat.kind !== "writer",
      jobFirstLine: seat.job,
      currentThreadId: ThreadId.make(crewThread(seat)),
      stints: [
        {
          stint: 1,
          threadId: ThreadId.make(crewThread(seat)),
          state: "active",
          reason: null,
          lastCompactSummary: null,
          startedAt: at(0),
          retiredAt: null,
        },
      ],
      openTaskId:
        tasks.find((task) => task.owner === seat.handle && OPEN.has(task.state))?.id ?? null,
      queuedTaskIds: tasks
        .filter((task) => task.owner === seat.handle && task.state === "queued")
        .map((task) => task.id),
      host: seat.kind === "writer" ? "appdev" : null,
      lane:
        seat.kind === "writer"
          ? { ...writer.lane!, branch: `crew/${seat.handle}`, ahead: 2 }
          : null,
      app:
        seat.app === null
          ? null
          : {
              state: seat.app,
              port: seat.app === "none" ? null : 3001 + index,
              url: null,
            },
    };
  });
  return {
    ...base,
    crewmates,
    hosts: [HOST],
    board: { ...base.board, tasks: [...tasks] },
    attention: [...(board?.attention ?? [])],
    run: board?.run ?? null,
    ...(board?.starting === undefined ? {} : { starting: board.starting }),
  };
}

interface HeadState {
  readonly id: string;
  readonly title: string;
  readonly width?: number;
  /** The Mate's chats: the main one first. */
  readonly chats: ReadonlyArray<{ readonly title: string; readonly activity: Activity }>;
  readonly crew: ReadonlyArray<CrewSeat>;
  /** The chat on screen: a chat's index, or a crewmate's handle. */
  readonly on: number | string;
  /** The crew this browser remembers, turning to the feed's a moment later. */
  readonly reload?: true;
  /** Nothing remembered: the crewmate on screen alone, its crew's feed a moment later. */
  readonly arrive?: true;
  /** What the chat on screen is about, where not its title; `null` for a chat nobody spoke into. */
  readonly subject?: string | null;
  /** The subject arrives a moment after the line is painted, as the first words sent. */
  readonly lateSubject?: true;
  /**
   * The header's links by what is known of the Mate's project: both rooms `held` while it is not
   * known; `project` at once with Sites' room held until the menu draws it; `none` for a Mate in
   * no project. Absent: Project and Sites, settled.
   */
  readonly links?: "held" | "project" | "none";
  /** The Mate waits on a key: its status after the line, a press for its person, words otherwise. */
  readonly needsKey?: { readonly ask: MateStatusAsk; readonly mine: boolean };
  /** The Mate's link is being made again: past a blip (`held`), or slow, with Try now. */
  readonly link?: "held" | "slow";
  /** The crew's plan, what it needs and its run; none by default. */
  readonly board?: CrewBoard;
  /** What the crew's run costs (`crewMetered`): its logins on a Claude plan by default. */
  readonly meter?: CrewMeter;
  /** The Mate's review door after its name, held at this width (`HeaderReviewSeat`). */
  readonly review?: number;
  /** The Mate waits on an answer: its status after the line. */
  readonly asks?: true;
  /** The viewer reads along in a colleague's Mate. */
  readonly watching?: true;
}

const LONG_SUBJECT =
  "Move the checkout's payment calls into one batched request per basket, keep the old path behind a flag for a day, and write down what to watch in the logs before we remove it for good.";

const STATES: ReadonlyArray<HeadState> = [
  {
    id: "run-none",
    title:
      "No run — or only a proposal in the conversation, which the header cannot see: nothing after the faces",
    chats: [{ title: FEN_TASK, activity: "idle" }],
    crew: CATALOGUE_CREW,
    board: RUN_NONE,
    on: "lead",
  },
  {
    id: "run-none-asks",
    title:
      "No run, two crewmates need the person: amber, Needs you; the popover says who and for what",
    chats: [{ title: FEN_TASK, activity: "idle" }],
    crew: CATALOGUE_CREW,
    board: RUN_NONE_ASKS,
    on: "lead",
  },
  {
    id: "run-none-asks-watching",
    title: "The same to a colleague reading along: nothing after the faces, no marks",
    chats: [{ title: FEN_TASK, activity: "idle" }],
    crew: CATALOGUE_CREW,
    board: RUN_NONE_ASKS,
    on: "lead",
    watching: true,
  },
  {
    id: "run-starting",
    title: "Start pressed, the builders' copies coming: Starting",
    chats: [{ title: FEN_TASK, activity: "idle" }],
    crew: CATALOGUE_CREW,
    board: RUN_STARTING,
    on: "lead",
  },
  {
    id: "run-planning",
    title: "The lead plans, no piece yet: Planning",
    chats: [{ title: FEN_TASK, activity: "idle" }],
    crew: CATALOGUE_CREW,
    board: RUN_PLANNING,
    on: "lead",
  },
  {
    id: "run-plan",
    title: "The lead's plan waits for the person's go: amber, Plan to start",
    chats: [{ title: FEN_TASK, activity: "idle" }],
    crew: CATALOGUE_CREW,
    board: RUN_PLAN,
    on: "lead",
  },
  {
    id: "run-working",
    title: "At work, nothing waits on the person: the meter and 2/17",
    chats: [{ title: FEN_TASK, activity: "idle" }],
    crew: CATALOGUE_CREW,
    board: RUN_WORKING,
    on: "lead",
  },
  {
    id: "run-review",
    title: "Four finished pieces wait for the person's review: amber, 4 to review",
    chats: [{ title: FEN_TASK, activity: "idle" }],
    crew: CATALOGUE_CREW,
    board: RUN_REVIEW,
    on: "lead",
  },
  {
    id: "run-question",
    title: "A builder asks the person: amber, Filters asks",
    chats: [{ title: FEN_TASK, activity: "idle" }],
    crew: CATALOGUE_CREW,
    board: RUN_QUESTION,
    on: "lead",
  },
  {
    id: "run-failed",
    title: "A piece's checks fail: amber, A check fails",
    chats: [{ title: FEN_TASK, activity: "idle" }],
    crew: CATALOGUE_CREW,
    board: RUN_FAILED,
    on: "lead",
  },
  {
    id: "run-mixed",
    title:
      "A review, a question and a failing check at once, on an API key: what the card's press is about first",
    chats: [{ title: FEN_TASK, activity: "idle" }],
    crew: CATALOGUE_CREW,
    board: CATALOGUE,
    meter: "metered",
    on: "lead",
  },
  {
    id: "run-asks",
    title:
      "With the Mate's review door after its name and its own question after the line: nothing clips",
    chats: [{ title: FEN_TASK, activity: "idle" }],
    crew: CATALOGUE_CREW,
    board: RUN_REVIEW,
    on: "lead",
    review: 76,
    asks: true,
  },
  {
    id: "run-limit",
    title: "Paused at its plan's limit: amber, At its limit",
    chats: [{ title: FEN_TASK, activity: "idle" }],
    crew: CATALOGUE_CREW,
    board: RUN_LIMIT,
    on: "lead",
  },
  {
    id: "run-unknown",
    title:
      "Logins whose accounts are not known, nothing spent and no dollar limit: the popover shows no $0.00",
    chats: [{ title: FEN_TASK, activity: "idle" }],
    crew: CATALOGUE_CREW,
    board: RUN_UNSPENT,
    meter: "unknown",
    on: "lead",
  },
  {
    id: "run-stopped",
    title: "Stopped with work left: the meter and 5/17, Stopped on hover",
    chats: [{ title: FEN_TASK, activity: "idle" }],
    crew: CATALOGUE_CREW,
    board: RUN_STOPPED,
    on: "lead",
  },
  {
    id: "run-ended",
    title: "Ended, every piece in Fen's code: the full meter and 17/17",
    chats: [{ title: FEN_TASK, activity: "idle" }],
    crew: CATALOGUE_CREW,
    board: RUN_ENDED,
    on: "lead",
  },
  {
    id: "run-ended-one",
    title: "Ended, its one piece in Fen's code: Finished on the meter's line, no limits",
    chats: [{ title: FEN_TASK, activity: "idle" }],
    crew: CATALOGUE_CREW,
    board: RUN_ENDED_ONE,
    on: "lead",
  },
  {
    id: "run-ended-asks",
    title:
      "Ended, and a crewmate asks the person about something outside the run: amber, Needs you, its face marked",
    chats: [{ title: FEN_TASK, activity: "idle" }],
    crew: CATALOGUE_CREW,
    board: RUN_ENDED_ASKS,
    on: "lead",
  },
  {
    id: "run-ended-broke",
    title:
      "Ended, its one piece in Fen's code, and its report never arrived: amber, the lead's face, Try again",
    chats: [{ title: FEN_TASK, activity: "idle" }],
    crew: CATALOGUE_CREW,
    board: RUN_ENDED_BROKE,
    on: "lead",
  },
  {
    id: "run-eleven",
    title: "Eleven pieces, ten in Fen's code, one being built: the meter and 10/11",
    chats: [{ title: FEN_TASK, activity: "idle" }],
    crew: CATALOGUE_CREW,
    board: RUN_ELEVEN,
    on: "lead",
  },
  {
    id: "run-long",
    title: "Thirty-nine pieces at work: the meter and 9/39, the pieces six rows and the rest",
    chats: [{ title: FEN_TASK, activity: "idle" }],
    crew: CATALOGUE_CREW,
    board: RUN_LONG,
    on: "lead",
  },
  {
    id: "run-watching",
    title: "A colleague reading along while four pieces wait for review: the same run, quiet",
    chats: [{ title: FEN_TASK, activity: "idle" }],
    crew: CATALOGUE_CREW,
    board: RUN_REVIEW,
    on: "lead",
    watching: true,
  },
  {
    id: "run-narrow",
    title: "Beside the Crew tab: the faces fold, the amber press keeps only the face",
    width: 811,
    chats: [{ title: FEN_TASK, activity: "idle" }],
    crew: CATALOGUE_CREW,
    board: RUN_REVIEW,
    on: "lead",
  },
  {
    id: "run-narrow-quiet",
    title: "Beside the Crew tab, nothing waiting: the meter and its figures stay whole",
    width: 811,
    chats: [{ title: FEN_TASK, activity: "idle" }],
    crew: CATALOGUE_CREW,
    board: RUN_WORKING,
    on: "lead",
  },
  {
    id: "crew",
    title:
      "Fen's own chat, with its crew — World Server works, Game Rules needs you, Web Client finished unseen",
    chats: [{ title: FEN_TASK, activity: "idle" }],
    crew: CREW,
    on: 0,
  },
  {
    id: "writer",
    title: "A writer's chat — Game Rules, its app stopped — its menu open",
    chats: [{ title: FEN_TASK, activity: "idle" }],
    crew: CREW,
    on: "game-rules",
  },
  {
    id: "writer-running",
    title: "A writer whose app runs — World Server (?open=writer-running)",
    chats: [{ title: FEN_TASK, activity: "idle" }],
    crew: CREW,
    on: "world-server",
  },
  {
    id: "writer-dev",
    title: "A writer whose app cannot run on its own — Web Client (?open=writer-dev)",
    chats: [{ title: FEN_TASK, activity: "idle" }],
    crew: CREW,
    on: "web-client",
  },
  {
    id: "lead",
    title: "The lead's chat (?open=lead)",
    chats: [{ title: FEN_TASK, activity: "idle" }],
    crew: CREW,
    on: "lead",
  },
  {
    id: "chats",
    title: "A Mate with two chats, from before chats were retired, on the second (?open=chats)",
    chats: [
      { title: FEN_TASK, activity: "working" },
      { title: "Fix the flaky login test", activity: "idle" },
    ],
    crew: [],
    on: 1,
  },
  {
    id: "lone",
    title: "A Mate with no crew: its face and name, then what its chat is about",
    chats: [{ title: FEN_TASK, activity: "idle" }],
    crew: [],
    on: 0,
  },
  {
    id: "lone-short",
    title: "A Mate with no crew, a short subject",
    chats: [{ title: "Fix the login redirect", activity: "idle" }],
    crew: [],
    on: 0,
  },
  {
    id: "lone-long",
    title: "A Mate with no crew, a subject longer than the line: cut off, whole on hover",
    chats: [{ title: LONG_SUBJECT, activity: "working" }],
    crew: [],
    on: 0,
  },
  {
    id: "lone-none",
    title: "A Mate with no crew in a chat nobody has spoken into: its name alone",
    chats: [{ title: "New chat", activity: "idle" }],
    crew: [],
    on: 0,
    subject: null,
  },
  {
    id: "lone-late",
    title: "A Mate with no crew whose subject arrives after the line is painted: it fades in",
    chats: [{ title: FEN_TASK, activity: "idle" }],
    crew: [],
    on: 0,
    lateSubject: true,
  },
  {
    id: "reload",
    title: "A reload: the crew this browser remembers, at rest, then the feed's",
    chats: [{ title: FEN_TASK, activity: "idle" }],
    crew: CREW,
    on: "game-rules",
    reload: true,
  },
  {
    id: "arrive",
    title:
      "A crewmate's chat opened with nothing remembered: that crewmate alone, then its crew as the feed answers — placed, never slid",
    chats: [{ title: FEN_TASK, activity: "idle" }],
    crew: CREW,
    on: "game-rules",
    arrive: true,
  },
  {
    id: "narrow",
    title: "A crew of six on a crewmate's chat at 570 px: the rest fold into N more",
    width: 570,
    chats: [{ title: FEN_TASK, activity: "idle" }],
    crew: [...CREW, ...EXTRA_CREW],
    on: "load-tests",
  },
  {
    id: "phone",
    title: "The same at 390 px (a phone)",
    width: 390,
    chats: [{ title: FEN_TASK, activity: "idle" }],
    crew: [...CREW, ...EXTRA_CREW],
    on: "load-tests",
  },
  {
    id: "links-held",
    title: "The links before the Mate's project is known — their room held, nothing in it",
    chats: [{ title: FEN_TASK, activity: "idle" }],
    crew: [],
    on: 0,
    links: "held",
  },
  {
    id: "links-project",
    title: "A Mate in a project, the menu not drawn yet — Versions at once, Sites' room held",
    chats: [{ title: FEN_TASK, activity: "idle" }],
    crew: [],
    on: 0,
    links: "project",
  },
  {
    id: "links-none",
    title: "A Mate in no project — Open in Platform, and only here",
    chats: [{ title: FEN_TASK, activity: "idle" }],
    crew: [],
    on: 0,
    links: "none",
  },
  {
    id: "needs-key",
    title: "Fen waits on a value from you — its status is a press that goes to the ask",
    chats: [{ title: FEN_TASK, activity: "needs" }],
    crew: [],
    on: 0,
    needsKey: { ask: { asked: "Stripe secret key" }, mine: true },
  },
  {
    id: "needs-key-reads",
    title: "The same to someone reading along — who is asked, and for what on hover",
    chats: [{ title: FEN_TASK, activity: "needs" }],
    crew: [],
    on: 0,
    needsKey: { ask: { asked: "Stripe secret key", askedOf: "Dana" }, mine: false },
  },
  {
    id: "link-held",
    title: "Fen's link dropped — past a blip its header says so, in the status's seat",
    chats: [{ title: FEN_TASK, activity: "idle" }],
    crew: [],
    on: 0,
    link: "held",
  },
  {
    id: "link-slow",
    title: "The same once the link is slow — Try now joins it; nothing stands over the composer",
    chats: [{ title: FEN_TASK, activity: "idle" }],
    crew: [],
    on: 0,
    link: "slow",
  },
];

/** The header's actions on the right, as `ChatHeader` draws them for a Mate. */
function HeaderActions({ links }: { readonly links: HeadState["links"] }) {
  return (
    <>
      <span className="flex size-4 shrink-0 items-center justify-center" />
      <div
        className="flex shrink-0 items-center justify-end gap-1 pr-9.25 sm:pr-14.25"
        data-chat-header-actions
      >
        <Button aria-label="More header actions" size="icon-sm" variant="sidebar">
          <EllipsisIcon className="size-4" />
        </Button>
        <HeaderLinksView
          board={
            links === "none" ? null : <BoardDoor count={undefined} groupId={null} place="header" />
          }
          onOpenProject={() => {}}
          page={
            links === "none"
              ? { kind: "none" }
              : links === "held"
                ? { kind: "unknown" }
                : { kind: "page", groupId: "acme-docs", projectName: "Acme Docs" }
          }
          sites={links === undefined ? <SitesButtonView /> : null}
        />
        {links === "none" ? (
          <ZeropsProjectLink projectUrl="https://app.zerops.io/project/fen" />
        ) : null}
      </div>
    </>
  );
}

function Frame({
  state,
  onSwitch,
}: {
  readonly state: HeadState;
  /** Presses open the chat pressed: the Mate's own (`0`) or a crewmate's handle. */
  readonly onSwitch?: (on: number | string) => void;
}) {
  // A reload: what this browser remembers first, the feed's a moment later.
  const [live, setLive] = useState(state.reload !== true && state.arrive !== true);
  useEffect(() => {
    if (live) return;
    const timer = setTimeout(() => setLive(true), 1500);
    return () => clearTimeout(timer);
  }, [live]);
  // A subject arriving late: none on the first paint, the first words a moment later.
  const [spoken, setSpoken] = useState(state.lateSubject !== true);
  useEffect(() => {
    if (spoken) return;
    const timer = setTimeout(() => setSpoken(true), 1500);
    return () => clearTimeout(timer);
  }, [spoken]);
  // The menu asked for opens as a press opens it, once the frame stands.
  useEffect(() => {
    if (OPEN !== state.id) return;
    const timer = setTimeout(() => {
      const frame = document.querySelector(`[data-head-frame="${state.id}"]`);
      frame
        ?.querySelector<HTMLElement>(
          state.board !== undefined
            ? "[data-conversation-plan]"
            : state.chats.length > 1 && state.crew.length === 0
              ? "[data-conversation-chats]"
              : '[data-conversation-crewmate][data-current="true"]',
        )
        ?.click();
    }, 300);
    return () => clearTimeout(timer);
  }, [state]);

  const chatShells = state.chats.map((chat, index) =>
    shell(index === 0 ? "thread-fen-main" : `thread-fen-${index}`, chat.activity, {
      title: chat.title,
      createdAt: at(index),
      pinnedAt: state.chats.length > 1 && index === 0 ? at(0) : null,
    }),
  );
  const crewShells = state.crew.map((seat) =>
    shell(crewThread(seat), seat.activity, {
      title: seat.displayName,
      crew: { crew: "main", crewmate: seat.handle, stint: 1 },
    }),
  );
  const lastVisitedAtById = visits([...chatShells, ...crewShells]);
  // What the data layer's keyed reader answers per conversation: here, built from the fixtures.
  const activityByThread = new Map(
    [...chatShells, ...crewShells].map(
      (each) =>
        [
          each.id,
          threadAgentActivity(each, lastVisitedAtById[`${ENVIRONMENT}:${each.id}`], {
            nowMs: Date.parse(at(30)),
            liveStepWords,
          }),
        ] as const,
    ),
  );
  const seat =
    typeof state.on === "string" ? state.crew.find((each) => each.handle === state.on) : undefined;
  const current =
    seat === undefined ? chatShells[state.on as number]!.id : ThreadId.make(crewThread(seat));
  const snapshot = state.crew.length === 0 ? null : crewSnapshot(state.crew, state.board);
  const view =
    snapshot === null || !live
      ? null
      : deriveCrewView(snapshot, crewShells, (thread) => ({
          status: resolveThreadStatus(thread),
          word: null,
          working: resolveThreadStatus(thread).kind === "working",
        }));
  const chats = mateChats(chatShells);
  // What the data layer reads of the Mate: here, the chat of its own on screen, else its main one.
  const its = seat === undefined ? chatShells[state.on as number]! : chats[0]!;
  const activity = threadAgentActivity(its, lastVisitedAtById[`${ENVIRONMENT}:${its.id}`], {
    nowMs: Date.parse(at(30)),
    liveStepWords,
  });
  // Each crewmate's Crew tab row, as the app reads it: the line's faces and marks are the rows'.
  const models =
    view === null || snapshot === null
      ? null
      : crewStripModels({
          snapshot,
          view,
          mateName: FEN.name,
          threadOf: (handle) => {
            const thread = crewShells.find((each) => each.crew?.crewmate === handle) ?? null;
            return crewRowThread(
              thread,
              thread === null ? undefined : activityByThread.get(thread.id),
              undefined,
            );
          },
        });
  const lined = lineCrew({
    view,
    remembered:
      state.reload === true
        ? {
            seats: state.crew.map((each) => ({
              id: each.handle,
              name: each.displayName,
              tint: each.tint,
              lead: each.kind === "lead",
            })),
          }
        : undefined,
    crewChat: seat === undefined ? null : { handle: seat.handle, title: seat.displayName },
    mateName: FEN.name,
    connected: true,
    activityByThread,
    models,
  });
  // A colleague's crew asks nothing of the viewer, as `ConversationStrip` reads it.
  const watching = state.watching === true;
  const crew =
    watching && lined !== null
      ? lined.map((crewmate) =>
          crewmate.mark === "attention" ? { ...crewmate, mark: null } : crewmate,
        )
      : lined;
  // A watcher's panel draws no Crew tab, as `ConversationStrip` reads it: nothing opens it here.
  const opensTab = panelDraws({ kind: "crew" }, watching);
  const viewer: CrewRunViewer = watching
    ? { kind: "reads", lock: "reads-along", owner: "Dana" }
    : { kind: "runs" };
  const card =
    view === null
      ? null
      : crewRunNow({
          crew: snapshot,
          working: new Set(
            view.crewmates.filter((row) => row.working).map((row) => row.crewmate.handle),
          ),
          mateName: FEN.name,
          viewer,
          ready: true,
          stops: !watching,
          meter: state.meter ?? "plan",
          plan: "your Claude plan",
          nowMs: Date.parse(at(30)),
          opensTab,
          opensChanges: true,
        });
  const press =
    models === null ? null : crewStripPress({ card, models, watching, acts: !watching });
  const standing =
    press === null
      ? null
      : {
          press,
          card,
          onPress: () => {},
          onPiece: () => {},
          onOpenTab: opensTab ? () => {} : undefined,
        };
  const menu = (crewmate: LineCrewmate): ReactNode => {
    const row = view?.crewmates.find((each) => each.crewmate.handle === crewmate.handle);
    if (row === undefined || snapshot === null) return null;
    const copy = crewCopyAddress(
      { projectId: "mate-fen", name: FEN.name },
      row.crewmate,
      { snapshot, current: true, routes: ROUTES },
      CREW_INVENTORY.work,
    );
    return (
      <CrewmateMenuPopup
        model={crewmateMenuModel({
          crewmate: row.crewmate,
          mateName: FEN.name,
          tries:
            copy === null
              ? null
              : {
                  where: copy.tries.where,
                  line: copy.address?.line.join(" · "),
                  enabled: crewTryPress(copy.tries, row.working, copy.address) !== null,
                  stops: crewTryStops(copy.tries),
                },
          busy: false,
        })}
        onSelect={() => {}}
      />
    );
  };
  return (
    <section className="flex flex-col gap-2" data-head-state={state.id}>
      <p className="text-caption text-muted-foreground">{state.title}</p>
      <div
        className="flex flex-col overflow-hidden rounded-control border border-border bg-background"
        data-head-frame={state.id}
        style={{ width: state.width ?? WIDTH }}
      >
        <WorkspacePageHeader
          className="relative bg-toolbar text-toolbar-foreground"
          data-chat-header
        >
          <div className="@container/header-actions flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
            <ConversationStripView
              chats={lineChats(chats, current, activityByThread)}
              crew={crew}
              renderCrewmateMenu={menu}
              standing={standing}
              trailing={
                state.review === undefined ? undefined : <HeaderReviewSeat width={state.review} />
              }
              mate={lineMate({
                mate: FEN,
                face: {
                  connected: FEN.connected,
                  activity,
                  reviewWaits: false,
                  mine: true,
                  restarting: false,
                },
                chats,
                crewChatOpen: seat !== undefined,
                subject:
                  seat !== undefined || !spoken
                    ? null
                    : state.subject === undefined
                      ? chatShells[state.on as number]!.title
                      : state.subject,
              })}
              onCloseChat={() => {}}
              onOpen={(threadId) => {
                const pressed = state.crew.find((each) => crewThread(each) === threadId);
                onSwitch?.(pressed === undefined ? 0 : pressed.handle);
              }}
              onRename={() => {}}
              renameField={null}
            />
            {state.link === undefined ? null : (
              <MateLinkMarker
                onTryNow={state.link === "slow" ? () => {} : undefined}
                words={`Reconnecting to ${FEN.name}…`}
              />
            )}
            {state.asks === undefined ? null : (
              <MateStatusMarker
                mateName={FEN.name}
                onOpen={() => {}}
                status={{ kind: "answer", severity: "attention" }}
                timestampFormat="locale"
              />
            )}
            {state.needsKey === undefined ? null : (
              <MateStatusMarker
                ask={state.needsKey.ask}
                mateName={FEN.name}
                onOpen={state.needsKey.mine ? () => {} : undefined}
                status={{ kind: "answer", severity: "attention", key: true }}
                timestampFormat="locale"
              />
            )}
            <HeaderActions links={state.links} />
          </div>
        </WorkspacePageHeader>
        <Conversation />
      </div>
    </section>
  );
}

/** Where the conversation starts under the line, so the line's gap to it shows. */
function Conversation(): ReactNode {
  return (
    <div className="flex justify-center px-5 pt-4 pb-8 sm:px-6">
      <div className="flex w-full max-w-3xl justify-end">
        <p className="rounded-card bg-secondary px-4 py-2.5 text-body">
          Go on with the rules engine, the scoring first.
        </p>
      </div>
    </div>
  );
}

/**
 * The line to press: Fen and its crew, a press on a face opening that
 * crewmate's chat and one on Fen its own, as a route change does.
 * `window.__stripHarness.switchTo("game-rules")` (or `0` for Fen's own chat)
 * switches from a script, so a per-frame sampler can watch a switch it
 * started itself; `setCrewSize(6)` adds the crew's two others, `setCrewSize(4)`
 * takes them away.
 */
function SwitchFrame() {
  const [on, setOn] = useState<number | string>(0);
  // How many of the crew stand on the line: a crewmate added or removed is placed, never slid.
  const [size, setSize] = useState(CREW.length);
  useEffect(() => {
    (window as unknown as { __stripHarness: unknown }).__stripHarness = {
      switchTo: setOn,
      setCrewSize: setSize,
    };
  }, []);
  return (
    <Frame
      onSwitch={setOn}
      state={{
        id: "switch",
        title: "Press a face, or Fen: the band travels, the faces slide, the names fold and open",
        chats: [{ title: FEN_TASK, activity: "idle" }],
        crew: [...CREW, ...EXTRA_CREW].slice(0, size),
        on,
      }}
    />
  );
}

function Harness() {
  return (
    <div className="flex min-h-screen flex-col gap-8 bg-background p-8 text-foreground">
      <SwitchFrame />
      {STATES.map((state) => (
        <Frame key={state.id} state={state} />
      ))}
    </div>
  );
}

const host = document.getElementById("design");
if (host) {
  createRoot(host).render(
    <StrictMode>
      <Harness />
    </StrictMode>,
  );
}
