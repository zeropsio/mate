/**
 * The Chief as the owner sees it (1786 wide, the left menu at 435, `?menu=` for another): the
 * menu's top row in the state `?top=` names — `none` (no Chief yet: its place, the mark and
 * what waits on you), `setting-up`, `stopped`,
 * `rest`, `working`, `asks`, `sign-in` or `coming` — with what waits on you counted
 * beside the squares (`?waiting=0` for none), and the Chief page beside it in the state `?page=`
 * names: `offer`, `blocked`, `running` (its Create on its way) or `failed` (HQ refused it, with
 * Try again), or `refused` (Start again). Set up Chief walks the setup 700 ms apart. `?theme=dark` for dark.
 *
 * Served by the dev server at `/design-chief.html`. Fixtures only: nothing here ships, and no route
 * imports this module.
 */
import type { MateMarkState } from "@t3tools/shared/brand";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { StrictMode, useState, type CSSProperties, type ReactNode } from "react";
import { createRoot } from "react-dom/client";

import { RunShimmer } from "~/components/chat/RunShimmer";
import { SidebarProvider } from "~/components/ui/sidebar";
import { ChiefStage } from "~/components/zerops/chief/ChiefPage";
import { CHIEF_SETUP_IDLE, chiefSetupAfter, type ChiefSetup } from "~/zerops/chiefSetup.logic";
import type { ChiefPageView } from "~/components/zerops/chief/chiefTop.logic";
import { ChiefSetupRowLine, SidebarChiefRow } from "~/components/zerops/chief/SidebarChiefRow";
import { MateFaceAsMark } from "~/components/zerops/primitives";
import type { WaitingItem } from "~/zerops/waiting.logic";
import {
  SidebarChromeHeader,
  SidebarCreateButton,
  SidebarOverviewLink,
} from "~/components/sidebar/SidebarChrome";
import { SidebarWaitingCount } from "~/components/zerops/SidebarWaiting";
import { SidebarScopeButton } from "~/components/zerops/SidebarScopeButton";
import { SidebarJumpButton } from "~/components/zerops/SidebarJumpButton";
import { MateComingHeader } from "~/components/zerops/ZeropsMateComingPage";
import type { AppRouter } from "~/router";
import { refusedChief } from "./setup-refusals.fixtures";
import "../index.css";

const params = new URLSearchParams(location.search);
const MENU = Number(params.get("menu") ?? 435);
const TOP = params.get("top") ?? "rest";
const PAGE = params.get("page") ?? "offer";
const WAITING = params.get("waiting") !== "0";

function setupOf(name: string): ChiefSetup {
  if (name === "running") return { phase: "running", birthId: "b1" };
  if (name === "failed")
    return {
      phase: "failed",
      birthId: "b1",
      reason: "HQ is not answering. Try again.",
      action: "try-again",
    };
  if (name === "refused")
    return chiefSetupAfter(
      { phase: "running", birthId: "b1" },
      {
        type: "failed",
        failure: refusedChief,
      },
    );
  return CHIEF_SETUP_IDLE;
}

const ITEMS: ReadonlyArray<WaitingItem> = [
  {
    kind: "question",
    key: "m:rhea",
    mate: {
      projectId: "rhea",
      name: "Rhea",
      tint: "violet",
      shape: "squircle",
      face: "needs",
      kind: "question",
      environmentId: "env",
      threadId: "thread",
      text: "Stripe or Adyen?",
    },
  },
  {
    kind: "release",
    key: "r:tea",
    release: { groupId: "tea", name: "Tea Shop", summary: { total: 3, changeCount: 3 } },
  },
];

const line = (words: ReactNode, ink: "muted" | "ink") => (
  <span
    className={
      ink === "ink"
        ? "block text-body leading-5.5 truncate text-sidebar-foreground"
        : "block text-body leading-5.5 truncate text-muted-foreground"
    }
  >
    {words}
  </span>
);

/** The top row's states: its face, and its line where it has one. */
const TOPS: Readonly<Record<string, { readonly face?: MateMarkState; readonly line?: ReactNode }>> =
  {
    none: {},
    "setting-up": { line: <ChiefSetupRowLine state="running" /> },
    stopped: { line: <ChiefSetupRowLine state="stopped" /> },
    rest: { face: "idle" },
    working: {
      face: "working",
      line: line(
        <RunShimmer inline sweeps>
          Reading every project's last release
        </RunShimmer>,
        "muted",
      ),
    },
    asks: { face: "needs", line: line("Should I ask Rhea to roll the Tea Shop back?", "ink") },
    "sign-in": { line: line("Waiting for your sign-in", "ink") },
    coming: { face: "waking", line: line("Coming up · 0:42", "muted") },
  };

function pageViewOf(setup: ChiefSetup): Exclude<ChiefPageView, { kind: "reading" | "coming" }> {
  if (setup.phase === "running" || setup.phase === "failed") return { kind: "steps", setup };
  return {
    kind: "offer",
    blocked: PAGE === "blocked" ? "Reaching your organization's HQ…" : undefined,
  };
}

const VERBS = {
  onOpenMate: () => {},
  onOpenAskedTask: () => {},
  onOpenBoard: () => {},
  onOpenCrew: () => {},
  onAskToFix: () => {},
};
const COUNTS = { running: 2, doneToday: 5 };

function Harness() {
  const [setup, setSetup] = useState<ChiefSetup>(() => setupOf(PAGE));
  const [current, setCurrent] = useState(true);
  const walk = () => {
    const events = [
      { type: "start", birthId: "b1" },
      { type: "made", projectId: "p-chief" },
    ] as const;
    events.forEach((event, index) =>
      setTimeout(() => setSetup((now) => chiefSetupAfter(now, event)), index * 700),
    );
  };
  const top = TOPS[TOP] ?? TOPS.rest!;
  const view = setup.phase === "done" ? null : pageViewOf(setup);
  return (
    <div className="flex h-screen bg-background text-foreground">
      <aside
        className="flex shrink-0 flex-col border-e border-border bg-sidebar text-sidebar-foreground"
        data-sidebar="sidebar"
        style={{ width: MENU }}
      >
        <SidebarChromeHeader
          isElectron={false}
          brand={
            <>
              <SidebarOverviewLink current={false} />
              {WAITING ? (
                <SidebarWaitingCount
                  count={ITEMS.length}
                  counts={COUNTS}
                  items={ITEMS}
                  seat="head"
                  verbs={VERBS}
                />
              ) : null}
            </>
          }
          actions={
            <>
              <SidebarScopeButton onScope={() => {}} scope="everyone" />
              <SidebarJumpButton onJump={() => {}} shortcut="⌘K" />
              <SidebarCreateButton onNewProject={() => {}} />
            </>
          }
        />
        {TOP === "none" ? null : (
          <div className="ps-3.25 pe-3">
            <SidebarChiefRow
              current={current}
              face={top.face}
              line={top.line}
              onOpen={() => setCurrent(true)}
            />
          </div>
        )}
      </aside>
      <MateFaceAsMark.Provider value>
        <main className="flex min-w-0 flex-1 flex-col" data-harness-state={`page:${PAGE}`}>
          <header className="relative flex h-(--workspace-topbar-height) shrink-0 items-center px-5">
            <MateComingHeader
              arriving
              mate={{
                name: "Chief",
                tint: "slate",
                shape: "squircle",
                connected: false,
                projectUrl: undefined,
                chief: true,
              }}
            />
          </header>
          <div className="relative min-h-0 flex-1">
            {view === null ? (
              <p className="p-6 text-body text-muted-foreground">
                Set up: the page is the Chief's own view while it comes up.
              </p>
            ) : (
              <ChiefStage
                onAgain={() => setSetup((now) => chiefSetupAfter(now, { type: "again" }))}
                onSetUp={walk}
                onStartAgain={() =>
                  setSetup((now) => chiefSetupAfter(now, { type: "start-again" }))
                }
                view={view}
              />
            )}
          </div>
        </main>
      </MateFaceAsMark.Provider>
    </div>
  );
}

const router = createRouter({
  routeTree: createRootRoute({
    component: () => (
      <SidebarProvider
        className="block"
        style={{ "--sidebar-width": `${MENU}px` } as CSSProperties}
      >
        <Harness />
      </SidebarProvider>
    ),
  }),
  history: createMemoryHistory({ initialEntries: ["/"] }),
}) as unknown as AppRouter;

const host = document.getElementById("design");
if (host) {
  createRoot(host).render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
}
