/**
 * The Crew tab — the crew's one home — in the right panel as the app lays it
 * out at the owner's size: 1786 wide, the left menu at 435 (`?menu=` for
 * another), the panel at its default 540 beside the conversation, or
 * maximized over it with `?max=1`.
 *
 * The page of crews, one state per crop of the board (`crew-tab.fixtures.ts`, Opal's crews):
 * `three`, `six`, `edit-six`, `work`, `waits`, `give`, `edit`, `seat-menu`, `remove`, `new-empty`,
 * `new-filled`, `created`, `empty`, and `states`, the sheet of a card's harder cases.
 *
 * Fen's crew on Mossgate draws the crew's chats beside the tab: `crewmate` (a builder open in place
 * of the crews; `&places=2` with two dev services), `crewmate-new` (a ghost seat's New crewmate…),
 * `idle` (the default), `planned` (pieces its lead planned with no run on; `planned-held` where a start cannot land), `left` (a stopped run's piece nobody goes on with) and the run's own states (`plan`, `working`, `needs`, `stuck`, `broken`,
 * `held` (one login at the usage stop), `at-limit` (every login at it), `paused`, `run-stopped`,
 * `finished`); `off` is a tab kept open after crew mode went
 * off. `gone` is a stopped run's report after its crew was removed: the ended run's row.
 *
 * The crew is on a plan (`&meter=` `metered`, `mixed` or `unknown` for the
 * others). `&panel=811` draws the panel at another width. `&from=card` has the run
 * started from a card in a Board task's chapter, in Draft #11. `?theme=dark` for the dark theme.
 *
 * `&viewer=other` draws every state for a viewer who may not run the crew's
 * agent — signed in by another project member (D6) — so each can be put
 * beside its open twin; `&viewer=unrecorded` for the other reason. A crewmate
 * is not the viewer's to open then, and the tab draws the crew in its place.
 *
 * The tab is the real `CrewPanelBody` in the real side panel frame, over a
 * fixture crew and its crew home.
 *
 * The conversation column draws Fen's own chat at the same phase — the crew
 * card it drew, proposed while no crew stands and set up once its crew does —
 * or, with `&chat=<handle>`, that crewmate's chat with the task cards the
 * crew sent it (`crewHarnessChats.tsx`).
 *
 * Add `&pool=1` for a Mate with only tinypool. Add `&places=2` for a Mate with
 * two dev services: a builder's Works in offers both.
 * Served by the dev server at `/design-crew.html`. Fixtures only: nothing here
 * ships, and no route imports this module.
 */
import {
  crewAccess,
  type CrewLock,
  type CrewLockOwnership,
} from "@t3tools/client-runtime/zerops/crew/crewAccess";
import { deriveCrewView } from "@t3tools/client-runtime/zerops/projections/crew";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import {
  EnvironmentId,
  ProjectId,
  ProviderInstanceId,
  ThreadId,
  TurnId,
  type CrewAttention,
  type CrewFiles,
  type CrewLaneState,
  type CrewRun,
  type CrewRunEndReceipt,
  type CrewSnapshot,
  type CrewTask,
  type Crewmate,
  type ThreadLiveStep,
  type ZeropsAgentId,
} from "@t3tools/contracts";
import type { MateTintId } from "@t3tools/shared/brand";
import {
  CREWMATES_FILE,
  mergeCrewmates,
  parseBrief,
  renderCrewHome,
  type CrewDefinition,
  type CrewHomeFile,
  type CrewMemberSpec,
} from "@t3tools/shared/crewHome";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { LockIcon } from "lucide-react";
import { StrictMode, useEffect, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { RegistryContext } from "@effect/atom-react";
import type { CrewMeter } from "@t3tools/client-runtime/zerops/crew/crewMeter";
import { AtomRegistry } from "effect/reactivity";

import { HarnessPage } from "./panel-frame.fixtures";
import { Text } from "~/components/ui/text";
import { CrewReportAnchor, CrewReportView, GoneCrewRunRow } from "~/components/ask/CrewReport";
import { crewReportSaid } from "~/components/ask/crewReport.logic";
import { crewRunCard, crewRunNow } from "~/components/ask/crewRunCard.logic";
import { TEXT_EDGE } from "~/components/chat/runTray";
import { crewAsksFirst } from "~/components/zerops/crew/CrewEditors.logic";
import { crewGoalMarkdown } from "~/components/zerops/crew/CrewGoal.logic";
import { CrewPanelBody, CrewPanelFrame } from "~/components/zerops/crew/CrewPanel";
import { PanelPageBody } from "~/components/sidePanel/PanelPageParts";
import { CrewSection } from "~/components/zerops/crew/CrewSection";
import { crewNeedFixable } from "~/components/zerops/crew/CrewRows.logic";
import {
  crewTabLine,
  crewCardSeats,
  crewCopies,
} from "@t3tools/client-runtime/zerops/crew/crewTabLine";
import { crewLineUp } from "@t3tools/client-runtime/zerops/crew/crewLineUp";
import { crewLockWords } from "@t3tools/client-runtime/zerops/crew/phrases";
import {
  crewAsking,
  crewRunStanding,
  crewWaitLine,
} from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import { crewFilesAtom } from "~/zerops/crew/crewCommands";
import { useCrewViewAskStore } from "~/zerops/crew/crewTab";
import { readCrewThread, type CrewOfMate, type CrewRead } from "~/zerops/crew/useCrew";
import { ZeropsSessionContext } from "~/zerops/sessionContext";
import type { ZeropsSessionValue } from "~/zerops/ZeropsSessionProvider";
import { threadAgentActivity } from "@t3tools/client-runtime/data";
import { liveStepWords } from "~/zerops/liveStep";
import { environmentActivitiesAtom } from "~/zerops/mateActivityAtoms";
import { hqPlacementsAtom } from "~/state/zerops";
import { zeropsMatesAtom } from "~/zerops/useZeropsMates";
import type { HqPlacement } from "@t3tools/client-runtime/zerops/hq";
import { MATE_SHAPE_OF_TINT } from "@t3tools/shared/brand";
import "../index.css";
import { PARTS_PILLS } from "./app-bar.fixtures";
import { CrewTaskStill } from "~/components/ask/__fixtures__/crewTask";
import { FRAME as CREW_TASK_FRAME } from "./crew-task.fixtures";
import { CREW_AGENTS } from "./crew-logins.fixtures";
import { CREW_RUN_CARD_STATES } from "./crew-run-card.fixtures";
import {
  CREW_TAB_STATES,
  GIVE_CREWS,
  GIVE_TASKS,
  OPAL,
  STATE_SHEET,
  type TabCrew,
} from "./crew-tab.fixtures";
import { CrewChat, crewCardFence } from "./crewHarnessChats";
import { emptyInventoryRegistry } from "./mount";

const params = new URLSearchParams(location.search);
const pooled = params.get("pool") === "1";
const writerPlace = pooled ? { pool: "tinypool" } : { host: "appdev" };
/** Two dev services: nothing places a builder by itself, so the person picks each one's. */
const SEVERAL = params.get("places") === "2";
const STATE = params.get("state") ?? "idle";
/** A state of the page of crews (`crew-tab.fixtures.ts`): Opal's crews in place of Fen's. */
const TAB = CREW_TAB_STATES[STATE];
const TAB_CREWS = TAB?.crews;
/** The page's states the cards draw alone: Give it a task pressed, and the sheet of cases. */
const GIVE = STATE === "give" || STATE === "give-empty" || STATE === "give-held";
const TAB_VIEW = GIVE || STATE === "states";
/**
 * A crewmate per part (P47–P52): Lark's Parts crew, a builder pinned to each part of the plant
 * shop and nobody leading — `p47-parts` the crew with Lark's two free crews folded under it,
 * `p48-pin` Pax's Works in, `p49-pax` Pax's empty conversation, `p50-asked` Dana's message at
 * work, `p52-draft` its Draft opened by Lark.
 */
const PARTS_STATES = new Set(["p47-parts", "p48-pin", "p49-pax", "p50-asked", "p52-draft"]);
const PARTS = PARTS_STATES.has(STATE);
const PART_OF: Readonly<Partial<Record<string, string>>> = PARTS
  ? { pax: "storefront", theo: "admin", edda: "api" }
  : {};
/** What the crew's logins cost: a plan by default, as most crews are. */
const METER = (params.get("meter") ?? "plan") as CrewMeter;
/** The run was started from a card in a Board task's chapter, in a Draft. */
const FROM_CARD = params.get("from") === "card";
/** `&from=chat`: the run reports to Fen's own chat, its card at that chat's end. */
const FROM_CHAT = params.get("from") === "chat";
/** `&long=<n>`: that many turns above Fen's chat, so its end is a scroll away from its start. */
const LONG = Number(params.get("long") ?? 0);
/** The panel's width: its default 540, or `&panel=`. */
const PANEL = Number(params.get("panel") ?? 540);
/** Whose chat the conversation column shows: Fen's own, or a crewmate's by its handle. */
const CHAT =
  params.get("chat") ??
  (STATE === "p43-pax"
    ? "server-and-world"
    : PARTS && STATE !== "p47-parts" && STATE !== "p48-pin"
      ? "pax"
      : "fen");

/** Who looks: the person who runs the crew's agent, or — `&viewer=` — somebody who may not. */
const VIEWERS: Readonly<Record<string, CrewLockOwnership>> = {
  other: "someone-else",
  unrecorded: "unrecorded",
};
/** `&viewer=along`: a colleague reading along in the Mate. */
const READS_ALONG = params.get("viewer") === "along";
const CLOSED = VIEWERS[params.get("viewer") ?? ""] ?? null;
/** Every login of Fen's is closed to such a viewer: Fen's own chat, and each crewmate's. */
const lockOf = (login: string): CrewLock | null =>
  CLOSED === null ? null : { login, agentId: "claude-code", ownership: CLOSED };

const ENVIRONMENT = EnvironmentId.make("environment-crew-harness");
const PROJECT = ProjectId.make("project-crew-harness");
const FEN =
  TAB !== undefined || TAB_VIEW
    ? OPAL
    : PARTS
      ? { name: "Lark", tint: "violet" as MateTintId }
      : { name: "Fen", tint: "amber" as MateTintId };

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const YESTERDAY = minutesAgo(26 * 60);
/** Today at a clock time: the set-up's times as the shots draw them. */
const todayAt = (hours: number, minutes: number, seconds = 0) => {
  const day = new Date();
  day.setHours(hours, minutes, seconds, 0);
  return day.toISOString();
};

/** When a builder's copy was being made, and when it stood, as its Mate recorded them. */
interface CopyMade {
  readonly startedAt: string;
  readonly stoodAt: string;
}

/* ------------------------------------------------------------ Fen's crew on Mossgate */

interface Seat {
  readonly handle: string;
  readonly displayName: string;
  readonly tint: MateTintId;
  readonly kind: Crewmate["kind"];
  readonly job: string;
  /** What it runs on: Claude Code's Sonnet by default. */
  readonly runs?: Runs;
}

/** An agent and its model, as the harness's agent list names them (`CREW_AGENTS`), on Medium. */
interface Runs {
  readonly login: string;
  readonly label: string;
  readonly agent: ZeropsAgentId;
  readonly model: string;
}
const ON_CLAUDE: Runs = {
  login: "claudeAgent",
  label: "Claude Code",
  agent: "claude-code",
  model: "claude-sonnet-5-5",
};
const ON_CODEX: Runs = { login: "codex", label: "Codex", agent: "codex", model: "gpt-6" };

const LEAD: Seat = {
  handle: "lead",
  displayName: "Lead",
  tint: "violet",
  kind: "lead",
  job: "Plans the work and splits it between the crew.",
};
const SERVER: Seat = {
  handle: "server-and-world",
  displayName: "Server and world",
  tint: "sky",
  kind: "writer",
  job: "The authoritative server: the world's state, saving it, and the public API.",
};
const SYSTEMS: Seat = {
  handle: "game-systems",
  displayName: "Game systems",
  tint: "amber",
  kind: "writer",
  job: "How life in the Mossgate world works.",
  runs: ON_CODEX,
};
const CLIENTS: Seat = {
  handle: "clients-and-creation",
  displayName: "Clients and creation",
  tint: "olive",
  kind: "writer",
  job: "How people and authoring agents see, create and share the world.",
};

/** A builder pinned to one part of the plant shop. */
const partSeat = (
  handle: string,
  displayName: string,
  tint: MateTintId,
  job: string,
  runs?: Runs,
): Seat => ({
  handle,
  displayName,
  tint,
  kind: "writer",
  job,
  ...(runs === undefined ? {} : { runs }),
});
const PAX = partSeat(
  "pax",
  "Pax",
  "coral",
  "The plant pages and the cart: what a shopper sees.",
  ON_CODEX,
);
const PARTS_SEATS: ReadonlyArray<Seat> = [
  PAX,
  partSeat("theo", "Theo", "sky", "The admin: orders, stock and refunds."),
  partSeat("edda", "Edda", "amber", "The api: orders, payments and the e-mails they send."),
];

const SEATS: ReadonlyArray<Seat> = PARTS ? PARTS_SEATS : [LEAD, SERVER, SYSTEMS, CLIENTS];

const GOAL = {
  title: "Mossgate — shared persistent world",
  body: "Mossgate is a persistent, gradually expanding 3D world built by players and their agents: an authoritative server, a web game client, an editor, and a public API.\n\nSeasons come next: the world should look and behave differently in winter than in summer.",
  rules:
    "The server is the only source of truth: clients never decide what happens.\nNothing in the world resets. Every change is saved.",
  doneWhen: "A player walks from one season into the next without a reload.",
};

/** What the lead handed each builder in its plan, as its builder's conversation shows it (P43). */
const BRIEFS: Readonly<Record<string, string>> = {
  "task-persistence":
    "Yours is saving the world: every change is on disk before the server answers.\nAdd its tests, and say when it builds.",
  "task-clock":
    "Yours is the season clock: one clock on the server, and every client reads it.\nAdd its tests, and say when it builds.",
};

const task = (
  fields: Pick<CrewTask, "id" | "number" | "title" | "owner" | "state"> & Partial<CrewTask>,
): CrewTask => ({
  source: "lead",
  createdBy: "user-harness",
  createdAt: minutesAgo(90),
  dependsOn: [],
  fresh: false,
  brief: BRIEFS[fields.id] ?? fields.title,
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
  landedCommit: null,
  landedAt: null,
  delivered: false,
  ...fields,
});

const CLOCK = "task-clock";
const WEATHER = "task-weather";
const SKY = "task-sky";
const SNOW = "task-snow";

const LANDED: ReadonlyArray<CrewTask> = [
  task({
    id: "task-days",
    number: 3,
    title: "Day and night cycle",
    owner: SYSTEMS.handle,
    state: "landed",
    landedCommit: "5e1a2b7",
    landedAt: YESTERDAY,
  }),
  task({
    id: "task-persistence",
    number: 2,
    title: "World persistence",
    owner: SERVER.handle,
    state: "landed",
    landedCommit: "c4d9e02",
    landedAt: minutesAgo(27 * 60),
    delivered: true,
  }),
];

const planned = (state: CrewTask["state"]): ReadonlyArray<CrewTask> => [
  task({ id: CLOCK, number: 7, title: "Season clock on the server", owner: SERVER.handle, state }),
  task({
    id: WEATHER,
    number: 8,
    title: "Seasons change weather and growth",
    owner: SYSTEMS.handle,
    state,
  }),
  task({
    id: SKY,
    number: 9,
    title: "Seasons in the sky and in the editor",
    owner: CLIENTS.handle,
    state,
    dependsOn: [CLOCK],
  }),
];

/** Dana's message to Pax, the piece it opened in Pax's own conversation, and Pax's answers. */
const POT_ASK = "Show the pot size on each plant card.";
const POT_SAID =
  "On it: the pot size under each plant's price, on the cards and on the plant's page.";
const POT_DONE = "The cards show the pot size under the price. Its check on the storefront passed.";
const potSize = (state: CrewTask["state"], fields: Partial<CrewTask> = {}): CrewTask =>
  task({
    id: "task-pot",
    number: 1,
    title: "Pot size on plant cards",
    owner: PAX.handle,
    state,
    source: "message",
    direct: true,
    createdAt: minutesAgo(2),
    ...fields,
  });

const RUN_OPTIONS: CrewRun["options"] = {
  stopAtUsagePercent: 80,
  landing: "person",
  devGrant: false,
};

const run = (fields: Partial<CrewRun>): CrewRun => ({
  ...(FROM_CARD
    ? {
        from: { conversationId: "crew-harness-chat", task: "task-seasons" },
        draft: { number: 11, branch: "draft/seasons" },
      }
    : FROM_CHAT
      ? { from: { conversationId: "thread-fen" } }
      : {}),
  id: "run-harness",
  state: "running",
  reason: null,
  reasonDetail: null,
  startedBy: "user-harness",
  startedAt: minutesAgo(200),
  elapsedMs: 72 * 60_000,
  spentUsd: 6.4,
  usagePercent: 41,
  options: RUN_OPTIONS,
  ...fields,
});

const need = (
  kind: CrewAttention["kind"],
  handle: string,
  taskId: string | null,
  fields: Partial<CrewAttention> = {},
): CrewAttention => ({
  id: `${kind}:${taskId ?? handle}`,
  kind,
  handle,
  taskId,
  text: null,
  paths: [],
  host: null,
  at: minutesAgo(4),
  ...fields,
});

/** Each crewmate's thread: at rest since `ago` minutes, or at work on `step`. */
interface ThreadState {
  readonly ago: number;
  readonly step?: ThreadLiveStep;
  readonly asked?: string;
  readonly said?: string;
}

const STEP_SINCE = minutesAgo(1);
const read = (file: string): ThreadLiveStep => ({
  kind: "calls",
  since: STEP_SINCE,
  calls: [
    {
      id: `call-read-${file}`,
      activityKind: "tool.updated",
      itemType: "dynamic_tool_call",
      title: "Tool call",
      detail: `Read: {"file_path":"${file}"}`,
      toolName: "Read",
      input: { file_path: file },
      startedAt: STEP_SINCE,
    },
  ],
});
const edit = (file: string): ThreadLiveStep => ({
  kind: "calls",
  since: STEP_SINCE,
  calls: [
    {
      id: `call-edit-${file}`,
      activityKind: "tool.updated",
      itemType: "file_change",
      title: "File change",
      detail: `Edit: {"file_path":"${file}"}`,
      toolName: "Edit",
      input: { file_path: file },
      startedAt: STEP_SINCE,
    },
  ],
});
const command = (line: string): ThreadLiveStep => ({
  kind: "calls",
  since: STEP_SINCE,
  calls: [
    {
      id: `call-run-${line}`,
      activityKind: "tool.updated",
      itemType: "command_execution",
      title: "Command run",
      detail: `Bash: ${line}`,
      toolName: "Bash",
      command: line,
      startedAt: STEP_SINCE,
    },
  ],
});

const threadIdOf = (handle: string) => ThreadId.make(`thread-crew-${handle}`);

function shellOf(seat: Seat, state: ThreadState): EnvironmentThreadShell {
  const working = state.step !== undefined;
  const at = minutesAgo(state.ago);
  return {
    id: threadIdOf(seat.handle),
    environmentId: ENVIRONMENT,
    projectId: PROJECT,
    title: seat.displayName,
    modelSelection: {
      instanceId: ProviderInstanceId.make("claudeAgent"),
      model: "claude-opus-5-5",
    },
    runtimeMode: "full-access",
    interactionMode: "default",
    branch: null,
    worktreePath: null,
    latestTurn: {
      turnId: TurnId.make(`turn-${seat.handle}`),
      state: working ? "running" : "completed",
      requestedAt: at,
      startedAt: at,
      completedAt: working ? null : at,
      assistantMessageId: null,
    },
    createdAt: YESTERDAY,
    updatedAt: at,
    archivedAt: null,
    settledOverride: null,
    settledAt: null,
    session: working
      ? {
          threadId: threadIdOf(seat.handle),
          status: "running",
          providerName: "claudeAgent",
          runtimeMode: "full-access",
          activeTurnId: TurnId.make(`turn-${seat.handle}`),
          lastError: null,
          updatedAt: at,
        }
      : null,
    latestUserMessageAt: at,
    ...(state.asked === undefined
      ? {}
      : { latestUserMessagePreview: { role: "user", text: state.asked, createdAt: at } }),
    ...(state.said === undefined
      ? {}
      : { latestMessagePreview: { role: "assistant", text: state.said, createdAt: at } }),
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    hasActionableProposedPlan: false,
    ...(state.step === undefined ? {} : { liveStep: state.step }),
    crew: { crew: "main", crewmate: seat.handle, stint: 1 },
  } as EnvironmentThreadShell;
}

/** The crew was created at 14:01 and its Mate made the copies one after another (P21's 2m 13s). */
const CREATED_AT = todayAt(14, 1);
const COPIES_MADE: Readonly<Record<string, CopyMade>> = Object.fromEntries(
  SEATS.filter((seat) => seat.kind === "writer").map((seat, index) => {
    const took = [38, 52, 43];
    const from = took.slice(0, index).reduce((sum, seconds) => sum + seconds, 0);
    const to = from + (took[index] ?? 40);
    return [seat.handle, { startedAt: todayAt(14, 1, from), stoodAt: todayAt(14, 1, to) }];
  }),
);

/** A copy's times on the wire: a copy still being made, or failed, has not stood. */
const copyTimes = (
  made: CopyMade | undefined,
  state: CrewLaneState | undefined,
): Pick<NonNullable<Crewmate["lane"]>, "startedAt" | "stoodAt"> =>
  made === undefined
    ? {}
    : state === "creating" || state === "setting-up" || state === "failed"
      ? { startedAt: made.startedAt }
      : made;

/** A builder's part on the wire, where its seat is pinned to one. */
const partField = (handle: string): Pick<Crewmate, "part"> => {
  const part = PART_OF[handle];
  return part === undefined ? {} : { part };
};

function crewmateOf(
  seat: Seat,
  tasks: ReadonlyArray<CrewTask>,
  lanes: CrewState["lanes"] = {},
  made: Readonly<Record<string, CopyMade>> = COPIES_MADE,
): Crewmate {
  const mine = tasks.filter((entry) => entry.owner === seat.handle);
  const open = mine.find((entry) =>
    [
      "working",
      "rework",
      "blocked",
      "merging",
      "checking",
      "review",
      "ready",
      "landing",
      "waiting-on-you",
    ].includes(entry.state),
  );
  const writer = seat.kind === "writer";
  return {
    handle: seat.handle,
    displayName: seat.displayName,
    tint: seat.tint,
    kind: seat.kind,
    jobFirstLine: seat.job,
    jobVersion: 1,
    promptVersions: { running: { brief: 1, job: 1 }, current: { brief: 1, job: 1 } },
    login: {
      id: (seat.runs ?? ON_CLAUDE).login,
      label: (seat.runs ?? ON_CLAUDE).label,
      agent: (seat.runs ?? ON_CLAUDE).agent,
    },
    model: (seat.runs ?? ON_CLAUDE).model,
    effort: "medium",
    readOnly: !writer,
    host: writer ? (PART_OF[seat.handle] ?? writerPlace.host ?? null) : null,
    ...partField(seat.handle),
    currentThreadId: threadIdOf(seat.handle),
    stints: [
      {
        stint: 1,
        threadId: threadIdOf(seat.handle),
        state: "active",
        reason: null,
        lastCompactSummary: null,
        startedAt: YESTERDAY,
        retiredAt: null,
      },
    ],
    context: null,
    compactions: 0,
    memory: { entries: 0, unfiled: 0 },
    openTaskId: open?.id ?? null,
    queuedTaskIds: mine.filter((entry) => entry.state === "queued").map((entry) => entry.id),
    lane: writer
      ? {
          branch: `crew/main-${seat.handle}`,
          ahead: 0,
          insertions: 0,
          deletions: 0,
          dirty: false,
          check: null,
          state:
            lanes[seat.handle]?.state ??
            (open?.state === "rework" && open.id === SKY ? "conflicts" : "ready"),
          detail: lanes[seat.handle]?.detail ?? null,
          ...copyTimes(made[seat.handle], lanes[seat.handle]?.state),
        }
      : null,
    app: writer ? { state: "stopped", port: null, url: null } : null,
  };
}

interface CrewState {
  readonly tasks: ReadonlyArray<CrewTask>;
  readonly run: CrewRun | null;
  readonly attention: ReadonlyArray<CrewAttention>;
  readonly threads: Readonly<Record<string, ThreadState>>;
  readonly notShipped: number;
  /** Why a start cannot land now, in the Mate's words. */
  readonly refusal?: string;
  /** A builder's copy other than ready, by handle. */
  readonly lanes?: Readonly<
    Record<string, { readonly state: CrewLaneState; readonly detail?: string }>
  >;
}

/**
 * A login at the crew's 80% usage stop, `percent` full, holding `handles` since `ago` minutes; its
 * plan renews in six days.
 */
const atStop = (
  login: string,
  handles: ReadonlyArray<string>,
  percent: number,
  ago: number,
): CrewAttention => ({
  ...need("usage-limit", handles[0]!, null, { at: minutesAgo(ago) }),
  id: `usage-limit:${login}`,
  limit: {
    login,
    resetsAt: minutesAgo(-6 * 24 * 60),
    percent,
    stop: 80,
    handles: [...handles],
  },
});

const AT_REST = (ago: number): Readonly<Record<string, ThreadState>> =>
  Object.fromEntries(SEATS.map((seat) => [seat.handle, { ago }]));

const STATES: Readonly<Record<string, CrewState>> = {
  idle: {
    tasks: LANDED,
    run: null,
    attention: [],
    threads: AT_REST(26 * 60),
    notShipped: 1,
  },
  // The lead planned with no run on: the pieces wait for the person's Start.
  planned: {
    tasks: [...LANDED, ...planned("queued").slice(0, 2)],
    run: run({ state: "finished", elapsedMs: 5 * 3_600_000, spentUsd: 14.2 }),
    attention: [],
    threads: AT_REST(26 * 60),
    notShipped: 1,
  },
  // A run its person stopped left a piece begun with its builder.
  left: {
    tasks: [
      ...LANDED,
      task({
        id: CLOCK,
        number: 7,
        title: "Season clock on the server",
        owner: SERVER.handle,
        state: "working",
        standing: "started",
      }),
    ],
    run: run({ state: "stopped", elapsedMs: 5 * 3_600_000, spentUsd: 14.2 }),
    attention: [],
    threads: AT_REST(26 * 60),
    notShipped: 1,
  },
  // The same where a start cannot land: the pieces say why in place of Start.
  "planned-held": {
    tasks: [...LANDED, ...planned("queued").slice(0, 2)],
    run: null,
    attention: [],
    threads: AT_REST(26 * 60),
    notShipped: 1,
    refusal: "appdev isn't on main",
  },
  plan: {
    tasks: [...LANDED, ...planned("proposed")],
    run: run({ state: "finished", elapsedMs: 5 * 3_600_000, spentUsd: 14.2 }),
    attention: [need("plan", LEAD.handle, null)],
    threads: {
      ...AT_REST(26 * 60),
      [LEAD.handle]: {
        ago: 1,
        asked: "Add seasons to the world",
        said: "Three parts, one for each of them. The sky waits for the season clock.",
      },
    },
    notShipped: 1,
  },
  // The lead's plan on a run under way, its card at the end of the chat it reports to (`&from=chat`).
  "run-plan": {
    tasks: [...LANDED, ...planned("proposed")],
    run: run({ elapsedMs: 4 * 60_000, spentUsd: 0.4 }),
    attention: [need("plan", LEAD.handle, null)],
    threads: AT_REST(26 * 60),
    notShipped: 1,
  },
  working: {
    tasks: [
      ...LANDED,
      task({
        id: CLOCK,
        number: 7,
        title: "Season clock on the server",
        owner: SERVER.handle,
        state: "review",
      }),
      task({
        id: WEATHER,
        number: 8,
        title: "Seasons change weather and growth",
        owner: SYSTEMS.handle,
        state: "working",
      }),
      task({
        id: SKY,
        number: 9,
        title: "Seasons in the sky and in the editor",
        owner: CLIENTS.handle,
        state: "working",
      }),
      task({
        id: SNOW,
        number: 10,
        title: "Snow on the ground in winter",
        owner: CLIENTS.handle,
        state: "queued",
      }),
    ],
    run: run({}),
    attention: [],
    threads: {
      [LEAD.handle]: { ago: 2, step: read("/var/www/server/world/seasonClock.ts") },
      [SERVER.handle]: { ago: 5 },
      [SYSTEMS.handle]: { ago: 24, step: command("npm test") },
      [CLIENTS.handle]: { ago: 9, step: edit("/var/www/client/sky/seasonTint.ts") },
    },
    notShipped: 1,
  },
  needs: {
    tasks: [
      ...LANDED,
      task({
        id: CLOCK,
        number: 7,
        title: "Season clock on the server",
        owner: SERVER.handle,
        state: "blocked",
        question: "Should worlds made before today get seasons too, or only new ones?",
        startedAt: minutesAgo(3.17),
      }),
      task({
        id: WEATHER,
        number: 8,
        title: "Seasons change weather and growth",
        owner: SYSTEMS.handle,
        state: "ready",
        diffStat: { insertions: 312, deletions: 40 },
      }),
      task({
        id: SKY,
        number: 9,
        title: "Seasons in the sky and in the editor",
        owner: CLIENTS.handle,
        state: "working",
      }),
    ],
    run: run({ spentUsd: 9.1, elapsedMs: 160 * 60_000 }),
    attention: [
      need("question", SERVER.handle, CLOCK, {
        text: "Should worlds made before today get seasons too, or only new ones?",
      }),
      need("ready-to-land", SYSTEMS.handle, WEATHER),
    ],
    threads: {
      [LEAD.handle]: { ago: 40 },
      [SERVER.handle]: { ago: 4 },
      [SYSTEMS.handle]: { ago: 12 },
      [CLIENTS.handle]: { ago: 9, step: edit("/var/www/client/sky/seasonTint.ts") },
    },
    notShipped: 1,
  },
  // A crewmate's own conversation (P43): the lead's hand-out, the builder's question, the person's
  // answer and the builder at work again, its piece as its own card.
  "p43-pax": {
    tasks: [
      ...LANDED,
      task({
        id: CLOCK,
        number: 7,
        title: "Season clock on the server",
        owner: SERVER.handle,
        state: "working",
        startedAt: minutesAgo(3.17),
        answered: {
          question: "Should worlds made before today get seasons too, or only new ones?",
          answer: "Only new ones",
          at: minutesAgo(2),
        },
      }),
      task({
        id: WEATHER,
        number: 8,
        title: "Seasons change weather and growth",
        owner: SYSTEMS.handle,
        state: "working",
      }),
      task({
        id: SKY,
        number: 9,
        title: "Seasons in the sky and in the editor",
        owner: CLIENTS.handle,
        state: "working",
      }),
    ],
    run: run({ spentUsd: 9.1, elapsedMs: 160 * 60_000 }),
    attention: [],
    threads: {
      [LEAD.handle]: { ago: 40 },
      [SERVER.handle]: { ago: 1 },
      [SYSTEMS.handle]: { ago: 12 },
      [CLIENTS.handle]: { ago: 9, step: edit("/var/www/client/sky/seasonTint.ts") },
    },
    notShipped: 1,
  },
  stuck: {
    tasks: [
      ...LANDED,
      task({
        id: CLOCK,
        number: 7,
        title: "Season clock on the server",
        owner: SERVER.handle,
        state: "working",
      }),
      task({
        id: WEATHER,
        number: 8,
        title: "Seasons change weather and growth",
        owner: SYSTEMS.handle,
        state: "rework",
        reason: "rain falls upward on slopes",
        review: { verdict: "reject", note: "rain falls upward on slopes", by: LEAD.handle },
      }),
      task({
        id: SKY,
        number: 9,
        title: "Seasons in the sky and in the editor",
        owner: CLIENTS.handle,
        state: "rework",
      }),
    ],
    run: run({
      state: "paused",
      reason: "person",
      elapsedMs: 5 * 3_600_000,
      pausedAt: minutesAgo(8),
    }),
    attention: [
      need("stalled", SERVER.handle, CLOCK, {
        text: "when you stopped it",
        at: minutesAgo(8),
      }),
      need("sent-back", SYSTEMS.handle, WEATHER, { text: "rain falls upward on slopes" }),
      need("conflict", CLIENTS.handle, SKY, { paths: ["client/sky/sky.ts"] }),
    ],
    threads: {
      [LEAD.handle]: { ago: 20 },
      [SERVER.handle]: { ago: 8 },
      [SYSTEMS.handle]: { ago: 15 },
      [CLIENTS.handle]: { ago: 3 },
    },
    notShipped: 1,
  },
  broken: {
    tasks: [
      ...LANDED,
      task({
        id: CLOCK,
        number: 7,
        title: "Season clock on the server",
        owner: SERVER.handle,
        state: "queued",
      }),
      task({
        id: WEATHER,
        number: 8,
        title: "Seasons change weather and growth",
        owner: SYSTEMS.handle,
        state: "working",
      }),
      task({
        id: SKY,
        number: 9,
        title: "Seasons in the sky and in the editor",
        owner: CLIENTS.handle,
        state: "checking",
      }),
    ],
    run: run({}),
    attention: [
      need("copy-missing", SERVER.handle, null),
      need("check-failed", CLIENTS.handle, SKY, { text: "3 tests fail in client/sky" }),
    ],
    threads: {
      [LEAD.handle]: { ago: 12 },
      [SERVER.handle]: { ago: 30 },
      [SYSTEMS.handle]: { ago: 6, step: edit("/var/www/systems/weather/rain.ts") },
      [CLIENTS.handle]: { ago: 2 },
    },
    notShipped: 1,
    lanes: { [SERVER.handle]: { state: "missing" } },
  },
  // One login at the crew's usage stop: Game systems, on Codex, waits for its plan to renew while
  // the two on Claude work on; the login's one row says whose plan, how full, until when.
  held: {
    tasks: [
      ...LANDED,
      task({
        id: CLOCK,
        number: 7,
        title: "Season clock on the server",
        owner: SERVER.handle,
        state: "working",
      }),
      task({
        id: WEATHER,
        number: 8,
        title: "Seasons change weather and growth",
        owner: SYSTEMS.handle,
        state: "working",
      }),
      task({
        id: SKY,
        number: 9,
        title: "Seasons in the sky and in the editor",
        owner: CLIENTS.handle,
        state: "working",
      }),
    ],
    run: run({}),
    attention: [atStop("codex", [SYSTEMS.handle], 84, 9)],
    threads: {
      [LEAD.handle]: { ago: 30 },
      [SERVER.handle]: { ago: 2, step: command("npm test") },
      [SYSTEMS.handle]: { ago: 9 },
      [CLIENTS.handle]: { ago: 4, step: edit("/var/www/client/sky/seasonTint.ts") },
    },
    notShipped: 1,
  },
  // Every login at the crew's usage stop: nobody works, so the crew reads as at its limit, one row
  // per login, each going on by itself when its plan renews.
  "at-limit": {
    tasks: [
      ...LANDED,
      task({
        id: CLOCK,
        number: 7,
        title: "Season clock on the server",
        owner: SERVER.handle,
        state: "working",
      }),
      task({
        id: WEATHER,
        number: 8,
        title: "Seasons change weather and growth",
        owner: SYSTEMS.handle,
        state: "working",
      }),
      task({
        id: SKY,
        number: 9,
        title: "Seasons in the sky and in the editor",
        owner: CLIENTS.handle,
        state: "queued",
      }),
    ],
    run: run({ usagePercent: 82 }),
    attention: [
      atStop("claudeAgent", [LEAD.handle, SERVER.handle, CLIENTS.handle], 82, 14),
      atStop("codex", [SYSTEMS.handle], 84, 9),
    ],
    threads: AT_REST(14),
    notShipped: 1,
  },
  paused: {
    tasks: [
      ...LANDED,
      task({
        id: CLOCK,
        number: 7,
        title: "Season clock on the server",
        owner: SERVER.handle,
        state: "landed",
        landedCommit: "a1b2c3d",
        landedAt: minutesAgo(30),
      }),
      task({
        id: WEATHER,
        number: 8,
        title: "Seasons change weather and growth",
        owner: SYSTEMS.handle,
        state: "working",
      }),
      task({
        id: SKY,
        number: 9,
        title: "Seasons in the sky and in the editor",
        owner: CLIENTS.handle,
        state: "queued",
      }),
    ],
    run: run({ state: "paused", reason: "person", elapsedMs: 95 * 60_000, usagePercent: 52 }),
    attention: [],
    threads: AT_REST(6),
    notShipped: 2,
  },
  "run-stopped": {
    tasks: [
      ...LANDED,
      task({
        id: CLOCK,
        number: 7,
        title: "Season clock on the server",
        owner: SERVER.handle,
        state: "ready",
        diffStat: { insertions: 128, deletions: 12 },
      }),
      task({
        id: WEATHER,
        number: 8,
        title: "Seasons change weather and growth",
        owner: SYSTEMS.handle,
        state: "working",
      }),
    ],
    run: run({ state: "stopped", elapsedMs: 40 * 60_000 }),
    attention: [need("ready-to-land", SERVER.handle, CLOCK)],
    threads: {
      ...AT_REST(9),
      [SYSTEMS.handle]: { ago: 3, step: command("npm test") },
    },
    notShipped: 1,
  },
  finished: {
    tasks: [
      ...LANDED,
      ...planned("landed").map((entry, index) => ({
        ...entry,
        landedCommit: `f00d${String(index)}`,
        landedAt: minutesAgo(10 + index * 20),
      })),
    ],
    run: run({ state: "finished", elapsedMs: 3 * 3_600_000 }),
    attention: [],
    threads: AT_REST(10),
    notShipped: 4,
  },
  "p47-parts": {
    tasks: [],
    run: null,
    attention: [],
    threads: AT_REST(60),
    notShipped: 0,
  },
  "p48-pin": {
    tasks: [],
    run: null,
    attention: [],
    threads: AT_REST(60),
    notShipped: 0,
  },
  "p49-pax": {
    tasks: [],
    run: null,
    attention: [],
    threads: AT_REST(60),
    notShipped: 0,
  },
  "p50-asked": {
    // Pax has built for a minute and forty seconds.
    tasks: [potSize("working", { startedAt: new Date(Date.now() - 100_000).toISOString() })],
    run: null,
    attention: [],
    threads: {
      ...AT_REST(60),
      [PAX.handle]: { ago: 1, asked: POT_ASK, said: POT_SAID },
    },
    notShipped: 0,
  },
  "p52-draft": {
    tasks: [
      // Its landing went out on Lark's Draft's branch; the flow reads no HQ, so its card stays at
      // Draft opened (the Draft's own card: the work card flow's p52-draft).
      potSize("landed", {
        landedCommit: "9f3c1e2",
        landedAt: minutesAgo(1),
        delivered: true,
        deliveredOn: "mate/p-lark/15",
      }),
    ],
    run: null,
    attention: [],
    threads: {
      ...AT_REST(60),
      [PAX.handle]: { ago: 1, asked: POT_ASK, said: POT_DONE },
    },
    notShipped: 0,
  },
};

/** The Mate's dev services: the plant shop's three parts, else Mossgate's one. */
const DEV_HOSTS = PARTS ? ["storefront", "admin", "api"] : ["appdev"];

/** The crew card Fen drew in its chat; the standing crew is the one it set up. */
const CARD = crewCardFence(SEATS, GOAL.body, pooled ? "tinypool" : "appdev");
function snapshotOf(state: CrewState): CrewSnapshot {
  return {
    crewId: "main",
    crews: ["main"],
    status: "applied",
    seq: 1,
    crew: {
      name: DEFINITION.name,
      briefTitle: GOAL.title,
      briefVersion: 1,
      briefExcerpt: GOAL.body.split("\n")[0] ?? "",
      ask: CARD.key,
      createdAt: CREATED_AT,
    },
    crewmates: SEATS.map((seat) => crewmateOf(seat, state.tasks, state.lanes)),
    hosts: pooled
      ? []
      : DEV_HOSTS.map((host) => ({
          host,
          integration: null,
          crewPorts: [],
          served: { by: "tree" as const },
          claim: { state: "none" as const, handle: null, grantWaiting: false },
        })),
    board: { tasks: state.tasks },
    run: state.run,
    attention: state.attention,
    devHosts: pooled
      ? []
      : [...DEV_HOSTS, ...(SEVERAL ? ["apidev"] : [])].map((host) => ({ host, database: false })),
    landedNotDelivered: state.notShipped,
    ...(state.refusal === undefined ? {} : { landing: { hosts: [], refusal: state.refusal } }),
    lastError: null,
  };
}

/* ------------------------------------------------------------ the crew home */

const VALE: Seat = {
  handle: "vale",
  displayName: "Vale",
  tint: "rose",
  kind: "reader",
  job: "Reviews every fix before it goes in.",
};

/** Where a builder works: pinned to its part in the plant shop, else the Mate's one place. */
const pinnedPlace = (handle: string): Pick<CrewMemberSpec, "host" | "pool" | "pinned"> => {
  const part = PART_OF[handle];
  return part === undefined ? writerPlace : { host: part, pinned: true };
};

/** A seat as its crew home writes it. */
const memberOf = (seat: Seat): CrewMemberSpec => ({
  handle: seat.handle,
  displayName: seat.displayName,
  kind: seat.kind,
  readOnly: seat.kind !== "writer",
  tint: seat.tint,
  ...(seat.kind === "writer"
    ? {
        ...pinnedPlace(seat.handle),
        setup: "npm ci",
        check: "npm test",
        run: "npm run dev",
      }
    : {}),
  restartAfterMerge: false,
  afterLandRestart: false,
  login: (seat.runs ?? ON_CLAUDE).login,
  model: (seat.runs ?? ON_CLAUDE).model,
  effort: "medium",
  env: {},
  migrations: [],
  job:
    seat === SYSTEMS
      ? "How life in the Mossgate world works: seasons, weather, growth, and the creatures and what they need. Its code is src/systems, with its tests.\n"
      : `${seat.job}\n`,
});

const DEFINITION: CrewDefinition = (() => {
  const { title, text } = crewGoalMarkdown(GOAL);
  return {
    crew: "crew",
    name: PARTS ? "Parts crew" : "Feature crew",
    brief: parseBrief(title, text),
    members: SEATS.map(memberOf),
  };
})();

/** The crew as Fen set it up. */
const HOME: CrewFiles = { crewId: "main", files: renderCrewHome(DEFINITION) };
/**
 * P47: Lark's other crews, made before the Parts crew and free, so the tab folds them under it —
 * Nell leading Theo, Pax and Edda, and Nell leading Edda with Vale reviewing.
 */
const NELL: Seat = {
  handle: "nell",
  displayName: "Nell",
  tint: "olive",
  kind: "lead",
  job: "Plans each task and splits it into pieces.",
};
const FOLDED: ReadonlyArray<{ readonly definition: CrewDefinition; readonly seats: Seat[] }> = PARTS
  ? [
      {
        crew: "feature",
        name: "Feature crew",
        seats: [NELL, PARTS_SEATS[1]!, PAX, PARTS_SEATS[2]!],
      },
      { crew: "fixes", name: "Fix crew", seats: [NELL, PARTS_SEATS[2]!, VALE] },
    ].map(({ crew, name, seats }) => ({
      definition: { crew, name, brief: DEFINITION.brief, members: seats.map(memberOf) },
      seats,
    }))
  : [];

/** Each crew's files as the Crew tab reads them, by crew id. */
const CREW_FILES: ReadonlyArray<readonly [string, CrewFiles]> = TAB_CREWS
  ? crewTabFiles(TAB_CREWS, ["crew2"])
  : [
      ["", HOME],
      ["main", HOME],
      ...FOLDED.map(
        ({ definition }) =>
          [
            definition.crew,
            { crewId: definition.crew, files: renderCrewHome(definition) },
          ] as const,
      ),
    ];

/**
 * Each crew's files as the tab reads them, by crew id: its home, and the Mate's crewmates of every
 * crew, as a crew's files carry them (a new crew's too, before anything of it is written).
 */
function crewTabFiles(
  crews: ReadonlyArray<TabCrew>,
  extra: ReadonlyArray<string>,
): ReadonlyArray<readonly [string, CrewFiles]> {
  const crewmatesOf = (home: CrewDefinition) =>
    renderCrewHome(home).find((file) => file.path === CREWMATES_FILE)?.content ?? "";
  const mates = crews
    .filter(({ home }) => home.members.length > 0)
    .map(({ home }) => crewmatesOf(home))
    .reduce((all, next) => (all === "" ? next : mergeCrewmates(all, next)), "");
  const withMates = (crewId: string, files: ReadonlyArray<CrewHomeFile>): CrewFiles => ({
    crewId,
    files: [
      ...files.filter((file) => file.path !== CREWMATES_FILE),
      ...(mates === "" ? [] : [{ path: CREWMATES_FILE, content: mates }]),
    ],
  });
  return [
    ...crews.map(
      ({ snapshot, home }) =>
        [
          snapshot.crewId,
          withMates(snapshot.crewId, home.members.length === 0 ? [] : renderCrewHome(home)),
        ] as const,
    ),
    ...extra.map((crewId) => [crewId, withMates(crewId, [])] as const),
  ];
}

/* ------------------------------------------------------------ the tab */

const noop = () => {};

const MAXIMIZED = params.get("max") === "1";
/** The left menu's width: the owner's 435 by default, `?menu=` for another. */
const MENU = Number(params.get("menu") ?? 435);

/** The crew a report names: who holds what, by the names its receipt carries. */
const REPORT_FACES = [
  ["tove", "Tove", "sky"],
  ["rin", "Rin", "amber"],
  ["oskar", "Oskar", "olive"],
  ["lume", "Lume", "violet"],
  ["ash", "Ash", "rose"],
].map(([handle, displayName, tint]) => ({
  handle: handle!,
  displayName: displayName!,
  tint: tint as MateTintId,
  working: false,
  chat: ThreadId.make(`thread-${handle!}`),
}));

const ADDED = ["Main navigation", "Breadcrumbs"];
const BRANCH = { host: "appdev", branch: "ui/navigation", head: "c".repeat(40) };

/** The owner's case: stopped with nine pieces in four crewmates' copies and eight reviews open. */
const HELD = [
  { task: "Foundations: shared controls in every app, tokens and type", copy: "Tove" },
  { task: "Shared: one header and footer across the apps", copy: "Tove" },
  { task: "Tokens: colour and spacing for both themes", copy: "Tove" },
  { task: "Shop: product list, filters and the basket", copy: "Rin" },
  { task: "Checkout: address, payment and the receipt", copy: "Rin" },
  { task: "Account: sign in, profile and saved addresses", copy: "Oskar" },
  { task: "Search: instant results across products and help", copy: "Oskar" },
  { task: "Help centre: articles, search and contact", copy: "Lume" },
  { task: "Notices: the banner and the inbox", copy: "Lume" },
  ...[
    "Foundations",
    "Shared",
    "Tokens",
    "Shop",
    "Checkout",
    "Account",
    "Search",
    "Help centre",
  ].map((piece) => ({ task: `Review ${piece}`, copy: null })),
];

/** The crew-run card whose press started the reported run, by its key in the conversation. */
const REPORT_ASK = "crew-run-navigation";
/** The crew whose run is reported, by its id and by the name that heads its report. */
const REPORT_CREW_ID = "navigation";
const REPORT_CREW = "Navigation crew";

/**
 * The crew's report in each way a run ends, as the Mate's conversation draws it: on the card's
 * line, with the crew's one line where the report arrived; `given` as the report of a run Give it a
 * task started draws it, under the crew's name; `old` and `text` as reports recorded before they
 * named their card and their crew draw it.
 */
const REPORTS: Readonly<
  Record<string, { readonly receipt: CrewRunEndReceipt } | { readonly text: string }>
> = {
  stopped: {
    receipt: {
      run: "run-1",
      ask: REPORT_ASK,
      crew: REPORT_CREW_ID,
      end: { kind: "not-finished", holding: HELD },
      landed: [],
    },
  },
  given: {
    receipt: {
      run: "run-2",
      crew: REPORT_CREW_ID,
      end: { kind: "draft", drafts: [{ ...BRANCH, number: 12 }], holding: [] },
      landed: ADDED,
    },
  },
  old: { receipt: { end: { kind: "not-finished", holding: HELD }, landed: [] } },
  "stopped-landed": {
    receipt: {
      run: "run-1",
      ask: REPORT_ASK,
      crew: REPORT_CREW_ID,
      end: { kind: "not-finished", holding: HELD.slice(3, 5) },
      landed: [...ADDED, "Skip link", "Search endpoint"],
      // Where a stopped run left each landing: handed to its Draft, waiting on a builder's own
      // copy, and in a dev service's tree.
      places: [
        { task: "Main navigation", place: { kind: "draft", number: 12, branch: BRANCH.branch } },
        { task: "Breadcrumbs", place: { kind: "copy", copy: "Tove", number: 12 } },
        { task: "Skip link", place: { kind: "copy", copy: "Tove", number: 12 } },
        { task: "Search endpoint", place: { kind: "tree", host: "apidev", branch: "api/search" } },
      ],
    },
  },
  landed: {
    receipt: {
      run: "run-1",
      ask: REPORT_ASK,
      crew: REPORT_CREW_ID,
      end: { kind: "draft", drafts: [{ ...BRANCH, number: 12 }], holding: [] },
      landed: ADDED,
    },
  },
  "landed-holding": {
    receipt: {
      run: "run-1",
      ask: REPORT_ASK,
      crew: REPORT_CREW_ID,
      end: { kind: "draft", drafts: [BRANCH], holding: [HELD[7]!, HELD[16]!] },
      landed: ADDED,
    },
  },
  "two-drafts": {
    receipt: {
      run: "run-1",
      ask: REPORT_ASK,
      crew: REPORT_CREW_ID,
      end: {
        kind: "draft",
        drafts: [BRANCH, { host: "apidev", branch: "api/search", head: "d".repeat(40) }],
        holding: [],
      },
      landed: [...ADDED, "Search endpoint"],
    },
  },
  "read-only": {
    receipt: {
      run: "run-1",
      ask: REPORT_ASK,
      crew: REPORT_CREW_ID,
      end: { kind: "no-draft" },
      landed: [],
    },
  },
  text: {
    text: "The crew's run finished. Main navigation and Breadcrumbs are in Wren's code, on ui/navigation.",
  },
};

/**
 * A run Give it a task started, finished, its card in the conversation as a crew-run row draws it
 * (the crew's current run, no card's press), and its report right under it: the crew's one line.
 */
const TOLD = CREW_RUN_CARD_STATES.oneEnded;

const COLUMN = STATES[STATE] ?? STATES.idle!;
const SNAPSHOT = snapshotOf(COLUMN);
/**
 * `&then=<state>&at=<ms>`: the crew moves on to that state in place, `at` ms after the page opens
 * (3000 by default), as a feed's next frame moves it: the card's change can be watched frame by frame.
 */
const THEN = STATES[params.get("then") ?? ""];
const LATER =
  THEN === undefined
    ? undefined
    : { snapshot: snapshotOf(THEN), atMs: Number(params.get("at") ?? 3000) };
const SHELLS: ReadonlyArray<EnvironmentThreadShell> = SEATS.map((seat) =>
  shellOf(seat, COLUMN.threads[seat.handle] ?? { ago: 60 }),
);

/** The Mate's crews as the tab stacks them: a page state's, else Fen's crew after any folded ones. */
function crewsRead(): ReadonlyArray<CrewOfMate> {
  if (TAB_CREWS !== undefined) {
    return TAB_CREWS.map(({ snapshot }) => ({
      crewId: snapshot.crewId,
      crew: {
        status: snapshot.status,
        snapshot,
        view: snapshot.status === "applied" ? deriveCrewView(snapshot, [], readCrewThread) : null,
        current: true,
      },
    }));
  }
  const main = { crewId: "main", crew: crewRead() };
  if (FOLDED.length > 0) {
    return [
      ...FOLDED.map(({ definition, seats }) => {
        const snapshot: CrewSnapshot = {
          ...SNAPSHOT,
          crewId: definition.crew,
          crew: {
            name: definition.name,
            briefTitle: GOAL.title,
            briefVersion: 1,
            briefExcerpt: "",
          },
          crewmates: seats.map((seat) => crewmateOf(seat, [])),
          board: { tasks: [] },
          run: null,
          attention: [],
          landedNotDelivered: 0,
        };
        return {
          crewId: definition.crew,
          crew: {
            status: "applied" as const,
            snapshot,
            view: deriveCrewView(snapshot, [], readCrewThread),
            current: true,
          },
        };
      }),
      main,
    ];
  }
  return [main];
}

const NONE: CrewSnapshot = {
  ...SNAPSHOT,
  status: "none",
  crew: null,
  crewmates: [],
  hosts: [],
  board: { tasks: [] },
  run: null,
  attention: [],
  landedNotDelivered: 0,
};

/** The crew before it is created: its crew home alone. */
const UNCREATED = new Set(["crewmate", "crewmate-new"]);

function crewRead(): CrewRead {
  if (STATE === "off") return { status: "off", snapshot: null, view: null, current: false };
  if (UNCREATED.has(STATE)) {
    return { status: "none", snapshot: NONE, view: null, current: true };
  }
  const view = deriveCrewView(SNAPSHOT, SHELLS, readCrewThread);
  return { status: "applied", snapshot: SNAPSHOT, view, current: true };
}

// A crewmate opens in place of the seats, as its menu on the conversation's line asks for it.
if (STATE === "crewmate") {
  useCrewViewAskStore
    .getState()
    .ask(ENVIRONMENT, { kind: "crewmate", handle: pooled ? null : SYSTEMS.handle });
}
// P48: Pax's page, its Works in pinned to the storefront.
if (STATE === "p48-pin") {
  useCrewViewAskStore.getState().ask(ENVIRONMENT, { kind: "crewmate", handle: PAX.handle });
}
if (STATE === "crewmate-new") {
  useCrewViewAskStore
    .getState()
    .ask(ENVIRONMENT, { kind: "crewmate", handle: null, seat: "writer" });
}

/** Each crewmate's chat as its row reads it: at work on its step, or at rest. */
const ACTIVITIES = new Map(
  SHELLS.map(
    (shell) =>
      [
        shell.id,
        threadAgentActivity(shell, undefined, { nowMs: Date.now(), liveStepWords }),
      ] as const,
  ),
);

/** The tab reads its crewmates' chats through the app's atoms: the harness answers them. */
const ACTIVITIES_ATOM = environmentActivitiesAtom(ENVIRONMENT);
/** Fen's project in its application, so a run's Board task has a Board to open at. */
const PLACEMENTS = new Map<string, HqPlacement>([
  [PROJECT, { appId: "app-mossgate", appName: "Mossgate", kind: "mate", mate: null }],
]);
/**
 * Each crew's files, held for the page's life: the family is kept only weakly, and once collected
 * a new one would answer the tab with files not read yet.
 */
const CREW_FILES_OF = crewFilesAtom(ENVIRONMENT);
const TAB_REGISTRY = emptyInventoryRegistry(
  AtomRegistry.make({
    initialValues: [
      [ACTIVITIES_ATOM, ACTIVITIES, { skipInitialRun: true }],
      [hqPlacementsAtom, PLACEMENTS, { skipInitialRun: true }],
      ...CREW_FILES.map(
        ([crewId, files]) =>
          [
            CREW_FILES_OF(crewId),
            {
              state: "known" as const,
              value: files,
              asOf: { ordinal: 1, atMs: 0 },
              coverage: "complete" as const,
              freshness: { kind: "settled" as const },
            },
            { skipInitialRun: true },
          ] as const,
      ),
      [
        zeropsMatesAtom,
        new Map([
          [
            ENVIRONMENT,
            {
              ...FEN,
              projectId: PROJECT,
              shape: MATE_SHAPE_OF_TINT[FEN.tint],
              project: "Mossgate",
              projectUrl: "https://app.zerops.io/project/harness",
              connected: true,
            },
          ],
        ]),
        { skipInitialRun: true },
      ],
    ],
  }),
);
// Held for the page's life: an atom nobody watches yet would drop its answer before the tab reads it.
TAB_REGISTRY.mount(ACTIVITIES_ATOM);
TAB_REGISTRY.mount(hqPlacementsAtom);
TAB_REGISTRY.mount(zeropsMatesAtom);
for (const [crewId] of CREW_FILES) TAB_REGISTRY.mount(CREW_FILES_OF(crewId));

/** The tab's column over the fixture crew, as the viewer the harness was asked for sees it. */
function Column() {
  return (
    <CrewPanelBody
      accessOf={(snapshot) =>
        crewAccess({
          readsAlong: READS_ALONG,
          snapshot,
          lockOf,
          defaultLogin: "claudeAgent",
          reading: false,
        })
      }
      costOf={() => ({ meter: METER, plan: "your Claude plan" })}
      crews={crewsRead()}
      environmentId={ENVIRONMENT}
      mate={FEN}
      onAskMate={async () => null}
      onSignIn={noop}
      {...(TAB?.opened === undefined ? {} : { opened: TAB.opened })}
      {...(TAB?.runs === undefined ? {} : { runs: TAB.runs })}
      providers={CREW_AGENTS}
      reader={{ name: "Dana Novak", picture: null, colleague: READS_ALONG }}
    />
  );
}

/** A task its crew's report alone tells, as its lifecycle card. */
function ReportedTask({
  run,
  title,
}: {
  readonly run: ReturnType<typeof crewRunCard>;
  readonly title: string;
}) {
  return <CrewTaskStill frame={CREW_TASK_FRAME} state={{ card: run, title }} />;
}

/**
 * The app's row with the left menu, the conversation, and the Crew panel.
 * The maximized panel takes the conversation's room.
 */
function Harness() {
  if (STATE === "given-told") {
    const card = crewRunNow(TOLD.input);
    return (
      <div
        className="flex min-h-screen bg-background text-foreground"
        data-kit-state={`crew/${STATE}`}
      >
        <div className="shrink-0 border-e border-border bg-sidebar" style={{ width: MENU }} />
        <main className="mx-auto w-full min-w-0 max-w-3xl px-6 py-10">
          <div className="grid gap-8" data-crew-report-rows="">
            {card === null ? null : <ReportedTask run={card} title={TOLD.title} />}
            <CrewReportAnchor
              crewName={TOLD.input.crew?.crew?.name ?? null}
              said={TOLD.input.report === null ? null : crewReportSaid(TOLD.input.report)}
            />
          </div>
        </main>
      </div>
    );
  }
  if (STATE === "gone") {
    return (
      <div className="flex min-h-screen bg-background text-foreground" data-kit-state="crew/gone">
        <div className="shrink-0 border-e border-border bg-sidebar" style={{ width: MENU }} />
        <main className="mx-auto w-full min-w-0 max-w-3xl px-6 py-10">
          <GoneCrewRunRow
            at={minutesAgo(14)}
            receipt={{
              run: "run-1",
              crew: REPORT_CREW_ID,
              end: { kind: "not-finished", holding: HELD.slice(3, 5) },
              landed: ADDED,
            }}
            title={REPORT_CREW}
          />
        </main>
      </div>
    );
  }
  const report = REPORTS[STATE];
  if (report !== undefined) {
    return (
      <div
        className="flex min-h-screen bg-background text-foreground"
        data-kit-state={`crew/${STATE}`}
      >
        <div className="shrink-0 border-e border-border bg-sidebar" style={{ width: MENU }} />
        <main className="mx-auto w-full min-w-0 max-w-3xl px-6 py-10">
          {"receipt" in report && report.receipt.ask !== undefined ? (
            <div className="grid gap-8" data-crew-report-rows="">
              {/* The card stands in the Mate's answer, on the words' edge, as the turn does: a run
                  a later run replaced, told by its report alone. */}
              <div className={TEXT_EDGE}>
                <ReportedTask
                  run={crewRunCard({
                    key: REPORT_ASK,
                    proposal: null,
                    crew: null,
                    report: report.receipt,
                    answered: new Set(),
                    working: new Set(),
                    mateName: "Wren",
                    viewer: { kind: "runs" },
                    ready: true,
                    stops: true,
                    draftHeld: null,
                    meter: METER,
                    plan: "your Claude plan",
                    nowMs: 0,
                    clock: "24-hour",
                    opensChanges: true,
                    openLogins: [],
                  })}
                  title="Build the shop's navigation"
                />
              </div>
              <CrewReportAnchor crewName={REPORT_CREW} said={crewReportSaid(report.receipt)} />
            </div>
          ) : (
            <CrewReportView
              {...report}
              // A report recorded before reports named their crew is headed The crew.
              crewName={
                "receipt" in report && report.receipt.crew !== undefined ? REPORT_CREW : null
              }
              faces={REPORT_FACES}
              mateName="Wren"
              onOpen={noop}
              onOpenChat={noop}
            />
          )}
        </main>
      </div>
    );
  }
  if (STATE === "states") return <StateSheet />;
  if (TAB !== undefined || TAB_VIEW) return <TabPage />;
  return (
    <div className="flex h-screen bg-background text-foreground" data-kit-state={`crew/${STATE}`}>
      <div className="shrink-0 border-e border-border bg-sidebar" style={{ width: MENU }} />
      {MAXIMIZED ? (
        <div className="w-0 flex-none" />
      ) : (
        <CrewChat
          chat={CHAT}
          crew={crewRead()}
          environmentId={ENVIRONMENT}
          fence={CARD.code}
          mate={FEN}
          seats={SEATS}
          threads={COLUMN.threads}
          before={LONG}
          later={LATER}
          runHere={FROM_CHAT}
          {...(STATE === "p50-asked"
            ? { pill: PARTS_PILLS.asked }
            : STATE === "p52-draft"
              ? { pill: PARTS_PILLS.draft }
              : {})}
        />
      )}
      <HarnessPage page="crew" width={PANEL}>
        <RegistryContext value={TAB_REGISTRY}>
          <Column />
        </RegistryContext>
      </HarnessPage>
    </div>
  );
}

/** The reader's avatar stands in Reviews while no crewmate does. */
const DANA = { id: "dana", name: "Dana Novak", picture: null };

/** What a colleague's crew has under way, as the card lists it for a reader. */
const READ_ALONG_PIECES: NonNullable<ComponentProps<typeof CrewSection>["pieces"]> = [
  {
    piece: {
      taskId: "piece-2",
      title: "Find an entry by its words",
      handle: "theo",
      moves: true,
      why: null,
      time: null,
    },
    since: new Date(Date.now() - 1_165_000).toISOString(),
    face: { tint: "amber", shape: MATE_SHAPE_OF_TINT.amber, name: "Theo" },
  },
];

/**
 * One crew's card as its host draws it, drawn alone: its line and its faces from the same logic,
 * every press a no-op; on `give`, Give it a task offers the Board's backlog, on `give-held` why the
 * crew can't start, on `give-empty` an
 * empty Board and New task….
 */
function TabCard({ crew, give }: { readonly crew: TabCrew; readonly give: boolean }) {
  const { snapshot } = crew;
  const atWork = snapshot.run !== null && snapshot.run.state === "running";
  // The fixture's crewmates holding a piece while the run works stand for those whose turn runs.
  const working = new Set(
    atWork
      ? snapshot.crewmates.flatMap((row) => (row.openTaskId === null ? [] : [row.handle]))
      : [],
  );
  const seats = crewCardSeats({
    crewmates: snapshot.crewmates,
    members: [],
    working,
    asks: crewAsking(snapshot.attention, snapshot.crewmates),
  });
  // What its run waits on the reader for, as the host reads it.
  const waits = atWork
    ? crewRunStanding(
        {
          snapshot,
          mateName: OPAL.name,
          nowMs: 0,
          clock: "24-hour",
          working,
          meter: "plan",
          acts: true,
          canFix: (need) => crewNeedFixable(need, snapshot, OPAL.name, []),
        },
        snapshot.run,
      ).waits
    : null;
  const line = crewTabLine({
    mode: crew.made === undefined ? "shown" : "new",
    seats,
    atWork,
    upNext: snapshot.upNext === undefined ? undefined : (snapshot.upNext.task ?? null),
    copies: crewCopies(snapshot.crewmates),
    crewId: snapshot.crewId,
    needs: snapshot.attention,
    crewmates: snapshot.crewmates,
  });
  const pieces = snapshot.board.tasks;
  return (
    <div data-crew-id={snapshot.crewId}>
      <CrewSection
        error={null}
        ghostMenu={undefined}
        line={line}
        lineUp={crewLineUp({ seats, you: DANA, editing: false, size: 44 })}
        lock={
          crew.reads === true
            ? {
                words: crewLockWords("reads-along"),
                icon: <LockIcon aria-hidden="true" />,
                press: null,
              }
            : null
        }
        pieces={crew.reads === true ? READ_ALONG_PIECES : []}
        name={snapshot.crew?.name ?? ""}
        removable={line.kind === "create" ? null : line.kind !== "work"}
        onFace={noop}
        onName={noop}
        onRemoveFace={undefined}
        presses={{
          busy: false,
          mateName: OPAL.name,
          give: {
            tasks: give && STATE === "give" ? GIVE_TASKS : [],
            giving: null,
            onGive: noop,
            onNewTask: noop,
            held:
              STATE === "give-held"
                ? {
                    words: "The crew can't start yet: appdev isn't on main.",
                    ask: "Ask Lark to move it",
                    onAsk: noop,
                  }
                : null,
          },
          work: atWork
            ? {
                title: snapshot.crew?.briefTitle ?? "",
                count: {
                  done: pieces.filter((piece) => piece.state === "landed").length,
                  total: pieces.length,
                },
                // The run card's meter: a segment per piece, the landed ones first.
                meter: {
                  segments: pieces
                    .map((piece) =>
                      piece.state === "landed" ? ("done" as const) : ("left" as const),
                    )
                    .toSorted((a, b) => (a === b ? 0 : a === "done" ? -1 : 1)),
                  done: pieces.filter((piece) => piece.state === "landed").length,
                  total: pieces.length,
                },
                need: waits === null ? null : crewWaitLine(waits),
                onOpen: noop,
                onAnswer: noop,
              }
            : null,
          takesOff:
            snapshot.upNext === undefined
              ? null
              : { label: "Put back", name: "Put back on the Board", press: noop },
          onFix: noop,
          onNeed: noop,
          onEdit: noop,
          onDone: noop,
          onRemoveCrew: noop,
          onRemove: noop,
          onKeep: noop,
          onCreate: noop,
          creating: crew.made === "creating",
          onCancel: noop,
          asksFirst: {
            ...crewAsksFirst(
              {},
              seats.some((seat) => seat.kind === "lead"),
            ),
            onChange: noop,
          },
        }}
      />
    </div>
  );
}

/**
 * Presses a control once the page is drawn, as a person does: a popover or a menu stands open. The
 * press waits for the next frame, which strict mode's first, cancelled run never reaches.
 */
function usePressOnce(selector: string | undefined) {
  useEffect(() => {
    if (selector === undefined) return;
    const frame = requestAnimationFrame(() => {
      const target = document.querySelector<HTMLElement>(selector);
      if (target === null) return;
      const press = { bubbles: true, cancelable: true, button: 0, pointerId: 1, isPrimary: true };
      const pointer = { ...press, pointerType: "mouse", view: window };
      target.dispatchEvent(new PointerEvent("pointerdown", { ...pointer, buttons: 1 }));
      target.dispatchEvent(new MouseEvent("mousedown", { ...pointer, buttons: 1 }));
      target.dispatchEvent(new PointerEvent("pointerup", pointer));
      target.dispatchEvent(new MouseEvent("mouseup", pointer));
      target.dispatchEvent(new MouseEvent("click", pointer));
    });
    return () => cancelAnimationFrame(frame);
  }, [selector]);
}

/** The page of crews in the panel beside an empty conversation, as the board's crops frame it. */
function TabPage() {
  usePressOnce(GIVE ? '[data-crew-id="guestbook"] [data-crew-line="give"] button' : TAB?.press);
  return (
    <div className="flex h-screen bg-background text-foreground" data-kit-state={`crew/${STATE}`}>
      <div className="shrink-0 border-e border-border bg-sidebar" style={{ width: MENU }} />
      <div className="min-w-0 flex-1" />
      <HarnessPage page="crew" width={PANEL}>
        <RegistryContext value={TAB_REGISTRY}>
          {TAB === undefined ? (
            <CrewPanelFrame status="applied">
              <PanelPageBody>
                {GIVE_CREWS.map((crew, index) => (
                  <TabCard crew={crew} give={index === 0} key={crew.snapshot.crewId} />
                ))}
              </PanelPageBody>
            </CrewPanelFrame>
          ) : (
            <Column />
          )}
        </RegistryContext>
      </HarnessPage>
    </div>
  );
}

/** `states`: a card's harder cases side by side, each under its caption. */
function StateSheet() {
  return (
    <div className="grid min-h-screen place-items-center bg-background p-10 text-foreground">
      <div className="grid grid-cols-3 gap-x-10 gap-y-12" data-kit-state="crew/states">
        {STATE_SHEET.map(({ caption, crew }) => (
          <div className="flex w-125 flex-col gap-2" key={caption}>
            <Text variant="label">{caption}</Text>
            <RegistryContext value={TAB_REGISTRY}>
              <TabCard crew={crew} give={false} />
            </RegistryContext>
          </div>
        ))}
      </div>
    </div>
  );
}

// A crewmate's chat reads the address (a task's card to show): it needs a router; nothing here
// navigates.
// Dana is signed in: the crew's set-up names her, and a card writes to its conversation as her.
const VIEWER = {
  status: "signed-in",
  user: { id: "dana", fullName: "Dana Novak" },
  activeOrganization: null,
} as unknown as ZeropsSessionValue;

const router = createRouter({
  routeTree: createRootRoute({
    component: () => (
      <ZeropsSessionContext.Provider value={VIEWER}>
        <Harness />
      </ZeropsSessionContext.Provider>
    ),
  }),
  history: createMemoryHistory({ initialEntries: ["/"] }),
});

const host = document.getElementById("design");
if (host) {
  createRoot(host).render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
}
