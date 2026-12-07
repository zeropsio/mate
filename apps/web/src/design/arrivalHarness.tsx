import { RUN_TRAY_SLICE } from "~/components/chat/runTray";
import { comingSentenceOf } from "~/zerops/mateNoticeVoice";
import { NO_RESTARTS, readRestartRecovery, type MateRecovery } from "@t3tools/client-runtime/data";
import type { Reachability } from "@t3tools/client-runtime/zerops/environments";
import { MateDetailFailure } from "~/components/zerops/MateDetailFailure";
import { NoticeLine, PauseBlock } from "~/components/chat/ConversationRows";
import { resumeCompactionNotice } from "~/components/chat/conversationNotices";
import { TEXT_EDGE } from "~/components/chat/runTray";
import { setupFailureReason } from "@t3tools/client-runtime/data";
/**
 * A Mate's arrival, in every state, at the owner's size (1786 × 1000, the menu at 435): the
 * approved "Arrival" board's Direction A and its sign-in S1, drawn by the real stage
 * (`MateEmptyStateView`), the real steps (`ComingBelow`, `arrivalSteps`), the real sign-in
 * (`AgentSignInView`) and the real quiet line (`StandUpAskLine`), over fixtures.
 *
 * The sign-in answers as a Mate would: choosing a card starts its login, whose page is ready
 * 3 s later (`?pageMs=`); a pasted code is checked for 1.2 s and signs in, and the stage moves on to the
 * stand-up and the conversation. Moving between states keeps the stage mounted, so every change
 * of state plays the hand-over it would play live.
 *
 * Served by the dev server at `/design-arrival.html` — `?state=<id>` for the state it opens on
 * (coming, coming-starting, coming-opening, coming-new, signin, signin-claude, signin-codex,
 * checking-code, signin-failed, terminal, standing-up, conversation, not-created, refused,
 * colleague, watching, crew, dialog, dialog-codex, dialog-antigravity), `?theme=dark`.
 * `window.__arrivalHarness.go(id)` moves to a state from a script. Fixtures only: nothing here
 * ships, and no route imports this module.
 */
import {
  deriveBirthProgress,
  type BirthFacts,
  type BirthRuntimeFact,
} from "@t3tools/client-runtime/zerops/birthProgress";
import { AGENT_SIGN_IN_CARDS } from "@t3tools/client-runtime/zerops/agentSignIn";
import type { KnownMessage } from "@t3tools/client-runtime/zerops/knowledge";
import { emptyAgentPanelModel } from "@t3tools/client-runtime/state/subagentRuntime";
import {
  EnvironmentId,
  ZeropsAgentId,
  type ZeropsAgentLoginState,
  ZeropsUserId,
  type MatePersona,
  type RuntimeMode,
} from "@t3tools/contracts";
import { PREMADE_PERSONA_TEMPLATES } from "@t3tools/shared/personaTemplates";
import * as DateTime from "effect/DateTime";
import { ArrowUpIcon, ChevronDownIcon } from "lucide-react";
import {
  type ReactNode,
  StrictMode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createRoot } from "react-dom/client";

import { StandUpAskLine } from "~/components/chat/ConversationRows";
import { ComposerAccessControl } from "~/components/chat/ComposerModelControl";
import { ClaudeAI } from "~/components/Icons";
import { PersonaAsk, PersonaFailure, PersonaWay } from "~/components/persona/PersonaAsk";
import { personaFromTemplate } from "~/components/persona/PersonaPanel.logic";
import { PersonaPicker } from "~/components/persona/PersonaPicker";
import type { MatePersonaView } from "~/components/persona/useMatePersonaAsk";
import { RunLine } from "~/components/chat/RunChat";
import {
  TimelineRowActivityCtx,
  TimelineRowCtx,
  type TimelineRowActivityState,
  type TimelineRowSharedState,
} from "~/components/chat/timelineContext";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import { Dialog, DialogTrigger } from "~/components/ui/dialog";
import { Textarea } from "~/components/ui/textarea";
import { WorkspacePageHeader } from "~/components/WorkspacePageHeader";
import { personaFixtures, teacherPersona } from "./persona.fixtures";
import { MateFace } from "~/components/zerops/primitives";
import {
  AgentSignInView,
  ZeropsAgentSignInDialogPopup,
  type SignInAgent,
} from "~/components/zerops/ZeropsAgentSignIn";
import { ComingBelow, type ArrivalProgress } from "~/components/zerops/ZeropsMateComingPage";
import { MateLinkLineView, MateLinkProcessesView } from "~/components/zerops/MateLinkLine";
import { MateEmptyStateView, type MateEmptyComing } from "~/components/zerops/ZeropsMateEmptyState";
import type { Spoken } from "~/components/zerops/MateLinkLine";
import { mateArrivalNotice, mateNoticeVoice } from "~/zerops/mateNoticeVoice";
import { type ArrivalService, type ArrivalStepInput } from "~/zerops/mateArrival";
import { askAgainLabel } from "@t3tools/client-runtime/zerops/environments";
import {
  mateArrival,
  operationFailureDetails,
  type MateComing,
  type MateComingInput,
  type SharedBirth,
} from "@t3tools/client-runtime/data";
import type { MateLink } from "@t3tools/client-runtime/zerops/environments";
import { mateEntryVisibility } from "@t3tools/client-runtime/zerops/mateAccess";
import type { HqMateEntry } from "@t3tools/shared/hqStream";
import { NO_CONTAINER_LINE } from "~/components/zerops/ZeropsProjectRow.logic";
import { FailureDetails } from "~/components/ui/failure";
import { sharedBirthPresentation } from "~/zerops/sharedBirths";
import type { ZeropsMateIdentity } from "~/zerops/mateIdentities";
import {
  mateStandUpAskLine,
  type MateSetupRetryState,
  type MateStandUpPhase,
} from "~/zerops/mateStandUp";
import "../index.css";
import { harnessAppearance, harnessFramed } from "./harnessPage";

const params = new URLSearchParams(location.search);

/** How long a login takes to print its page's address: `?pageMs=`, else as a Mate takes, ~3 s. */
const PAGE_MS = Number(params.get("pageMs") ?? 3000);

const ADA = "u-ada";
const WREN: ZeropsMateIdentity = {
  name: "Wren",
  tint: "slate",
  shape: "squircle",
  project: "Acme Docs",
  projectUrl: "https://app.zerops.io/project/harness",
  connected: true,
  standUp: { by: ADA },
};
const VERA: ZeropsMateIdentity = {
  ...WREN,
  name: "Vera",
  tint: "rose",
  shape: "flower",
  project: "Acme Shop",
  connected: false,
};
const YOU = { name: "Ada", avatarUrl: null };

const ago = (seconds: number) => new Date(Date.now() - seconds * 1000).toISOString();

type ComingProgressKind =
  | "coming"
  | "coming-starting"
  | "coming-opening"
  | "coming-new"
  | "not-created";

function creatingFacts(kind: ComingProgressKind): BirthFacts {
  const active = kind === "coming-starting" || kind === "coming-opening";
  return {
    project: { status: "ACTIVE", createdAt: ago(69) },
    container: { serviceId: "zcp", status: active ? "ACTIVE" : "CREATING", hasOrigin: active },
    processes: [
      {
        actionName: "project.create",
        status: "FINISHED",
        createdAt: ago(69),
        startedAt: ago(69),
        finishedAt: ago(44),
        serviceIds: [],
      },
      {
        actionName: "stack.create",
        status: active ? "FINISHED" : "RUNNING",
        createdAt: ago(40),
        startedAt: ago(40),
        finishedAt: active ? ago(10) : null,
        serviceIds: ["zcp"],
      },
    ],
    health: kind === "coming-opening" ? "ready" : undefined,
    connection: kind === "coming-opening" ? "connecting" : "none",
  };
}

/**
 * The runtimes its one import brings beside its container, in the recipe's order: the
 * utility's build and the dev halves under way, the stage halves waiting for a first deploy.
 */
const RUNTIMES = {
  runtimes: [
    { hostname: "mailpit", role: "utility", state: "active" },
    { hostname: "appdev", role: "dev", state: "active" },
    { hostname: "webdev", role: "dev", state: "waiting" },
    { hostname: "appstage", role: "stage", state: "waiting" },
    { hostname: "webstage", role: "stage", state: "waiting" },
  ],
} as const;

function comingProgress(kind: ComingProgressKind, nowMs: number): ArrivalProgress {
  const mate = deriveBirthProgress(creatingFacts(kind), nowMs);
  if (kind === "coming-new") {
    const steps: ReadonlyArray<ArrivalStepInput> = [
      { id: "hq", label: "HQ", state: "done" },
      { id: "registry", label: "Acme Shop", state: "done" },
      ...mate.steps,
    ];
    return { ...mate, steps, startedAt: ago(96) };
  }
  if (kind === "not-created") {
    const steps = mate.steps.map((step): ArrivalStepInput =>
      step.id === "container"
        ? { ...step, state: "failed", detail: "It could not be created." }
        : step.state === "active"
          ? { ...step, state: "waiting" }
          : step,
    );
    return { ...mate, steps };
  }
  return { ...mate, runtimes: { ...RUNTIMES, state: "active", up: 0, total: 5 } };
}

const CLAUDE_URL = "https://claude.example/oauth/authorize?code=true";
const OPENAI_URL = "https://openai.example/codex/device";
const DEVICE_CODE = "K7QF-2M9D";
const GOOGLE_URL = "https://google.example/o/oauth2/auth?response_type=code";
const XAI_URL = "https://xai.example/oauth2/device?user_code=6E8V-R7S4";
const XAI_CODE = "6E8V-R7S4";
const CURSOR_URL = "https://cursor.example/loginDeepControl?mode=login";

/** What each agent's login has printed once its page is ready. */
const PRINTED: Record<ZeropsAgentId, Partial<ZeropsAgentLoginState>> = {
  "claude-code": { url: CLAUDE_URL },
  codex: { url: OPENAI_URL, code: DEVICE_CODE },
  antigravity: { url: GOOGLE_URL },
  grok: { url: XAI_URL, code: XAI_CODE },
  cursor: { url: CURSOR_URL },
};

type Logins = Partial<Record<ZeropsAgentId, ZeropsAgentLoginState>>;

const login = (
  agentId: ZeropsAgentId,
  phase: ZeropsAgentLoginState["phase"],
  extra: Partial<ZeropsAgentLoginState> = {},
): ZeropsAgentLoginState => ({
  phase,
  ...(phase === "starting"
    ? {}
    : { terminal: { threadId: `agent-login:${agentId}`, terminalId: "sign-in" } }),
  startedAt: DateTime.makeUnsafe(Date.now() - 20_000),
  ...(phase === "starting" || phase === "menu" ? {} : PRINTED[agentId]),
  ...extra,
});

interface HarnessState {
  readonly id: string;
  readonly label: string;
  readonly mate: ZeropsMateIdentity;
  readonly phase: MateStandUpPhase | null;
  readonly coming?: ComingProgressKind | "reaching";
  /** A Mate that is up, as its link's one voice says it (`mateVoice`). */
  readonly voice?: Spoken;
  /** Its container restarting: the stage speaks for it and its face plays the restart. */
  readonly restarting?: boolean;
  readonly logins?: Logins;
  readonly addedBy?: string | null;
  /** HQ lets the viewer only watch it: its owner's name, as others are told it. */
  readonly watchedFrom?: string;
  readonly unknown?: KnownMessage;
  readonly conversation?: boolean;
  readonly dialog?: ZeropsAgentId;
  /** The dialog's agent holds a colleague's sign-in: their name. */
  readonly heldBy?: string;
  readonly crew?: boolean;
  readonly unnamed?: boolean;
  readonly agentReady?: boolean;
  /** Its setup never started: where its Try again stands. */
  readonly setupStopped?: MateSetupRetryState;
  /** A colleague's view of it: who added the Mate, null where unnamed; absent for its person. */
  readonly setupAddedBy?: string | null;
  readonly watching?: boolean;
  /**
   * How the Mate works with its person, as its sentence says it: its own way, one way pressed and
   * saving, a way held, or saved but not shown. An empty conversation's (no `conversation`) ends
   * its headline (`PersonaWay`); while it sets up, its first message (`PersonaAsk`).
   */
  readonly persona?: "asked" | "saving" | "answered" | "failed";
  /** A moment of a birth: the page's decision fed what the birth has handed it by then. */
  readonly birth?: BirthMomentId;
}

// Every source-backed recovery/refusal copy branch joins the same production composition.
const linkFixtures: ReadonlyArray<readonly [string, Reachability | null]> = [
  ["immediate-opening", null],
  [
    "ready-restart-overdue",
    { kind: "ready", notice: { level: "restarting", by: "platform", overdue: true } },
  ],
  ["ready-update-overdue", { kind: "ready", notice: { level: "updating", overdue: true } }],
  ["redeployed", { kind: "replaced", by: EnvironmentId.make("replacement") }],
  ["configuration-refused", { kind: "refused-configuration" }],
  ["credential-refused", { kind: "refused-credential" }],
  ["role-refused", { kind: "refused-role" }],
  ...(["direct-not-found", "direct-forbidden", "complete-scope-omits-verified"] as const).map(
    (because) => [`gone-${because}`, { kind: "gone", because }] as const,
  ),
  [
    "update-required",
    { kind: "update-required", actual: "0.10.0", minimum: "0.14.0", latest: "supported" },
  ],
  ["update-unavailable", { kind: "update-unavailable" }],
  ["no-address", { kind: "no-address", reason: "subdomain-off" }],
  ["zerops-unavailable", { kind: "waiting-for-zerops" }],
  ["not-answering", { kind: "not-answering", overdue: false }],
  ["not-answering-last-known", { kind: "not-answering", overdue: true }],
  [
    "retry-scheduled",
    { kind: "retrying", retryAtMs: 5000, last: { kind: "network" }, restart: false },
  ],
  ["reconnect-scheduled", { kind: "reconnecting", retryAtMs: 5000 }],
  ["background-tab", { kind: "connecting", waitingOn: "visible" }],
  ...(["creating", "provisioning", "booting", "updating"] as const).flatMap((level) =>
    [false, true].map(
      (overdue) =>
        [
          `${level}-${overdue ? "overdue" : "running"}`,
          { kind: "container", container: { level, overdue } },
        ] as const,
    ),
  ),
  [
    "restart-overdue",
    { kind: "container", container: { level: "restarting", by: "platform", overdue: true } },
  ],
  ...(["needs-enable", "needs-update", "not-yet-available"] as const).map(
    (level) => [level, { kind: "container", container: { level } }] as const,
  ),
];
const recoveryFixtures: ReadonlyArray<readonly [string, MateRecovery]> = [
  ...(["deleted", "denied"] as const).map(
    (kind) =>
      [
        kind,
        { standing: { kind, name: "Application - Wren" }, status: undefined, process: undefined },
      ] as const,
  ),
  [
    "container-failed",
    { standing: { kind: "unknown" }, status: "ACTION_FAILED", process: undefined },
  ],
  ...(["stopping", "stopped", "starting"] as const).map(
    (stop) =>
      [
        stop,
        { standing: { kind: "unknown" }, status: stop.toUpperCase(), process: undefined, stop },
      ] as const,
  ),
  [
    "disk-full",
    { standing: { kind: "unknown" }, status: "ACTIVE", process: undefined, diskFull: true },
  ],
  ...(["stack.restart", "stack.start"] as const).flatMap((actionName) =>
    (["RUNNING", "PENDING", "FAILED", "CANCELED"] as const).map(
      (status) =>
        [
          `${actionName}-${status}`,
          {
            standing: { kind: "unknown" },
            status: "ACTION_FAILED",
            process: {
              id: "process",
              projectId: "project",
              serviceStackIds: ["zcp"],
              created: "2026-10-07",
              actionName,
              status,
              failReason: "500: Internal Server Error",
            },
          },
        ] as const,
    ),
  ),
  [
    "restart-unknown-cause",
    {
      standing: { kind: "unknown" },
      status: "ACTION_FAILED",
      process: {
        id: "process",
        projectId: "project",
        serviceStackIds: ["zcp"],
        created: "2026-10-07",
        actionName: "stack.restart",
        status: "FAILED",
        failReason: "Unclassified diagnostic",
      },
    },
  ],
];
/**
 * A new Mate's own page while HQ's birth of it runs, fed the facts a birth hands it in the order
 * they arrive: HQ's steps before the person's entry is granted, then after; the service being made
 * before the project lists it; the container starting; the hello; the link. Each moment runs the
 * page's own decision (`mateArrival`) over them and draws its answer as `ZeropsMateComingPage`
 * composes its view, so a verdict it draws mid-birth shows here as it would on the page. *Play a
 * birth* steps through them in order.
 */
interface BirthMoment {
  readonly label: string;
  /** HQ's open birth of it; absent once its hello ended it. */
  readonly birth: Pick<SharedBirth, "progress"> | undefined;
  /** Its project as the listing reads it, once it holds it. */
  readonly candidate: MateComingInput["candidate"];
  /** HQ's entry for the person (`person.entry`); absent while unread. */
  readonly entry: HqMateEntry | undefined;
  readonly link: MateLink;
}

const BIRTH_AT = Date.now() - 23_000;
const UNLINKED: MateLink = {
  key: undefined,
  environmentId: undefined,
  reachability: null,
  failuresSinceConnect: 0,
  errorsSinceConnect: 0,
  answered: false,
};
const hqStep = (phase: "creating-project" | "project-created") => ({
  progress: { phase, next: { kind: "wait", for: "hq" }, reason: null } as const,
});
const NO_CONTAINER = { group: "unavailable", missingContainer: true } as const;

const BIRTH_MOMENTS = {
  "birth-hq-steps": {
    label: "HQ creates its project; the listing does not hold it yet",
    birth: hqStep("creating-project"),
    candidate: undefined,
    entry: undefined,
    link: UNLINKED,
  },
  "birth-entry-not-granted": {
    label: "Its project is listed with no container; the person's entry is not granted yet",
    birth: hqStep("project-created"),
    candidate: NO_CONTAINER,
    entry: "none",
    link: UNLINKED,
  },
  "birth-entry-granted": {
    label: "HQ granted the person's access; HQ still runs its steps",
    birth: hqStep("project-created"),
    candidate: NO_CONTAINER,
    entry: "operates",
    link: UNLINKED,
  },
  "birth-service-pending": {
    label: "HQ's import is accepted; the project lists no Mate service yet",
    birth: {
      progress: { phase: "import-accepted", next: { kind: "wait", for: "service" }, reason: null },
    },
    candidate: NO_CONTAINER,
    entry: "operates",
    link: UNLINKED,
  },
  "birth-container-starting": {
    label: "Its container is listed and starting",
    birth: {
      progress: {
        phase: "container-starting",
        next: { kind: "wait", for: "container" },
        reason: null,
      },
    },
    candidate: { group: "provisioning", service: { status: "CREATING" } },
    entry: "operates",
    link: UNLINKED,
  },
  "birth-hello": {
    label: "Its container runs; its link waits for the Mate's hello",
    birth: {
      progress: { phase: "container-starting", next: { kind: "wait", for: "hello" }, reason: null },
    },
    candidate: { group: "ready", service: { status: "ACTIVE" } },
    entry: "operates",
    link: {
      ...UNLINKED,
      key: "acme-docs:wren",
      reachability: { kind: "connecting", waitingOn: "mate-link" },
    },
  },
  "birth-linked": {
    label: "Its hello ended the birth; its conversation's environment is linked",
    birth: undefined,
    candidate: { group: "connected", service: { status: "ACTIVE" } },
    entry: "operates",
    link: {
      ...UNLINKED,
      key: "acme-docs:wren",
      environmentId: EnvironmentId.make("acme-docs-wren"),
      reachability: { kind: "ready", notice: null },
      answered: true,
    },
  },
  "birth-no-container": {
    label: "No birth brings it, and its project lists no container",
    birth: undefined,
    candidate: NO_CONTAINER,
    entry: "operates",
    link: UNLINKED,
  },
} satisfies Record<string, BirthMoment>;

type BirthMomentId = keyof typeof BIRTH_MOMENTS;
const BIRTH_ORDER = Object.keys(BIRTH_MOMENTS) as ReadonlyArray<BirthMomentId>;
/** The moments a birth plays; the last moment is a Mate no birth brings. */
const BIRTH_PLAY = BIRTH_ORDER.filter((birth) => birth !== "birth-no-container");
/** One moment of *Play a birth*: long enough to read, short enough to catch what flashes. */
const BIRTH_STEP_MS = 1_600;

/** HQ's open birth of the Mate as its navigation holds it. */
function openBirth(birth: NonNullable<BirthMoment["birth"]>): SharedBirth {
  return {
    id: "birth-wren",
    appId: "acme-docs",
    appName: "Acme Docs",
    face: "",
    projectId: "acme-docs-wren",
    importProcessId: null,
    intent: undefined,
    startedAt: BIRTH_AT,
    progress: birth.progress,
    state: "running",
    offers: [],
  };
}

function birthProgress(moment: BirthMoment, nowMs: number): ArrivalProgress {
  const service = moment.candidate?.service;
  return deriveBirthProgress(
    {
      project:
        moment.candidate === undefined
          ? undefined
          : { status: "ACTIVE", createdAt: new Date(BIRTH_AT).toISOString() },
      container:
        service === undefined
          ? undefined
          : { serviceId: "zcp", status: service.status, hasOrigin: service.status === "ACTIVE" },
      processes: [],
      health: undefined,
      connection:
        moment.link.reachability?.kind === "ready"
          ? "connected"
          : moment.link.reachability?.kind === "connecting"
            ? "connecting"
            : "none",
      requestedAt: new Date(BIRTH_AT).toISOString(),
    },
    nowMs,
  );
}

/** What the page draws for one moment of a birth, as `ZeropsMateComingPage` composes its view. */
function birthComing(
  id: BirthMomentId,
  mate: ZeropsMateIdentity,
  nowMs: number,
): MateEmptyComing | null {
  const moment: BirthMoment = BIRTH_MOMENTS[id];
  const progress = birthProgress(moment, nowMs);
  const { page, arrival } = mateArrival({
    birth:
      moment.birth === undefined
        ? { kind: "none" }
        : { kind: "open", birth: openBirth(moment.birth) },
    firstBuild: { kind: "unread" },
    candidate: moment.candidate,
    nowMs,
    link: moment.link,
    listedOnly: mateEntryVisibility(moment.entry) === "listed",
    // The page keeps the birth's clock while it stands (`setupClock`): it came up here.
    cameUp: true,
  });
  const projects = (
    <Button size="md" variant="primary">
      Go to projects
    </Button>
  );
  if (page === undefined) return null;
  if (arrival !== undefined)
    return {
      kind: arrival.kind,
      sentence: mateArrivalNotice({ coming: arrival, progress }).secondary,
      below: <ComingBelow coming={arrival} mate={mate} nowMs={nowMs} progress={progress} />,
    };
  if (page.kind === "no-container")
    return { kind: "unreachable", face: "sleep", headline: NO_CONTAINER_LINE, below: projects };
  const voice = mateNoticeVoice({
    reachability: page.kind === "coming" || page.kind === "up" ? null : page.reachability,
    conversationShown: false,
    nowMs,
    mateName: mate.name,
  });
  return {
    kind: page.kind === "unreachable" ? "unreachable" : "reaching",
    face: "sleep",
    headline: voice.surface === "none" ? undefined : voice.headline,
    sentence: voice.surface === "none" ? undefined : voice.secondary,
    below: projects,
  };
}

const voiceFixture = (
  id: string,
  reachability: Reachability | null,
  recovery?: MateRecovery,
): HarnessState => ({
  id,
  label: id,
  mate: WREN,
  phase: null,
  coming: "reaching",
  voice: mateNoticeVoice({
    reachability,
    ...(recovery === undefined ? {} : { recovery }),
    conversationShown: false,
    nowMs: 0,
    mateName: WREN.name,
    lastKnown: id === "not-answering" ? undefined : "Wren was last working on the build.",
  }) as Spoken,
});

const STATES: ReadonlyArray<HarnessState> = [
  ...linkFixtures.map(([id, reachability]) => voiceFixture(id, reachability)),
  ...recoveryFixtures.map(([id, recovery]) =>
    voiceFixture(id, null, {
      ...recovery,
      lifecycle: readRestartRecovery(
        { ...NO_RESTARTS, running: ["process"] },
        recovery.process,
        recovery.status,
        false,
      ),
    }),
  ),
  {
    id: "unnamed-opening",
    label: "Unnamed opening",
    mate: WREN,
    unnamed: true,
    phase: null,
    coming: "reaching",
  },
  {
    id: "agent-ready",
    label: "Agent needs no sign-in",
    mate: WREN,
    phase: "sign-in",
    agentReady: true,
  },
  { id: "inventory-failed", label: "Inventory read failed", mate: WREN, phase: null },
  {
    id: "creation-refused",
    label: "Create/Add refused before a setup process",
    mate: WREN,
    phase: null,
    coming: "not-created",
  },
  { id: "limit", label: "Provider usage limit (production stage)", mate: WREN, phase: null },
  { id: "limit-card", label: "Provider usage limit (in a conversation)", mate: WREN, phase: null },
  ...(
    [
      ["stand-up-failed", "ready", "Setup didn't start · Try again"],
      ["stand-up-retrying", "sending", "Setup didn't start · trying again"],
      ["stand-up-starting", "starting", "Setup didn't start · the Mate took it"],
      ["stand-up-again", "again", "Setup didn't start · stopped again"],
      ["stand-up-refused", "refused", "Setup didn't start · nothing to start"],
      ["stand-up-unreachable", "unreachable", "Setup didn't start · didn't reach it"],
    ] as const
  ).map(([id, setupStopped, label]) => ({ id, label, mate: WREN, phase: null, setupStopped })),
  ...[
    { id: "stand-up-colleague", label: "Setup didn't start · a colleague", setupAddedBy: "Mira" },
    {
      id: "stand-up-colleague-unnamed",
      label: "Setup didn't start · a colleague, adder unnamed",
      setupAddedBy: null,
    },
  ].map((state) => ({ ...state, mate: WREN, phase: null, setupStopped: "ready" as const })),
  {
    id: "auth-checking",
    label: "Auth checking",
    mate: WREN,
    phase: null,
    unknown: { text: "Checking Wren's sign-in…", afterMs: 0, tone: "quiet" },
  },
  {
    id: "auth-read-failed",
    label: "Auth read failed",
    mate: WREN,
    phase: null,
    unknown: { text: "Wren's sign-in could not be checked.", afterMs: 0, tone: "alert" },
  },
  {
    id: "coming",
    label: "1 Coming up · 1:09 after Add",
    mate: { ...WREN, connected: false },
    phase: "sign-in",
    coming: "coming",
  },
  {
    id: "coming-starting",
    label: "1 Coming up · starting Wren",
    mate: { ...WREN, connected: false },
    phase: "sign-in",
    coming: "coming-starting",
  },
  {
    id: "coming-opening",
    label: "1 Coming up · opening Wren's conversation",
    mate: { ...WREN, connected: false },
    phase: "sign-in",
    coming: "coming-opening",
  },
  {
    id: "coming-new",
    label: "1 Coming up · a New project's first Mate",
    mate: VERA,
    phase: "sign-in",
    coming: "coming-new",
  },
  ...BIRTH_ORDER.map((birth, at): HarnessState => ({
    id: birth,
    label: `1 Birth ${at + 1}/${BIRTH_ORDER.length} · ${BIRTH_MOMENTS[birth].label}`,
    mate: { ...WREN, connected: false },
    phase: null,
    birth,
  })),
  {
    id: "connecting",
    label: "0 Opening · the first 1.5 s: the face and the name, nothing said",
    mate: { ...WREN, connected: false },
    phase: null,
    coming: "reaching",
    voice: { surface: "stage", text: null, actions: [], processes: false },
  },
  {
    id: "opening",
    label: "0 Opening · past 1.5 s: its line and the platform's processes",
    mate: { ...WREN, connected: false },
    phase: null,
    coming: "reaching",
    voice: { surface: "stage", text: "Opening Wren…", actions: [], processes: true },
  },
  {
    id: "restarting",
    label: "0 Restarting · a reload while Zerops restarts it",
    mate: { ...WREN, connected: false },
    phase: null,
    coming: "reaching",
    voice: mateNoticeVoice({
      reachability: {
        kind: "container",
        container: { level: "restarting", by: "platform", overdue: false },
      },
      conversationShown: false,
      nowMs: 0,
      mateName: WREN.name,
    }) as Spoken,
    restarting: true,
  },
  voiceFixture("reconnecting", { kind: "reconnecting" }),
  {
    id: "container-stopped-prompt",
    label: "0 Stopped · its container is not running",
    mate: { ...WREN, connected: false },
    phase: null,
    coming: "reaching",
    voice: {
      surface: "stage",
      headline: "Wren's container is stopped.",
      text: null,
      secondary: "Start Wren to reconnect.",
      actions: ["try-now"],
      processes: false,
    },
  },
  {
    id: "empty",
    label: "4 Empty conversation · ready for its first ask",
    mate: WREN,
    phase: null,
  },
  { id: "signin", label: "2 Sign-in · the choice", mate: WREN, phase: "sign-in", logins: {} },
  {
    id: "signin-claude",
    label: "2 Sign-in · Claude, its page ready",
    mate: WREN,
    phase: "sign-in",
    logins: { "claude-code": login("claude-code", "awaiting-browser") },
  },
  {
    id: "signin-codex",
    label: "2 Sign-in · Codex, its code to type",
    mate: WREN,
    phase: "sign-in",
    logins: { codex: login("codex", "awaiting-browser") },
  },
  {
    id: "signin-antigravity",
    label: "2 Sign-in · Antigravity, the code to paste",
    mate: WREN,
    phase: "sign-in",
    logins: { antigravity: login("antigravity", "awaiting-browser") },
  },
  {
    id: "signin-grok",
    label: "2 Sign-in · Grok, its code to confirm",
    mate: WREN,
    phase: "sign-in",
    logins: { grok: login("grok", "awaiting-browser") },
  },
  {
    id: "signin-cursor",
    label: "2 Sign-in · Cursor, approved on its page",
    mate: WREN,
    phase: "sign-in",
    logins: { cursor: login("cursor", "awaiting-browser") },
  },
  {
    id: "checking-code",
    label: "2 Sign-in · Claude's code being checked",
    mate: WREN,
    phase: "sign-in",
    logins: { "claude-code": login("claude-code", "verifying-code") },
  },
  {
    id: "signin-failed",
    label: "2 Sign-in · it didn't finish",
    mate: WREN,
    phase: "sign-in",
    logins: { codex: login("codex", "awaiting-browser") },
  },
  {
    id: "terminal",
    label: "2 Sign-in · what's happening",
    mate: WREN,
    phase: "sign-in",
    logins: { "claude-code": login("claude-code", "awaiting-browser") },
    watching: true,
  },
  {
    id: "standing-up",
    label: "3 Signed in · the ask on its way",
    mate: WREN,
    phase: "standing-up",
  },
  {
    id: "conversation",
    label: "3 The conversation · the ask, quietly",
    mate: WREN,
    phase: null,
    conversation: true,
  },
  {
    id: "persona-new",
    label: "5 Persona · an empty conversation: it works its own way",
    mate: WREN,
    phase: null,
    persona: "asked",
  },
  {
    id: "persona-new-saving",
    label: "5 Persona · an empty conversation: a way pressed, saving",
    mate: WREN,
    phase: null,
    persona: "saving",
  },
  {
    id: "persona-new-answered",
    label: "5 Persona · an empty conversation: it works as a teacher",
    mate: WREN,
    phase: null,
    persona: "answered",
  },
  {
    id: "persona-new-failed",
    label: "5 Persona · an empty conversation: saved, not shown",
    mate: WREN,
    phase: null,
    persona: "failed",
  },
  {
    id: "persona-standup",
    label: "5 Persona · while it sets up: its own way",
    mate: WREN,
    phase: null,
    conversation: true,
    persona: "asked",
  },
  {
    id: "persona-standup-answered",
    label: "5 Persona · while it sets up: as a teacher",
    mate: WREN,
    phase: null,
    conversation: true,
    persona: "answered",
  },
  {
    id: "persona-standup-failed",
    label: "5 Persona · saved, not shown",
    mate: WREN,
    phase: null,
    conversation: true,
    persona: "failed",
  },
  {
    id: "not-created",
    label: "4 Stopped · it could not be added",
    mate: { ...WREN, connected: false },
    phase: "sign-in",
    coming: "not-created",
  },
  {
    id: "refused",
    label: "4 Stopped · Zerops refused its project",
    mate: { ...WREN, connected: false },
    phase: null,
  },
  {
    id: "cleanup-waiting",
    label: "4 Stopped · Chief cleanup waiting",
    mate: { ...WREN, connected: false, chief: true },
    phase: null,
  },
  {
    id: "colleague",
    label: "5 A colleague · nobody signed it in",
    mate: WREN,
    phase: null,
    addedBy: "Mira",
    logins: {},
  },
  {
    id: "watching",
    label: "5 A watcher · nobody signed it in",
    mate: WREN,
    phase: null,
    addedBy: "Mira",
    logins: {},
    watchedFrom: "Mira",
  },
  {
    id: "crew",
    label: "5 The Crew tab · no agent yet",
    mate: WREN,
    phase: null,
    addedBy: null,
    logins: {},
    crew: true,
  },
  {
    id: "dialog",
    label: "6 The sign-in in a dialog (picker, band)",
    mate: WREN,
    phase: null,
    conversation: true,
    dialog: "claude-code",
  },
  {
    id: "dialog-codex",
    label: "6 The sign-in in a dialog · Codex, its code on the way",
    mate: WREN,
    phase: null,
    conversation: true,
    dialog: "codex",
  },
  {
    id: "dialog-antigravity",
    label: "6 The sign-in in a dialog · Antigravity, the code to paste",
    mate: WREN,
    phase: null,
    conversation: true,
    dialog: "antigravity",
  },
  {
    id: "dialog-held",
    label: "6 The sign-in in a dialog, over a colleague's sign-in",
    mate: WREN,
    phase: null,
    conversation: true,
    dialog: "codex",
    heldBy: "Ann",
  },
];

const SHARED: TimelineRowSharedState = {
  timestampFormat: "24-hour",
  routeThreadKey: "harness",
  threadRef: null,
  markdownCwd: undefined,
  resolvedTheme: harnessAppearance,
  workspaceRoot: undefined,
  skills: [],
  activeThreadEnvironmentId: EnvironmentId.make("environment-harness"),
  onRunShellCommand: undefined,
  onImageExpand: () => undefined,
  speaker: { name: WREN.name, tint: WREN.tint, shape: WREN.shape },
  standUpAsk: mateStandUpAskLine(WREN, ADA),
  livePauseId: null,
  usagePause: null,
  agentPanelModel: emptyAgentPanelModel(),
  onOpenAgents: () => undefined,
  onSteerQueuedMessage: () => undefined,
  steerQueuedMessageShortcutLabel: null,
  onRemoveQueuedMessage: () => undefined,
  arrivedAfter: null,
  syncing: false,
  onHoldReading: () => undefined,
};

/** The model's first run, under way. */
const WORKING: TimelineRowActivityState = {
  isWorking: true,
  isCompacting: false,
  latestTurnId: null,
  workingStepLabel: null,
};

const TERMINAL: Record<ZeropsAgentId, string> = {
  "claude-code": `$ claude /login\nBrowser didn't open? Use the url below to sign in\n${CLAUDE_URL}&state=…\nPaste code here if prompted >`,
  codex: `$ codex login --device-auth\nOpen this link in your browser and sign in to your account\n${OPENAI_URL}\nThen enter this one-time code: ${DEVICE_CODE}\nWaiting for you to finish…`,
  antigravity: `$ agy acp --login\nOpen this link in a browser to log in with Google:\n  ${GOOGLE_URL}\nThen paste the authorization code, or the full URL of the page you land on, and press Enter:`,
  grok: `$ grok login --device-auth\nTo sign in, open this URL in your browser:\n  ${XAI_URL}\nConfirm this code in your browser:\n  ${XAI_CODE}\nWaiting for authorization...`,
  cursor: `$ NO_OPEN_BROWSER=1 cursor-agent login\nStarting login process...\nWaiting for browser authentication...\nOpen a browser and navigate to this link: ${CURSOR_URL}`,
};

/** An attempt's own start, carried to its next phase. */
const startedOf = (attempt: ZeropsAgentLoginState | undefined) =>
  attempt === undefined ? {} : { startedAt: attempt.startedAt };

/** The sign-in as a Mate answers it: a login's page ready in `PAGE_MS`, a pasted code in 1.2 s. */
function useFixtureSignIn(initial: Logins, onSignedIn: () => void, fail: boolean) {
  const [logins, setLogins] = useState<Logins>(initial);
  // Mounted, rather than timers cleared on unmount: development mounts twice, and a dialog starts
  // its login once, on the first mount, whose timers a clearing unmount would drop for good.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const later = (ms: number, run: () => void) => {
    window.setTimeout(() => {
      if (mounted.current) run();
    }, ms);
  };
  const onStart = useCallback(
    (agentId: ZeropsAgentId) => {
      const startedAt = DateTime.makeUnsafe(Date.now());
      setLogins((current) => ({
        ...current,
        [agentId]: login(agentId, "starting", { startedAt }),
      }));
      later(PAGE_MS, () =>
        setLogins((current) => ({
          ...current,
          [agentId]: login(agentId, "awaiting-browser", { startedAt }),
        })),
      );
      // A code to confirm or an approval finishes by itself, on the provider's page.
      if (AGENT_SIGN_IN_CARDS[agentId].flow !== "paste") {
        later(fail ? 2600 : 6000, () =>
          setLogins((current) => ({
            ...current,
            [agentId]: fail
              ? login(agentId, "failed", { startedAt, message: "the one-time code expired" })
              : login(agentId, "succeeded", { startedAt }),
          })),
        );
        if (!fail) later(6600, onSignedIn);
      }
    },
    [fail, onSignedIn],
  );
  const onSubmitCode = useCallback(
    async (agentId: ZeropsAgentId) => {
      setLogins((current) => ({
        ...current,
        [agentId]: login(agentId, "verifying-code", startedOf(current[agentId])),
      }));
      later(1200, () => {
        setLogins((current) => ({
          ...current,
          [agentId]: login(agentId, "succeeded", startedOf(current[agentId])),
        }));
        later(500, onSignedIn);
      });
      return true;
    },
    [onSignedIn],
  );
  const onCancel = useCallback((agentId: ZeropsAgentId) => {
    setLogins((current) => ({ ...current, [agentId]: undefined }));
  }, []);
  return { logins, onStart, onSubmitCode, onCancel };
}

/** The colleague whose sign-in a dialog's agent holds. */
const HOLDER = ZeropsUserId.make("u-holder");

function FixtureSignIn({
  state,
  onSignedIn,
  fixed = null,
}: {
  readonly state: HarnessState;
  readonly onSignedIn: () => void;
  readonly fixed?: ZeropsAgentId | null;
}) {
  const { logins, onStart, onSubmitCode, onCancel } = useFixtureSignIn(
    state.logins ?? {},
    onSignedIn,
    state.id === "signin-failed",
  );
  // The failure plays out from the Codex card: its code expires.
  useEffect(() => {
    if (state.id === "signin-failed") onStart("codex");
  }, [onStart, state.id]);
  const agents: ReadonlyArray<SignInAgent> = ZeropsAgentId.literals
    .filter((agentId) => fixed === null || agentId === fixed)
    .map((agentId) => ({
      agentId,
      login: logins[agentId],
      ...(state.heldBy === undefined || agentId !== fixed
        ? {}
        : { credPresent: true, authorizedBy: { subject: HOLDER } }),
    }));
  return (
    <AgentSignInView
      agents={agents}
      codeField
      fixed={fixed !== null}
      mateName={state.mate.name}
      nameOf={(subject) => (subject === HOLDER ? state.heldBy : undefined)}
      onCancel={onCancel}
      onStart={onStart}
      onSubmitCode={onSubmitCode}
      terminal={(agentId) => (
        <pre className="h-full overflow-auto whitespace-pre-wrap break-all p-3 font-mono text-caption leading-4">
          {TERMINAL[agentId]}
        </pre>
      )}
      viewerSubject={ZeropsUserId.make("u-harness")}
      watching={state.watching === true}
    />
  );
}

const SILENT = { surface: "stage", text: null, actions: [], processes: false } as const;

/** Beviro as a slow first connect finds it: the Mate's container restarting, a stage waiting. */
const PROCESSES: ReadonlyArray<ArrivalService> = [
  { name: "zcp", state: "busy" },
  { name: "appdev", state: "ok" },
  { name: "appstage", state: "waiting" },
  { name: "db", state: "ok" },
];

/**
 * A birth Zerops refused at its project's create, its failure the example of `mate-hq
 * spec/protocol.md` "Operation failures" with a neutral path.
 */
const REFUSED_BIRTH: SharedBirth = {
  id: "birth-wren",
  appId: "acme-docs",
  appName: "Acme Docs",
  face: "",
  projectId: null,
  importProcessId: null,
  intent: undefined,
  startedAt: Date.parse("2026-11-09T11:04:30.000Z"),
  progress: { phase: "creating-project", next: { kind: "wait", for: "hq" }, reason: null },
  state: "failed",
  offers: ["delete"],
  failure: {
    step: "create",
    code: "insufficientPermissions",
    at: "2026-11-09T11:04:31.000Z",
    origin: "zerops",
    zerops: {
      words: "Insufficient permissions",
      status: 403,
      error: {
        code: "insufficientPermissions",
        message: "Insufficient permissions",
        meta: [
          { error: "Insufficient permissions", code: "insufficientPermissions", metadata: null },
        ],
      },
      request: { method: "GET", path: "/project/harness" },
    },
  },
};

const WAITING_CLEANUP: SharedBirth = {
  ...REFUSED_BIRTH,
  chief: true,
  progress: { phase: "deleting-project", next: { kind: "wait", for: "hq" }, reason: null },
  state: "waiting_for_maker",
  offers: ["continue", "end"],
  failure: { step: "delete", code: "token_expired", at: "2026-11-09T11:04:31.000Z", origin: "hq" },
};

function comingOf(state: HarnessState, nowMs: number): MateEmptyComing | null {
  if (state.birth !== undefined) return birthComing(state.birth, state.mate, nowMs);
  if (state.id === "refused" || state.id === "cleanup-waiting") {
    // The stage as `SharedBirthStage` composes it, its actions without the Mate's action hook.
    const birth = state.id === "refused" ? REFUSED_BIRTH : WAITING_CLEANUP;
    const presentation = sharedBirthPresentation(birth);
    const zeropsAnswer =
      birth.failure === undefined ? null : operationFailureDetails(birth.failure);
    return {
      kind: "failed",
      headline: state.mate.name,
      sentence: presentation.line,
      severity: "attention",
      below: (
        <div className="flex flex-wrap justify-center gap-2">
          {zeropsAnswer === null ? null : (
            <FailureDetails align="center">{zeropsAnswer}</FailureDetails>
          )}
          {presentation.actions.map((action) => (
            <Button
              key={action}
              variant={action === "continue-operation" ? "primary" : "destructive-ghost"}
            >
              {action === "continue-operation"
                ? presentation.press
                : action === "end-operation"
                  ? "End"
                  : "Delete"}
            </Button>
          ))}
        </div>
      ),
    };
  }
  if (state.id === "creation-refused") {
    const coming = { kind: "failed", line: "Could not be set up.", verb: "try-again" } as const;
    const progress = {
      steps: [],
      active: null,
      failed: null,
      doneCount: 0,
      total: 0,
      complete: false,
      press: [
        {
          id: "created",
          label: "Created",
          state: "failed",
          why: "500: Internal Server Error",
        } as const,
      ],
    };
    return {
      kind: "failed",
      sentence: comingSentenceOf({ coming, progress }),
      below: (
        <ComingBelow
          coming={coming}
          progress={progress}
          nowMs={nowMs}
          mate={WREN}
          onTryAgain={() => undefined}
        />
      ),
    };
  }
  if (state.coming === undefined) return null;
  if (state.id === "opening")
    return {
      kind: "reaching",
      face: "sleep",
      headline: "Wren is opening the conversation.",
      sentence: "Picking up where it left off.",
      below: null,
    };
  if (state.coming === "reaching") {
    const voice: Spoken = state.voice?.surface === "stage" ? state.voice : SILENT;
    // A restart speaks on the stage as the Mate (`MateLinkStage`): its line is the headline.
    const restart =
      state.restarting === true
        ? {
            face: "waking" as const,
            headline: voice.headline ?? voice.text ?? undefined,
            sentence: voice.secondary,
            restarting: true,
          }
        : {};
    return {
      headline: voice.headline,
      sentence: voice.secondary,
      severity: voice.severity,
      face: voice.face,
      restarting: voice.restarting,
      restartLines: voice.restartLines,
      ...restart,
      kind: "reaching",
      below: (
        <MateLinkLineView
          onTryNow={askAgainLabel(voice.actions) === null ? undefined : () => undefined}
          processes={voice.processes ? <MateLinkProcessesView services={PROCESSES} /> : null}
          // The app fills this with the router's Link; the harness has no router, nowhere to go.
          projects={<span />}
          projectUrl={WREN.projectUrl}
          voice={{ ...voice, text: null }}
        />
      ),
    };
  }
  const failure = setupFailureReason(state.mate.name, "CommandExec: init command failed", [
    "curl: (6) Could not resolve host: zerops.io",
    "zcp init: command not found (exit 127)",
  ]);
  const coming: MateComing =
    state.coming === "not-created"
      ? {
          kind: "failed",
          line: failure.text,
          verb: "try-again",
        }
      : { kind: "coming", line: "Coming up. A few minutes." };
  const progress =
    state.coming === "not-created"
      ? deriveBirthProgress(
          {
            project: { status: "ACTIVE" },
            container: { serviceId: "zcp", status: "ACTION_FAILED", hasOrigin: false },
            processes: [
              {
                actionName: "project.create",
                status: "FINISHED",
                serviceIds: [],
                createdAt: "2026-10-07T10:00:00Z",
                startedAt: "2026-10-07T10:00:00Z",
                finishedAt: "2026-10-07T10:00:44Z",
              },
              {
                actionName: "stack.create",
                status: "FAILED",
                serviceIds: ["zcp"],
                createdAt: "2026-10-07T10:00:44Z",
                startedAt: "2026-10-07T10:00:44Z",
                finishedAt: "2026-10-07T10:01:54Z",
                failReason: "CommandExec: init command failed",
              },
            ],
            health: undefined,
            connection: "none",
          },
          nowMs,
        )
      : comingProgress(state.coming, nowMs);
  return {
    kind: coming.kind,
    sentence: comingSentenceOf({ coming, progress }),
    below: (
      <ComingBelow
        coming={coming}
        mate={state.mate}
        nowMs={nowMs}
        onRemove={() => undefined}
        {...(state.coming === "not-created"
          ? {
              onTryAgain: () => undefined,
              setupFailureDetails: {
                details: failure.details,
                status: "ended",
                retrying: false,
                projectUrl: "https://app.zerops.io/project/fixture",
                process: {
                  id: "fixture-dns",
                  projectId: "fixture",
                  status: "FAILED",
                  actionName: "stack.create",
                  serviceStackIds: ["zcp"],
                  created: "2026-10-07T10:00:44Z",
                },
              },
            }
          : {})}
        progress={progress}
      />
    ),
  };
}

/** The conversation under the setup's ask; `ask` is the Mate's first message, asked under it. */
function Conversation({ ask }: { readonly ask?: ReactNode }) {
  const startedAt = useMemo(() => ago(8), []);
  return (
    <TimelineRowCtx value={SHARED}>
      <TimelineRowActivityCtx value={WORKING}>
        <div
          className="mx-auto flex w-full max-w-3xl animate-rise-in flex-col gap-5 px-5 pt-10"
          data-harness-conversation
        >
          <StandUpAskLine at={ago(9)} timestampFormat="24-hour" words={SHARED.standUpAsk ?? ""} />
          {ask}
          <div>
            <div className={RUN_TRAY_SLICE.top}>
              <RunLine
                status={{
                  live: true,
                  face: "working",
                  startedAt,
                  endedAt: null,
                  waitedMs: 0,
                  waitingSince: null,
                  worked: true,
                }}
              />
            </div>
            <div className={RUN_TRAY_SLICE.bottom} />
          </div>
        </div>
      </TimelineRowActivityCtx>
    </TimelineRowCtx>
  );
}

/**
 * The runtimes under the sign-in, as its project's read lists them: the stage halves up, the dev
 * halves and the utility still coming — appdev up 6 s after the pane opens, the rest by 12 s, so
 * the line's words fade in its place.
 */
function signInRuntimes(sinceMs: number): ReadonlyArray<BirthRuntimeFact> {
  const upAfter: ReadonlyArray<readonly [string, BirthRuntimeFact["role"], number]> = [
    ["appdev", "dev", 6_000],
    ["appstage", "stage", 0],
    ["mailpit", "utility", 12_000],
    ["webdev", "dev", 12_000],
    ["webstage", "stage", 0],
  ];
  return upAfter.map(([hostname, role, after]) => ({
    hostname,
    role,
    service: {
      id: `svc-${hostname}`,
      status: role === "stage" ? "READY_TO_DEPLOY" : sinceMs >= after ? "ACTIVE" : "CREATING",
    },
  }));
}

const PICKED = "teacher";
/** How long the fixture's save takes. */
const SAVE_MS = 600;

/** The sentence leaves when the fixture's Mate settings show a persona. */
function usePersonaView(state: HarnessState) {
  const mateName = state.mate.name;
  const [persona, setPersona] = useState<MatePersona | null>(() =>
    state.persona === "answered" ? teacherPersona : null,
  );
  const [saving, setSaving] = useState<string | null>(() =>
    state.persona === "saving" ? PICKED : null,
  );
  const [failure, setFailure] = useState<MatePersonaView["failure"]>(() =>
    state.persona === "failed"
      ? { choice: PICKED, words: `${mateName} has not shown it yet.` }
      : null,
  );
  const view: MatePersonaView | null =
    persona === null
      ? {
          mateName,
          saving,
          failure,
          onPick: (key) => {
            const template = PREMADE_PERSONA_TEMPLATES.find((candidate) => candidate.id === key);
            if (saving !== null || template === undefined) return;
            setFailure(null);
            setSaving(key);
            window.setTimeout(() => {
              setPersona(personaFromTemplate("premade", template));
              setSaving(null);
            }, SAVE_MS);
          },
          onOpenPersonaSheet: () => undefined,
        }
      : null;
  return { view, persona, setPersona };
}

/** The composer as a Mate's conversation draws it: its words, the model, the access, Send. */
function ComposerStandIn({
  mateName,
  persona,
  onPick,
}: {
  readonly mateName: string;
  readonly persona: MatePersona | null;
  readonly onPick: (persona: MatePersona | null) => void;
}) {
  const [runtimeMode, setRuntimeMode] = useState<RuntimeMode>("full-access");
  const [open, setOpen] = useState(false);
  return (
    <div
      className="w-full rounded-sheet border border-border bg-card"
      data-chat-composer-main-surface="true"
    >
      <p className="px-5 pt-4 pb-2 text-muted-foreground text-prose">
        Ask {mateName} to do something…
      </p>
      <div className="flex items-center gap-2 pt-1.5 pe-3 pb-3 ps-3.5">
        {/* The model's picker as it reads at rest (`ProviderModelPicker`). */}
        <Button className="min-w-0 shrink" size="sm" variant="ghost-muted">
          <ClaudeAI aria-hidden="true" />
          Opus 5.5
          <ChevronDownIcon aria-hidden="true" />
        </Button>
        <ComposerAccessControl onRuntimeModeChange={setRuntimeMode} runtimeMode={runtimeMode} />
        <PersonaPicker
          available
          automated={false}
          mate={mateName}
          open={open}
          org={personaFixtures.default.org}
          persona={persona}
          written={null}
          onOpenChange={setOpen}
          onOpenSheet={() => undefined}
          onPick={onPick}
        />
        <span className="flex-1" />
        <Button aria-label="Send" disabled shape="round" size="icon-md" variant="send">
          <ArrowUpIcon aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}

/**
 * A Mate's empty conversation, as `ChatView` draws it: its face, its headline ending with how it
 * works with its person (`PersonaWay`), and the composer.
 */
function NewProjectPersona({ state }: { readonly state: HarnessState }) {
  const { view, persona, setPersona } = usePersonaView(state);
  return (
    <div
      className="absolute inset-0 flex flex-col items-center justify-center overflow-y-auto px-6 py-8"
      data-harness-composer="hero"
    >
      <div className="flex w-full max-w-3xl flex-col items-center">
        <MateFace shape={state.mate.shape} size={64} state="idle" tint={state.mate.tint} />
        <h1 className="pt-5 text-center font-normal text-title text-foreground tracking-tight sm:text-display">
          What should {state.mate.name} do on {state.mate.project}
          {view === null ? null : (
            <>
              , <PersonaWay align="center" view={view} />
            </>
          )}
          ?
        </h1>
        <div className="mt-2 flex justify-center text-center">
          {view === null ? null : <PersonaFailure view={view} />}
        </div>
        <div className="w-full pt-4">
          <ComposerStandIn mateName={state.mate.name} persona={persona} onPick={setPersona} />
        </div>
      </div>
    </div>
  );
}

function SetupPersonaConversation({ state }: { readonly state: HarnessState }) {
  const { view, persona, setPersona } = usePersonaView(state);
  return (
    <div className="flex h-full flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <Conversation ask={view === null ? null : <PersonaAsk {...view} />} />
      </div>
      <div className="mx-auto w-full max-w-3xl shrink-0 px-6 pb-5" data-harness-composer>
        <ComposerStandIn mateName={state.mate.name} persona={persona} onPick={setPersona} />
      </div>
    </div>
  );
}

function Pane({ state, go }: { readonly state: HarnessState; readonly go: (id: string) => void }) {
  const [openedAt] = useState(() => Date.now());
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const onSignedIn = useCallback(() => {
    go("standing-up");
    window.setTimeout(() => go("conversation"), 1400);
  }, [go]);
  // Try again as the Mate answers it: sent, then taken, then the Mate starting it.
  const onRetry = useCallback(() => {
    go("stand-up-retrying");
    window.setTimeout(() => go("stand-up-starting"), 1200);
  }, [go]);
  const signingIn = state.logins !== undefined;

  const stage = (
    <MateEmptyStateView
      addedBy={state.addedBy}
      offer={{ write: state.watchedFrom === undefined, ownerName: state.watchedFrom }}
      agentReady={state.agentReady}
      coming={comingOf(state, nowMs)}
      // Waiting for its first sign-in, it is still arriving (`mateArrivingUntil`).
      standUpFailure={
        state.setupStopped === undefined
          ? undefined
          : state.setupAddedBy !== undefined
            ? { state: state.setupStopped, addedBy: state.setupAddedBy }
            : { state: state.setupStopped, retry: onRetry }
      }
      mate={
        state.unnamed
          ? null
          : state.logins === undefined
            ? state.mate
            : { ...state.mate, arrivingUntil: nowMs + 30 * 60_000 }
      }
      phase={state.phase}
      runtimes={signInRuntimes(nowMs - openedAt)}
      signIn={
        signingIn ? (
          // A state that opens on a login shows it from its first frame.
          <FixtureSignIn key={state.id} onSignedIn={onSignedIn} state={state} />
        ) : null
      }
      signInStanding={
        signingIn
          ? {
              kind: "needs-sign-in",
              canSignIn: state.watchedFrom === undefined,
              waitsOnViewer: state.watchedFrom === undefined,
              need: "first-sign-in",
              line:
                state.watchedFrom === undefined
                  ? "Waiting for your sign-in"
                  : "Waiting for sign-in",
            }
          : null
      }
      unknown={state.unknown ?? null}
    />
  );
  return (
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col" data-harness-pane>
      <div className="relative min-h-0 flex-1">
        {state.id === "inventory-failed" ? (
          <MateDetailFailure
            mate={WREN}
            message="Zerops could not read the project."
            again={() => undefined}
          />
        ) : state.id === "limit" ? (
          <div className="h-full">
            <PauseBlock
              mate={WREN}
              row={{
                kind: "pause",
                id: "limit",
                createdAt: "2026-10-08T08:00:00Z",
                resetsAt: "2026-10-08T12:00:00Z",
                resumedAt: null,
                held: 0,
                provider: "Claude",
              }}
              speaker={WREN}
              nowMs={Date.parse("2026-10-08T08:00:00Z")}
              timestampFormat="24-hour"
              serverPause={{ resetsAt: "2026-10-08T12:00:00Z", autoResume: false }}
              onContinue={() => go("conversation")}
            />
          </div>
        ) : state.id === "limit-card" ? (
          <div className="mx-auto grid w-full max-w-3xl gap-3 px-5 py-8">
            <PauseBlock
              limit={{
                kind: "limited",
                turnId: null,
                provider: "Claude",
                resetsAt: "2026-10-09T03:00:00Z",
              }}
              nowMs={Date.parse("2026-10-08T08:00:00Z")}
              onContinue={() => undefined}
              row={{
                kind: "pause",
                id: "limit-card",
                createdAt: "2026-10-08T08:00:00Z",
                resetsAt: "2026-10-09T03:00:00Z",
                resumedAt: null,
                held: 0,
                provider: "Claude",
                window: "7-day",
              }}
              serverPause={null}
              speaker={WREN}
              stage={false}
              timestampFormat="12-hour"
            />
            {/* A notice's line under it, on the conversation's text edge as the timeline sets it. */}
            <div className={TEXT_EDGE}>
              <NoticeLine
                notice={resumeCompactionNotice({
                  key: "limit-card",
                  usedTokens: 154_000,
                  unavailable: null,
                  onCompact: () => undefined,
                  onKeepFullHistory: () => undefined,
                })}
              />
            </div>
          </div>
        ) : state.conversation === true ? (
          state.persona === undefined ? (
            <Conversation />
          ) : (
            <SetupPersonaConversation key={state.id} state={state} />
          )
        ) : state.persona !== undefined ? (
          <NewProjectPersona key={state.id} state={state} />
        ) : (
          stage
        )}
      </div>
      {state.id === "empty" ? (
        <div className="shrink-0 px-6 pb-5" data-harness-composer>
          <div className="mx-auto max-w-3xl">
            <Textarea aria-label="Message Wren" placeholder="Ask Wren to do something…" />
          </div>
        </div>
      ) : null}
      {state.dialog === undefined ? null : (
        <Dialog defaultOpen key={state.id}>
          <div className="self-start p-4">
            <DialogTrigger render={<Button size="sm" variant="secondary" />}>
              Sign {state.mate.name} in
            </DialogTrigger>
          </div>
          <ZeropsAgentSignInDialogPopup mateName={state.mate.name}>
            <FixtureSignIn
              fixed={state.dialog}
              onSignedIn={() => go("conversation")}
              state={state}
            />
          </ZeropsAgentSignInDialogPopup>
        </Dialog>
      )}
    </div>
  );
}

function Header({ state }: { readonly state: HarnessState }) {
  return (
    <WorkspacePageHeader className="relative bg-background">
      {/* The stage under it names the Mate until its conversation takes over (the product's header). */}
      {state.conversation === true ? (
        <span className="flex items-center gap-2.5">
          <MateFace
            shape={state.mate.shape}
            size={24}
            state={state.mate.connected ? "idle" : "sleep"}
            tint={state.mate.tint}
          />
          <span className="font-semibold text-emphasis">{state.mate.name}</span>
        </span>
      ) : null}
      {state.crew === true ? (
        <span className="ms-6 flex items-center gap-4 text-muted-foreground text-body">
          <span>Conversation</span>
          <span className="font-medium text-foreground">Crew</span>
        </span>
      ) : null}
    </WorkspacePageHeader>
  );
}

function Harness() {
  const [current, setCurrent] = useState(
    () => STATES.find((state) => state.id === params.get("state"))?.id ?? "coming",
  );
  useEffect(() => {
    (window as unknown as { __arrivalHarness: unknown }).__arrivalHarness = {
      go: (id: string) => setCurrent(id),
      states: STATES.map((state) => state.id),
    };
  }, []);
  const state = STATES.find((candidate) => candidate.id === current) ?? STATES[0]!;
  const play = () => {
    setCurrent("coming");
    window.setTimeout(() => setCurrent("signin"), 2300);
  };
  const playBirth = () =>
    BIRTH_PLAY.forEach((birth, at) =>
      window.setTimeout(() => setCurrent(birth), at * BIRTH_STEP_MS),
    );
  return (
    <div className="flex h-dvh overflow-hidden bg-background text-foreground">
      {/* The kit lists the states above its frame. */}
      {harnessFramed ? null : (
        <aside
          className="flex shrink-0 flex-col items-start gap-1 overflow-y-auto border-border border-r p-4"
          style={{ width: 435 }}
        >
          <p className="pb-1 text-muted-foreground text-caption">
            A Mate's arrival — Direction A, sign-in S1
          </p>
          <div className="flex gap-2 pb-2">
            <Button onClick={play} size="sm" variant="secondary">
              Play the arrival
            </Button>
            <Button onClick={playBirth} size="sm" variant="secondary">
              Play a birth
            </Button>
          </div>
          {STATES.map((candidate) => (
            <Button
              aria-current={candidate.id === current ? "true" : undefined}
              data-harness-state={candidate.id}
              key={candidate.id}
              onClick={() => setCurrent(candidate.id)}
              size="sm"
              variant={candidate.id === current ? "secondary" : "ghost"}
            >
              {candidate.label}
            </Button>
          ))}
        </aside>
      )}
      <main className="flex min-w-0 flex-1 flex-col">
        <Header state={state} />
        <Pane go={setCurrent} state={state} />
      </main>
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
