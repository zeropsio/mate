import { operationFailureDetails, type ArrivalStep } from "@t3tools/client-runtime/data";
import { comingSentenceOf } from "~/zerops/mateNoticeVoice";
/**
 * The page a press lands on, for the add dialogs' harnesses (`design-newproject.html`,
 * `design-newmate.html`): the Mate coming up, drawn by the real stage (`MateEmptyStateView`), the
 * real slot (`ComingBelow`) and the real sentence (`comingSentenceOf`) over a
 * creation as the app draws it (`newProjectBirth.ts`), whose steps a fake press moves at the pace run 6
 * measured (2026-10-03): a New project registered in 0.4 s, its Mate's project in 2.0 s,
 * registered in 3.6 s, its one import in 4.0 s; an added Mate's project in 2.0 s, registered in
 * 2.0 s, its one import in 0.8 s.
 *
 * Once the platform takes its project the page hands over to the Mate's own view, as the app's
 * route does (`/mate/$projectId`). `?fail=created` refuses the first *Create* before the take, on
 * `/mate/new`, where *Try again* goes through; `?fail=credit` refuses it for want of
 * Zerops credit (`?credit=ask`: one who may not top up); `?fail=sign-in` lets a Codex sign-in expire. Fixtures only: nothing here ships, and no
 * route imports this module.
 */
import type { ZeropsMateFace } from "@t3tools/client-runtime/zerops";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { create } from "zustand";

import { ArrowUpIcon, ChevronDownIcon } from "lucide-react";
import { ComposerAccessControl } from "~/components/chat/ComposerModelControl";
import { ClaudeAI } from "~/components/Icons";
import { Button } from "~/components/ui/button";
import { MateFace } from "~/components/zerops/primitives";
import type { ZeropsMateIdentity } from "~/zerops/mateIdentities";
import {
  BirthStopBelow,
  ComingBelow,
  type ArrivalProgress,
} from "~/components/zerops/ZeropsMateComingPage";
import { MateEmptyStateView } from "~/components/zerops/ZeropsMateEmptyState";
import { openAccountLifetime } from "~/zerops/accountLifetime";
import {
  creationSubsteps,
  newProjectComing,
  newProjectIntent,
  type NewProjectBirth,
} from "~/zerops/newProjectBirth";
import { topUpAsk } from "~/zerops/hqCredit";
import { sharedBirthPresentation } from "~/zerops/sharedBirths";
import type { MateSignInStanding } from "@t3tools/client-runtime/zerops/mateSignIn";
import { AGENT_SIGN_IN_CARDS } from "@t3tools/client-runtime/zerops/agentSignIn";
import { ZeropsAgentId, type RuntimeMode, type ZeropsAgentLoginState } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { AgentSignInView } from "~/components/zerops/ZeropsAgentSignIn";

openAccountLifetime("harness-person");

const params = new URLSearchParams(location.search);
const FAIL = params.get("fail");
/** The step after coming up the page opens on (`?state=`). */
const STEP = ["connect", "connect-open"].find((step) => step === params.get("state")) ?? null;

const wait = (ms: number) =>
  new Promise<void>((resolve) => {
    window.setTimeout(resolve, ms);
  });

/** The creations the harness pressed, as the app draws them, by their id. */
const useHarnessCreations = create<{
  readonly creations: Readonly<Record<string, NewProjectBirth>>;
}>(() => ({ creations: {} }));

const moved = (id: string, patch: Partial<NewProjectBirth>) => {
  useHarnessCreations.setState((state) => {
    const creation = state.creations[id];
    return creation === undefined
      ? state
      : { creations: { ...state.creations, [id]: { ...creation, ...patch } } };
  });
};

/** Its *Try again*, by the creation's id. */
const retries = new Map<string, () => void>();

const FACE: ZeropsMateFace = { tint: "rose", shape: "seal" };

/** A press of *Create* (New project) or *Add* (Add a Mate): held from now, and run. */
export function beginHarnessPress(input: {
  readonly flow: "new-project" | "add";
  readonly project: string;
  readonly botName: string;
  /** The face the dialog gave the Mate, as the app's creation keeps it. */
  readonly face?: ZeropsMateFace;
}): string {
  const adds = input.flow === "add";
  const id = `harness-${input.flow}`;
  let tries = 0;
  const managed = adds ? ["db", "cache"] : undefined;
  const runtimes = adds
    ? ([
        { hostname: "appdev", role: "dev" },
        { hostname: "appstage", role: "stage" },
      ] as const)
    : undefined;
  useHarnessCreations.setState((state) => ({
    creations: {
      ...state.creations,
      [id]: {
        organizationId: "org-harness",
        creator: "cu-harness",
        birthId: id,
        name: input.project,
        botName: input.botName,
        face: input.face ?? FACE,
        locationId: null,
        agents: [],
        // As its recipe names them, at the press.
        ...(adds ? { adds: { appId: "g-harness", managed, runtimes } } : {}),
        startedAt: Date.now(),
        hq: { projectId: "hq-harness", address: "https://hq.example" },
        appId: adds ? "g-harness" : null,
        intent: null,
        step: adds ? "create" : "registry",
        failed: null,
        projectId: null,
      },
    },
  }));
  // The platform took its project: the Mate's own view takes it from here.
  const accepted = (projectId: string) => {
    moved(id, { step: "created", projectId });
  };
  const createProject = async () => {
    tries += 1;
    const refused = (FAIL === "created" || FAIL === "credit") && tries === 1;
    await wait(STEP === null ? 2_000 : 0);
    if (refused) {
      moved(id, { failed: { reason: "No room in this organization.", uncertain: false } });
      return;
    }
    accepted(`p-harness-${input.flow}`);
  };
  retries.set(id, () => {
    moved(id, { failed: null });
    void createProject();
  });
  void (async () => {
    if (!adds) {
      await wait(STEP === null ? 400 : 0);
      moved(id, { appId: "g-harness", intent: "intent-harness", step: "create" });
    }
    await createProject();
  })();
  return id;
}

/** The Mate's page, as a press lands on it, over the creation the harness holds. */
export function HarnessPressPage({ birthId }: { readonly birthId: string }) {
  const birth = useHarnessCreations((state) => state.creations[birthId]);
  const progress = useMemo(
    (): ArrivalProgress | undefined =>
      birth === undefined ? undefined : { press: creationSubsteps(birth) },
    [birth],
  );
  if (birth === undefined) return null;
  // The platform took its project: the Mate's own view takes the route, as the app hands over.
  if (birth.projectId !== null) return <HarnessMatePage made={birth} projectId={birth.projectId} />;
  if (FAIL === "credit" && birth.failed !== null) return <HarnessCreditRefused made={birth} />;
  const mate = mateOf(birth);
  const coming = newProjectComing(birth);
  return (
    <div className="h-full" data-harness-page={birthId}>
      <MateEmptyStateView
        focusOnArrival
        coming={{
          kind: coming.kind,
          since: birth.startedAt,
          step: "creating",
          pressed: true,
          sentence: comingSentenceOf({ coming, progress }),
          below: (
            <ComingBelow
              coming={coming}
              onTryAgain={() => {
                retries.get(birthId)?.();
              }}
              progress={progress}
            />
          ),
        }}
        mate={mate}
        phase={null}
        signIn={null}
        signInStanding={null}
        unknown={null}
      />
    </div>
  );
}

/**
 * A project Zerops refused for want of credit (`?fail=credit`), composed as `SharedBirthStage`
 * composes it over HQ's birth; `?credit=ask` is one who may not top up.
 */
function HarnessCreditRefused({ made }: { readonly made: NewProjectBirth }) {
  const failure = {
    step: "create",
    code: "insufficientCredit",
    at: "2026-11-09T11:04:31.000Z",
    origin: "zerops",
    zerops: {
      words: "Insufficient credit",
      status: 400,
      error: {
        code: "insufficientCredit",
        message: "Insufficient credit",
        meta: [{ error: "Insufficient credit", code: "insufficientCredit", metadata: null }],
      },
      request: { method: "POST", path: "/project" },
    },
  } as const;
  const presentation = sharedBirthPresentation({
    id: made.birthId,
    appId: "g-harness",
    appName: made.name,
    face: "",
    projectId: null,
    importProcessId: null,
    intent: { ...newProjectIntent(made), standUp: false, location: null },
    startedAt: made.startedAt,
    progress: { phase: "creating-project", next: { kind: "wait", for: "hq" }, reason: null },
    // HQ keeps it waiting for its maker, whose Continue asks Zerops for the project again.
    state: "waiting_for_maker",
    offers: ["continue"],
    deletes: "birth",
    failure,
  });
  const topUp = params.get("credit") === "ask" ? undefined : "https://hq.example.com";
  const mate = mateOf(made);
  return (
    <div className="h-full" data-harness-page={made.birthId} data-harness-refused>
      <MateEmptyStateView
        focusOnArrival
        coming={{
          kind: "failed",
          since: made.startedAt,
          headline: presentation.headline ?? mate.name,
          sentence: `${presentation.line} ${topUpAsk(topUp !== undefined, true)}`,
          severity: "attention",
          below: (
            <BirthStopBelow
              actions={presentation.actions.map((action) => ({
                id: action,
                label: action === "continue-operation" ? presentation.press : "Delete",
                destructive: action !== "continue-operation",
                onSelect:
                  action === "continue-operation" ? () => retries.get(made.birthId)?.() : undefined,
              }))}
              details={operationFailureDetails(failure)}
              topUp={topUp}
            />
          ),
        }}
        mate={mate}
        phase={null}
        signIn={null}
        signInStanding={null}
        unknown={null}
      />
    </div>
  );
}

const mateOf = (birth: NewProjectBirth) => ({
  name: birth.botName,
  tint: birth.face.tint,
  shape: birth.face.shape,
  project: birth.name,
  connected: false,
});

/** How long the harness's Mate takes to come up; a state further on opens there at once. */
const COMING_MS = STEP === null ? 10_000 : 0;
/** The steps it goes through meanwhile, as HQ's birth reports them. */
const COMING_PLAY = ["setting-up", "preparing", "starting", "opening"] as const;

const SIGN_IN_NEEDED: MateSignInStanding = {
  kind: "needs-sign-in",
  canSignIn: true,
  waitsOnViewer: true,
  need: "first-sign-in",
};

/**
 * The Mate's own view after the hand-over (`/mate/$projectId`), composed as `ZeropsMateComingPage`
 * composes it: coming up, then ready, then its sign-in, answered as a Mate answers it.
 */
function HarnessMatePage({
  made,
  projectId,
}: {
  readonly made: NewProjectBirth;
  readonly projectId: string;
}) {
  const [at, setAt] = useState<"coming" | "sign-in" | "signed-in">("coming");
  const [step, setStep] = useState<ArrivalStep>(COMING_PLAY[0]);
  useEffect(() => {
    const timers = [
      ...COMING_PLAY.map((next, nth) =>
        window.setTimeout(() => setStep(next), (COMING_MS * nth) / COMING_PLAY.length),
      ),
      window.setTimeout(() => setAt("sign-in"), COMING_MS),
    ];
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, []);
  useEffect(() => {
    if (at !== "sign-in" || STEP !== "connect-open") return;
    const open = window.setTimeout(() => {
      document.querySelector('[data-agent-id="claude-code"]')?.closest("button")?.click();
    }, 900);
    return () => window.clearTimeout(open);
  }, [at]);
  const mate = { ...mateOf(made), connected: at !== "coming" };
  // A Mate added to a project stands up its development; a new project's is asked none, so its
  // sign-in has no phase and its conversation opens after it.
  const standsUp = made.adds !== undefined;
  if (at === "signed-in" && !standsUp) return <NewChatStandIn mate={mate} />;
  return (
    <div className="h-full" data-harness-page={projectId}>
      <MateEmptyStateView
        coming={
          at === "coming" ? { kind: "coming", since: made.startedAt, step, below: null } : null
        }
        focusOnArrival
        mate={mate}
        phase={!standsUp || at === "coming" ? null : at === "sign-in" ? at : "standing-up"}
        signIn={<HarnessSignIn mateName={made.botName} onSignedIn={() => setAt("signed-in")} />}
        signInStanding={SIGN_IN_NEEDED}
        unknown={null}
      />
    </div>
  );
}

function HarnessSignIn({
  mateName,
  onSignedIn,
}: {
  readonly mateName: string;
  readonly onSignedIn: () => void;
}) {
  const { logins, onStart, onSubmitCode, onCancel } = useFixtureSignIn(
    {},
    onSignedIn,
    FAIL === "sign-in",
  );
  return (
    <AgentSignInView
      agents={(["claude-code", "codex", "antigravity", "grok"] as const).map((agentId) => ({
        agentId: ZeropsAgentId.make(agentId),
        login: logins[agentId],
      }))}
      codeField
      mateName={mateName}
      onCancel={onCancel}
      onStart={onStart}
      onSubmitCode={onSubmitCode}
      // The product's OpenCodeProviderKeys reads a Mate's server; the harness has none.
      openCode={
        <p className="text-body text-muted-foreground">OpenCode's free models and API keys.</p>
      }
      terminal={(agentId) => <pre className="h-full overflow-auto p-3">{TERMINAL[agentId]}</pre>}
    />
  );
}

// The sign-in as the harnesses' Mates answer it, the arrival's harness among them.

/** How long a login takes to print its page's address: `?pageMs=`, else as a Mate takes, ~3 s. */
const PAGE_MS = Number(params.get("pageMs") ?? 3000);

const CLAUDE_URL = "https://claude.example/oauth/authorize?code=true";
const OPENAI_URL = "https://openai.example/codex/device";
const DEVICE_CODE = "K7QF-2M9D";
const GOOGLE_URL = "https://google.example/o/oauth2/auth?response_type=code";
const GROK_BUILD_URL = "https://cursor.example/api/auth/login?redirect_uri=%2FloginDeepControl";

/** What each agent's login has printed once its page is ready. */
const PRINTED: Record<ZeropsAgentId, Partial<ZeropsAgentLoginState>> = {
  "claude-code": { url: CLAUDE_URL },
  codex: { url: OPENAI_URL, code: DEVICE_CODE },
  antigravity: { url: GOOGLE_URL },
  grok: { url: GROK_BUILD_URL },
};

export type Logins = Partial<Record<ZeropsAgentId, ZeropsAgentLoginState>>;

export const login = (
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

export const TERMINAL: Record<ZeropsAgentId, string> = {
  "claude-code": `$ claude /login\nBrowser didn't open? Use the url below to sign in\n${CLAUDE_URL}&state=…\nPaste code here if prompted >`,
  codex: `$ codex login --device-auth\nOpen this link in your browser and sign in to your account\n${OPENAI_URL}\nThen enter this one-time code: ${DEVICE_CODE}\nWaiting for you to finish…`,
  antigravity: `$ agy acp --login\nOpen this link in a browser to log in with Google:\n  ${GOOGLE_URL}\nThen paste the authorization code, or the full URL of the page you land on, and press Enter:`,
  grok: `$ grok login --device-auth\nOpen this URL in a browser to sign in:\n\n  ${GROK_BUILD_URL}\n\nWaiting for the sign-in to finish...`,
};

/** An attempt's own start, carried to its next phase. */
const startedOf = (attempt: ZeropsAgentLoginState | undefined) =>
  attempt === undefined ? {} : { startedAt: attempt.startedAt };

/** The sign-in as a Mate answers it: a login's page ready in `PAGE_MS`, a pasted code in 1.2 s. */
export function useFixtureSignIn(initial: Logins, onSignedIn: () => void, fail: boolean) {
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
        later(PAGE_MS + (fail ? 1600 : 3000), () =>
          setLogins((current) => ({
            ...current,
            [agentId]: fail
              ? login(agentId, "failed", { startedAt, message: "the one-time code expired" })
              : login(agentId, "succeeded", { startedAt }),
          })),
        );
        if (!fail) later(PAGE_MS + 3600, onSignedIn);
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

/** The composer as a Mate's conversation draws it: its words, the model, the access, Send. */
export function ComposerStandIn() {
  const [runtimeMode, setRuntimeMode] = useState<RuntimeMode>("full-access");
  return (
    <div
      className="w-full rounded-sheet border border-border bg-card"
      data-chat-composer-main-surface="true"
    >
      <p className="px-5 pt-4 pb-2 text-muted-foreground text-prose">
        For example: a booking page for my salon
      </p>
      <div className="flex items-center gap-2 pt-1.5 pe-3 pb-3 ps-3.5">
        {/* The model's picker as it reads at rest (`ProviderModelPicker`). */}
        <Button className="min-w-0 shrink" size="sm" variant="ghost-muted">
          <ClaudeAI aria-hidden="true" />
          Opus 5.5
          <ChevronDownIcon aria-hidden="true" />
        </Button>
        <ComposerAccessControl onRuntimeModeChange={setRuntimeMode} runtimeMode={runtimeMode} />
        <span className="flex-1" />
        <Button aria-label="Send" disabled shape="round" size="icon-md" variant="send">
          <ArrowUpIcon aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}

/** A Mate's draft conversation, measured as `ChatView` and `DraftHeroHeadline` draw it. */
export function NewChatStandIn({
  mate,
}: {
  readonly mate: Pick<ZeropsMateIdentity, "name" | "shape" | "tint">;
}) {
  return (
    <div
      className="absolute inset-0 flex items-center px-6 pt-draft-lead"
      data-harness-composer="hero"
    >
      <div className="relative mx-auto w-full max-w-3xl">
        <div className="absolute inset-x-0 bottom-full flex flex-col items-center gap-5 pb-9">
          <MateFace
            className="size-draft-face"
            shape={mate.shape}
            size={64}
            state="idle"
            tint={mate.tint}
          />
          <h1 className="m-0 text-center font-normal text-title text-foreground tracking-tight sm:text-display">
            What do you want to build with {mate.name}?
          </h1>
        </div>
        <ComposerStandIn />
      </div>
    </div>
  );
}
