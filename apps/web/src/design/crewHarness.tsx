/**
 * The Crew tab — the crew's one home — in the right panel as the app lays it
 * out at the owner's size: 1786 wide, the left menu at 435 (`?menu=` for
 * another), the panel at its default 540 beside the conversation, or
 * maximized over it with `?max=1`.
 *
 * One `?state=` per artboard of the "Mate Crew Tab" board, so each can be put
 * side by side with it (`prototype-is-the-floor`) — Fen's crew on Mossgate:
 * `none` (no crew yet), `setup-start` (*Let Fen suggest a crew* there brings
 * Fen's draft with the setup's next read), `setup-draft`, `setup-unchecked` (builders with no
 * check), `idle` (the default),
 * `plan`, `working`, `needs`, `stuck`, `own` (the plan, its run dialog opened
 * from *Change*), `outoftime`, `goal`, `job`; `off` is a tab kept open after
 * crew mode went off. `starting` has its builders' copies on their way,
 * `broken` one copy gone and one piece's checks failing, `paused` a run the
 * person paused, `run-stopped` a run stopped with work left, `finished` a run done.
 *
 * The crew is on a plan (`&meter=` `metered`, `mixed` or `unknown` for the
 * others). `&panel=811` draws the panel at another width. `&from=card` has the run
 * started from a card in a Board task's chapter, in Draft #11. The board's menus (`RowMenu`, `CrewMenu`) are `idle`
 * with its ··· pressed. `?theme=dark` for the dark theme.
 *
 * `&viewer=other` draws every state for a viewer who may not run the crew's
 * agent — signed in by another project member (D6) — so each can be put
 * beside its open twin; `&viewer=unrecorded` for the other reason. A view
 * (setup, goal, job) is not the viewer's to open then, and the tab draws what
 * the app does in its place: the column.
 *
 * The column is the real `CrewPanelBody` in the real `RightPanelTabs`, over a
 * fixture crew; a view (setup, goal, job) is the real view in the same frame,
 * over fixture crew files.
 *
 * The conversation column draws Fen's own chat at the same phase — the crew
 * card it drew, proposed while no crew stands and set up once its crew does —
 * or, with `&chat=<handle>`, that crewmate's chat with the task cards the
 * crew sent it (`crewHarnessChats.tsx`).
 *
 * Add `&pool=1` for a Mate with only tinypool. Its job view opens a new builder.
 * Add `&places=2` for a Mate with two dev services: the setup's draft has one
 * builder on the service its card named and the others still to place.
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
  ProviderDriverKind,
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
  type ServerProvider,
  type Crewmate,
  type ThreadLiveStep,
} from "@t3tools/contracts";
import type { MateTintId } from "@t3tools/shared/brand";
import { renderCrewHome, parseBrief, type CrewDefinition } from "@t3tools/shared/crewHome";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RegistryContext } from "@effect/atom-react";
import type { CrewMeter } from "@t3tools/client-runtime/zerops/crew/crewMeter";
import { AtomRegistry } from "effect/reactivity";

import { RightPanelPage } from "~/components/RightPanelPage";
import { RightPanelTabs } from "~/components/RightPanelTabs";
import { CrewReportAnchor, CrewReportView } from "~/components/ask/CrewReport";
import { CrewRunCardView } from "~/components/ask/CrewRunCard";
import { crewRunCard } from "~/components/ask/crewRunCard.logic";
import { TEXT_EDGE } from "~/components/chat/runTray";
import { CrewGoal } from "~/components/zerops/crew/CrewGoal";
import { crewGoalMarkdown } from "~/components/zerops/crew/CrewGoal.logic";
import { CrewmateJob } from "~/components/zerops/crew/CrewmateJob";
import { CrewPanelBody, CrewPanelFrame } from "~/components/zerops/crew/CrewPanel";
import { CrewSetup } from "~/components/zerops/crew/CrewSetup";
import { resolveRightPanelAvailability } from "~/rightPanelKinds";
import type { CrewTabProposal } from "~/zerops/crew/crewTab";
import { readCrewThread, type CrewRead } from "~/zerops/crew/useCrew";
import { threadAgentActivity } from "~/zerops/agentActivity";
import { environmentActivitiesAtom } from "~/zerops/mateActivityAtoms";
import { hqPlacementsAtom } from "~/state/zerops";
import { zeropsMatesAtom } from "~/zerops/useZeropsMates";
import type { HqPlacement } from "@t3tools/client-runtime/zerops/hq";
import { MATE_SHAPE_OF_TINT } from "@t3tools/shared/brand";
import type { UseCrewCommand } from "~/zerops/crew/useCrewCommand";
import "../index.css";
import { CrewChat, crewCardFence } from "./crewHarnessChats";
import { emptyInventoryRegistry } from "./harnessKit";

const params = new URLSearchParams(location.search);
const pooled = params.get("pool") === "1";
const pools = pooled ? ["tinypool"] : [];
const writerPlace = pooled ? { pool: "tinypool" } : { host: "appdev" };
/** Two dev services: nothing places a builder by itself, so the person picks each one's. */
const SEVERAL = params.get("places") === "2";
const STATE = params.get("state") ?? "idle";
/** What the crew's logins cost: a plan by default, as most crews are. */
const METER = (params.get("meter") ?? "plan") as CrewMeter;
/**
 * The crew's one login as its Mate reports it — on Claude's plan, or on an API key — for the views
 * that read it (the setup's limits); `undefined` while the meter is not known.
 */
const LOGINS: ReadonlyArray<ServerProvider> | undefined =
  METER === "plan" || METER === "metered"
    ? [
        {
          instanceId: ProviderInstanceId.make("claudeAgent"),
          driver: ProviderDriverKind.make("claudeAgent"),
          displayName: "Claude",
          enabled: true,
          installed: true,
          version: null,
          status: "ready",
          auth: { status: "authenticated", type: METER === "plan" ? "max" : "apiKey" },
          checkedAt: "2026-12-01T08:00:00.000Z",
          threadProfile: { tools: true, reportsSpend: true },
          models: [],
          slashCommands: [],
          skills: [],
        },
      ]
    : undefined;
/** The run was started from a card in a Board task's chapter, in a Draft. */
const FROM_CARD = params.get("from") === "card";
/** The panel's width: its default 540, or `&panel=`. */
const PANEL = Number(params.get("panel") ?? 540);
/** Whose chat the conversation column shows: Fen's own, or a crewmate's by its handle. */
const CHAT = params.get("chat") ?? "fen";

/** Who looks: the person who runs the crew's agent, or — `&viewer=` — somebody who may not. */
const VIEWERS: Readonly<Record<string, CrewLockOwnership>> = {
  other: "someone-else",
  unrecorded: "unrecorded",
};
const CLOSED = VIEWERS[params.get("viewer") ?? ""] ?? null;
/** Every login of Fen's is closed to such a viewer: Fen's own chat, and each crewmate's. */
const lockOf = (login: string): CrewLock | null =>
  CLOSED === null ? null : { login, agentId: "claude-code", ownership: CLOSED };

const ENVIRONMENT = EnvironmentId.make("environment-crew-harness");
/** The harness has no Mate to ask: a proposal from it fails, as one from an unreachable Mate would. */
const PROPOSE_WITH = {
  kind: "ready",
  modelSelection: {
    instanceId: ProviderInstanceId.make("claudeAgent"),
    model: "claude-sonnet-4-5",
  },
} as const;
const PROJECT = ProjectId.make("project-crew-harness");
const FEN = { name: "Fen", tint: "amber" as MateTintId };

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const YESTERDAY = minutesAgo(26 * 60);

/* ------------------------------------------------------------ Fen's crew on Mossgate */

interface Seat {
  readonly handle: string;
  readonly displayName: string;
  readonly tint: MateTintId;
  readonly kind: Crewmate["kind"];
  readonly job: string;
}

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
};
const CLIENTS: Seat = {
  handle: "clients-and-creation",
  displayName: "Clients and creation",
  tint: "olive",
  kind: "writer",
  job: "How people and authoring agents see, create and share the world.",
};

/** The board's OutOfTime artboard has the lead's job as it was written to it. */
const SEATS: ReadonlyArray<Seat> =
  STATE === "outoftime"
    ? [
        {
          ...LEAD,
          job: "You lead the Mossgate crew: plans the work and splits it between the three.",
        },
        {
          ...SERVER,
          job: "The whole authoritative backend: the world's state, saving it, and the public API.",
        },
        SYSTEMS,
        CLIENTS,
      ]
    : [LEAD, SERVER, SYSTEMS, CLIENTS];

const GOAL = {
  title: "Mossgate — shared persistent world",
  body: "Mossgate is a persistent, gradually expanding 3D world built by players and their agents: an authoritative server, a web game client, an editor, and a public API.\n\nSeasons come next: the world should look and behave differently in winter than in summer.",
  rules:
    "The server is the only source of truth: clients never decide what happens.\nNothing in the world resets. Every change is saved.",
  doneWhen: "A player walks from one season into the next without a reload.",
};

const task = (
  fields: Pick<CrewTask, "id" | "number" | "title" | "owner" | "state"> & Partial<CrewTask>,
): CrewTask => ({
  source: "lead",
  createdBy: "user-harness",
  createdAt: minutesAgo(90),
  dependsOn: [],
  fresh: false,
  brief: fields.title,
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

const RUN_OPTIONS: CrewRun["options"] = {
  budgetUsd: 20,
  timeLimitHours: 8,
  stopAtUsagePercent: 80,
  landing: "person",
  devGrant: false,
  leadMayStart: false,
};

const run = (fields: Partial<CrewRun>): CrewRun => ({
  ...(FROM_CARD
    ? {
        from: { conversationId: "crew-harness-chat", task: "task-seasons" },
        draft: { repo: "mossgate", number: 11, branch: "draft/seasons" },
      }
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

function crewmateOf(
  seat: Seat,
  tasks: ReadonlyArray<CrewTask>,
  lanes: CrewState["lanes"] = {},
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
    login: { id: "claudeAgent", label: "Claude Code", agent: "claude-code" },
    model: null,
    effort: null,
    readOnly: !writer,
    host: writer ? (writerPlace.host ?? null) : null,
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
          branch: `crew/${seat.handle}`,
          ahead: 0,
          insertions: 0,
          deletions: 0,
          dirty: false,
          check: null,
          state:
            lanes[seat.handle]?.state ??
            (open?.state === "rework" && open.id === SKY ? "conflicts" : "ready"),
          detail: lanes[seat.handle]?.detail ?? null,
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
  /** A builder's copy other than ready, by handle. */
  readonly lanes?: Readonly<
    Record<string, { readonly state: CrewLaneState; readonly detail?: string }>
  >;
}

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
    run: run({ state: "paused", reason: "budget", spentUsd: 20, elapsedMs: 5 * 3_600_000 }),
    attention: [
      need("stalled", SERVER.handle, CLOCK, { text: "when the $20 ran out", at: minutesAgo(8) }),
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
  starting: {
    tasks: [],
    run: null,
    attention: [],
    threads: AT_REST(1),
    notShipped: 0,
    lanes: {
      [SERVER.handle]: { state: "setting-up" },
      [SYSTEMS.handle]: { state: "creating" },
      [CLIENTS.handle]: { state: "creating" },
    },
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
  outoftime: {
    tasks: [],
    run: run({ state: "paused", reason: "time", spentUsd: 0, elapsedMs: 8 * 3_600_000 }),
    attention: [],
    threads: AT_REST(8 * 60),
    notShipped: 0,
  },
};

/** The crew card Fen drew in its chat; the standing crew is the one it set up. */
const CARD = crewCardFence(SEATS, GOAL.body, pooled ? "tinypool" : "appdev");
const CARD_SETUP: CrewTabProposal = {
  key: CARD.key,
  from: { conversationId: ThreadId.make("crew-harness-chat") },
  goal: GOAL.body,
  seats: SEATS.map((seat) => ({
    name: seat.displayName,
    kind: seat.kind,
    part: seat.job,
    place: seat.kind === "writer" ? (pooled ? "tinypool" : "appdev") : undefined,
  })),
};

function snapshotOf(state: CrewState): CrewSnapshot {
  return {
    status: "applied",
    seq: 1,
    crew: {
      name: "crew",
      briefTitle: GOAL.title,
      briefVersion: 1,
      briefExcerpt: GOAL.body.split("\n")[0] ?? "",
      ask: CARD.key,
    },
    crewmates: SEATS.map((seat) => crewmateOf(seat, state.tasks, state.lanes)),
    hosts: pooled
      ? []
      : [
          {
            host: "appdev",
            integration: null,
            crewPorts: [],
            served: { by: "tree" },
            claim: { state: "none", handle: null, grantWaiting: false },
          },
        ],
    board: { tasks: state.tasks },
    run: state.run,
    attention: state.attention,
    devHosts: pooled
      ? []
      : [
          { host: "appdev", database: false },
          ...(SEVERAL ? [{ host: "apidev", database: false }] : []),
        ],
    landedNotDelivered: state.notShipped,
    lastError: null,
  };
}

/* ------------------------------------------------------------ the crew home, for the views */

const DEFINITION: CrewDefinition = (() => {
  const { title, text } = crewGoalMarkdown(GOAL);
  return {
    crew: "crew",
    name: "Crew",
    brief: parseBrief(title, text),
    members: SEATS.map((seat) => ({
      handle: seat.handle,
      displayName: seat.displayName,
      kind: seat.kind,
      readOnly: seat.kind !== "writer",
      tint: seat.tint,
      ...(seat.kind === "writer"
        ? { ...writerPlace, setup: "npm ci", check: "npm test", run: "npm run dev" }
        : {}),
      restartAfterMerge: false,
      afterLandRestart: false,
      login: "claudeAgent",
      env: {},
      migrations: [],
      job:
        seat.handle === SYSTEMS.handle
          ? "How life in the Mossgate world works: seasons, weather, growth, and the creatures and what they need. Its code is src/systems, with its tests.\n"
          : `${seat.job}\n`,
    })),
  };
})();

/**
 * The crew home as the setup drafts it: the goal's first paragraph, and the crew Fen suggested —
 * with two dev services, the server's builder on the one its card named and the others unplaced.
 */
const DRAFT: CrewDefinition = {
  ...DEFINITION,
  brief: parseBrief("Mossgate — shared persistent world", `${GOAL.body.split("\n")[0]}\n`),
  members: SEVERAL
    ? DEFINITION.members.map(({ host: _host, ...member }) =>
        member.kind !== "writer"
          ? member
          : member.handle === SERVER.handle
            ? { ...member, host: "apidev" }
            : member,
      )
    : DEFINITION.members,
};

/**
 * `setup-start` has the goal and nobody on the crew; `setup-draft` the crew Fen suggested;
 * `setup-unchecked` that crew with a check for the server's builder only.
 */
const homeOf = (): CrewFiles => {
  if (STATE === "setup-start") return { files: renderCrewHome({ ...DRAFT, members: [] }) };
  if (STATE === "setup-unchecked") {
    const members = DRAFT.members.map(({ check, ...member }) =>
      member.handle === SERVER.handle && check !== undefined ? { ...member, check } : member,
    );
    return { files: renderCrewHome({ ...DRAFT, members }) };
  }
  if (STATE === "setup-from-card") return { files: renderCrewHome({ ...DRAFT, ask: CARD.key }) };
  return { files: renderCrewHome(STATE.startsWith("setup") ? DRAFT : DEFINITION) };
};

const readFiles = async () => homeOf();
const FILES: UseCrewCommand = {
  files: {
    state: "known",
    value: homeOf(),
    asOf: { ordinal: 1, atMs: 0 },
    coverage: "complete",
    freshness: { kind: "settled" },
  },
  send: async () => ({ _tag: "done" }),
  readFiles,
  writeFiles: async () => true,
  pending: false,
  isPending: () => false,
  error: null,
  errorAt: () => null,
  lastFailure: () => null,
  clearError: () => undefined,
};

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

/**
 * The crew's report in each way a run ends, as the Mate's conversation draws it: on the card's
 * line, with the crew's one line where the report arrived; `old` and `text` as reports recorded
 * before they named their card draw it.
 */
const REPORTS: Readonly<
  Record<string, { readonly receipt: CrewRunEndReceipt } | { readonly text: string }>
> = {
  stopped: {
    receipt: {
      run: "run-1",
      ask: REPORT_ASK,
      end: { kind: "not-finished", holding: HELD },
      landed: [],
    },
  },
  old: { receipt: { end: { kind: "not-finished", holding: HELD }, landed: [] } },
  "stopped-landed": {
    receipt: {
      run: "run-1",
      ask: REPORT_ASK,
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
      end: { kind: "draft", drafts: [{ ...BRANCH, number: 12 }], holding: [] },
      landed: ADDED,
    },
  },
  "landed-holding": {
    receipt: {
      run: "run-1",
      ask: REPORT_ASK,
      end: { kind: "draft", drafts: [BRANCH], holding: [HELD[7]!, HELD[16]!] },
      landed: ADDED,
    },
  },
  "two-drafts": {
    receipt: {
      run: "run-1",
      ask: REPORT_ASK,
      end: {
        kind: "draft",
        drafts: [BRANCH, { host: "apidev", branch: "api/search", head: "d".repeat(40) }],
        holding: [],
      },
      landed: [...ADDED, "Search endpoint"],
    },
  },
  "read-only": {
    receipt: { run: "run-1", ask: REPORT_ASK, end: { kind: "no-draft" }, landed: [] },
  },
  text: {
    text: "The crew's run finished. Main navigation and Breadcrumbs are in Wren's code, on ui/navigation.",
  },
};

const COLUMN = STATES[STATE === "own" ? "plan" : STATE] ?? STATES.idle!;
const SNAPSHOT = snapshotOf(COLUMN);
const SHELLS: ReadonlyArray<EnvironmentThreadShell> = SEATS.map((seat) =>
  shellOf(seat, COLUMN.threads[seat.handle] ?? { ago: 60 }),
);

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

/** A view is not a closed viewer's to open: the tab draws the column in its place, as the app does. */
const VIEWS = ["goal", "job", "setup-start", "setup-draft", "setup-unchecked", "setup-from-card"];
const COLUMN_IN_PLACE = CLOSED !== null && VIEWS.includes(STATE);

function crewRead(): CrewRead {
  if (STATE === "off") return { status: "off", snapshot: null, view: null, current: false };
  if (STATE === "none" || (COLUMN_IN_PLACE && STATE.startsWith("setup"))) {
    return { status: "none", snapshot: NONE, view: null, current: true };
  }
  const view = deriveCrewView(SNAPSHOT, SHELLS, readCrewThread);
  return { status: "applied", snapshot: SNAPSHOT, view, current: true };
}

function Tab() {
  if (COLUMN_IN_PLACE) return <Column />;
  if (STATE === "goal") {
    return (
      <CrewPanelFrame status="applied">
        <div className="flex flex-1 flex-col">
          <CrewGoal applied commands={FILES} onClose={noop} />
        </div>
      </CrewPanelFrame>
    );
  }
  if (STATE === "job") {
    return (
      <CrewPanelFrame status="applied">
        <div className="flex flex-1 flex-col">
          <CrewmateJob
            applied={new Set(SEATS.map((seat) => seat.handle))}
            crewApplied={!pooled}
            commands={FILES}
            crewPort={null}
            devHosts={SNAPSHOT.devHosts}
            pools={pools}
            mateName={FEN.name}
            mateTint={FEN.tint}
            onClose={noop}
            onRemove={noop}
            providers={undefined}
            target={{ handle: pooled ? null : SYSTEMS.handle, lead: false }}
          />
        </div>
      </CrewPanelFrame>
    );
  }
  if (STATE.startsWith("setup")) {
    const proposed = STATE === "setup-from-card" ? CARD_SETUP : undefined;
    return (
      <CrewPanelFrame status="none">
        <div className="flex flex-1 flex-col">
          <CrewSetup
            applied={false}
            capabilities={{ crewCardAsk: true, crewSetupRun: true, crewFirstRun: true }}
            commands={FILES}
            crewmates={[]}
            devHosts={SNAPSHOT.devHosts}
            pools={pools}
            hosts={[]}
            environmentId={ENVIRONMENT}
            mate={FEN}
            onAskPorts={noop}
            proposeWith={PROPOSE_WITH}
            proposed={proposed}
            providers={LOGINS}
            onClose={noop}
            onEditCrewmate={noop}
          />
        </div>
      </CrewPanelFrame>
    );
  }
  return <Column />;
}

/** Each crewmate's chat as its row reads it: at work on its step, or at rest. */
const ACTIVITIES = new Map(
  SHELLS.map((shell) => [shell.id, threadAgentActivity(shell, undefined)] as const),
);

/** The tab reads its crewmates' chats through the app's atoms: the harness answers them. */
const ACTIVITIES_ATOM = environmentActivitiesAtom(ENVIRONMENT);
/** Fen's project in its application, so a run's Board task has a Board to open at. */
const PLACEMENTS = new Map<string, HqPlacement>([
  [PROJECT, { appId: "app-mossgate", appName: "Mossgate", kind: "mate", mate: null }],
]);
const TAB_REGISTRY = emptyInventoryRegistry(
  AtomRegistry.make({
    initialValues: [
      [ACTIVITIES_ATOM, ACTIVITIES, { skipInitialRun: true }],
      [hqPlacementsAtom, PLACEMENTS, { skipInitialRun: true }],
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

/** The tab's column over the fixture crew, as the viewer the harness was asked for sees it. */
function Column() {
  const crew = crewRead();
  const access = crewAccess({
    readsAlong: false,
    snapshot: crew.snapshot,
    lockOf,
    defaultLogin: "claudeAgent",
    reading: false,
  });
  return (
    <CrewPanelBody
      access={access}
      askLock={lockOf("claudeAgent")}
      cost={{ meter: METER, plan: "your Claude plan" }}
      crew={crew}
      environmentId={ENVIRONMENT}
      mate={FEN}
      onAskMate={async () => null}
      onSignIn={noop}
      proposeWith={PROPOSE_WITH}
      treeCwd={null}
    />
  );
}

/**
 * The app's row: the left menu, the conversation's column, and the panel with
 * the Zerops and Crew tabs — which, maximized, takes the conversation's room.
 */
function Harness() {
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
                <CrewRunCardView
                  card={crewRunCard({
                    key: REPORT_ASK,
                    proposal: null,
                    crew: null,
                    report: report.receipt,
                    working: new Set(),
                    mateName: "Wren",
                    viewer: { kind: "runs" },
                    ready: true,
                    stops: true,
                    draftClosed: false,
                    meter: METER,
                    plan: "your Claude plan",
                    nowMs: 0,
                    opensTab: true,
                    opensChanges: true,
                  })!}
                  faces={REPORT_FACES}
                  onPiece={noop}
                  onMenu={noop}
                  onOpen={noop}
                  onOpenChat={noop}
                  onPress={noop}
                  title="Build the shop's navigation"
                />
              </div>
              <CrewReportAnchor faces={REPORT_FACES} mateName="Wren" />
            </div>
          ) : (
            <CrewReportView
              {...report}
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
  const status =
    STATE === "off" ? "off" : STATE === "none" || STATE.startsWith("setup") ? "none" : "applied";
  return (
    <div className="flex h-screen bg-background text-foreground">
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
        />
      )}
      <RightPanelTabs
        activeSurfaceId="crew"
        availability={resolveRightPanelAvailability({
          projectOpen: true,
          gitRepo: true,
          serverThread: true,
          zeropsPanel: "available",
          crewStatus: status,
          matePersona: true,
        })}
        defaultWidth={PANEL}
        liveAgentCount={0}
        maximized={MAXIMIZED}
        mode="inline"
        onActivate={noop}
        onAdd={noop}
        onAddTerminal={noop}
        onCloseAllSurfaces={noop}
        onCloseOtherSurfaces={noop}
        onCloseSurface={noop}
        onCloseSurfacesToRight={noop}
        onCopyFilePath={noop}
        pendingSurfaceIds={new Set()}
        surfaces={[
          { id: "zerops", kind: "zerops" },
          { id: "crew", kind: "crew" },
        ]}
        terminalLabelsById={new Map()}
        widthStorageKey={`mate:design-crew:panel-width:${String(PANEL)}`}
      >
        <RightPanelPage kind="crew" mate="Fen">
          <RegistryContext value={TAB_REGISTRY}>
            <Tab />
          </RegistryContext>
        </RightPanelPage>
      </RightPanelTabs>
    </div>
  );
}

// A crewmate's chat reads the address (a task's card to show): it needs a router; nothing here
// navigates.
const router = createRouter({
  routeTree: createRootRoute({ component: Harness }),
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
