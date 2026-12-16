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
 * `/mate/new`, where *Try again* goes through. Fixtures only: nothing here ships, and no
 * route imports this module.
 */
import type { ZeropsMateFace } from "@t3tools/client-runtime/zerops";
import { useEffect, useMemo, useState } from "react";
import { create } from "zustand";

import { ComingBelow, type ArrivalProgress } from "~/components/zerops/ZeropsMateComingPage";
import { MateEmptyStateView } from "~/components/zerops/ZeropsMateEmptyState";
import { openAccountLifetime } from "~/zerops/accountLifetime";
import { creationSubsteps, newProjectComing, type NewProjectBirth } from "~/zerops/newProjectBirth";
import type { MateSignInStanding } from "@t3tools/client-runtime/zerops/mateSignIn";
import { ZeropsAgentId } from "@t3tools/contracts";
import { AgentSignInView } from "~/components/zerops/ZeropsAgentSignIn";
import { TERMINAL, useFixtureSignIn } from "./signInFixtures";

openAccountLifetime("harness-person");

const params = new URLSearchParams(location.search);
const FAIL = params.get("fail");
/** The step after coming up the page opens on (`?state=`). */
const STEP =
  ["ready", "connect", "connect-open"].find((step) => step === params.get("state")) ?? null;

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
    const refused = FAIL === "created" && tries === 1;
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
  const mate = mateOf(birth);
  const coming = newProjectComing(birth);
  return (
    <div className="h-full" data-harness-page={birthId}>
      <MateEmptyStateView
        focusOnArrival
        coming={{
          kind: coming.kind,
          since: birth.startedAt,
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

const mateOf = (birth: NewProjectBirth) => ({
  name: birth.botName,
  tint: birth.face.tint,
  shape: birth.face.shape,
  project: birth.name,
  connected: false,
});

/** How long the harness's Mate takes to come up; a state further on opens there at once. */
const COMING_MS = STEP === null ? 8_000 : 0;

const SIGN_IN_NEEDED = { kind: "nobody", canSignIn: true } as unknown as MateSignInStanding;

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
  const [at, setAt] = useState<"coming" | "sign-in" | "standing-up">("coming");
  useEffect(() => {
    const timer = window.setTimeout(() => setAt("sign-in"), COMING_MS);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (at !== "sign-in" || (STEP !== "connect" && STEP !== "connect-open")) return;
    const press = window.setTimeout(() => {
      document.querySelector<HTMLElement>("[data-mate-ready]")?.click();
    }, 100);
    const open = window.setTimeout(() => {
      if (STEP === "connect-open")
        document.querySelector<HTMLElement>('[data-agent-id="claude-code"] button')?.click();
    }, 900);
    return () => {
      window.clearTimeout(press);
      window.clearTimeout(open);
    };
  }, [at]);
  const mate = { ...mateOf(made), connected: at !== "coming" };
  return (
    <div className="h-full" data-harness-page={projectId}>
      <MateEmptyStateView
        coming={at === "coming" ? { kind: "coming", since: made.startedAt, below: null } : null}
        focusOnArrival
        mate={mate}
        phase={at === "coming" ? null : at}
        signIn={<HarnessSignIn mateName={made.botName} onSignedIn={() => setAt("standing-up")} />}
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
  const { logins, onStart, onSubmitCode, onCancel } = useFixtureSignIn({}, onSignedIn, false);
  return (
    <AgentSignInView
      agents={(["claude-code", "codex", "grok", "antigravity"] as const).map((agentId) => ({
        agentId: ZeropsAgentId.make(agentId),
        login: logins[agentId],
      }))}
      codeField
      mateName={mateName}
      onCancel={onCancel}
      onStart={onStart}
      onSubmitCode={onSubmitCode}
      terminal={(agentId) => <pre className="h-full overflow-auto p-3">{TERMINAL[agentId]}</pre>}
    />
  );
}
