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
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { StrictMode, useState, type CSSProperties } from "react";
import { createRoot } from "react-dom/client";

import { SidebarProvider } from "~/components/ui/sidebar";
import { ChiefStage } from "~/components/zerops/chief/ChiefPage";
import { CHIEF_SETUP_IDLE, chiefSetupAfter, type ChiefSetup } from "~/zerops/chiefSetup.logic";
import type { ChiefPageView } from "~/components/zerops/chief/chiefTop.logic";
import type { CapsuleChief } from "~/components/zerops/SidebarCapsule";
import { MateFaceAsMark } from "~/components/zerops/primitives";
import type { WaitingItem } from "~/zerops/waiting.logic";
import { SidebarChromeHeader } from "~/components/sidebar/SidebarChrome";
import { SidebarProjectsRow } from "~/components/zerops/SidebarProjectsRow";
import { SidebarOrderButton } from "~/components/zerops/SidebarOrderButton";
import { SidebarScopeToggle } from "~/components/zerops/SidebarScopeButton";
import { SidebarJumpButton } from "~/components/zerops/SidebarJumpButton";
import { MateComingHeader } from "~/components/zerops/ZeropsMateComingPage";
import type { AppRouter } from "~/router";
import { AccountFixture, CHIEF, LED } from "./account-panel.fixtures";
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
      reason: "No answer. Try again.",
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
    release: { outcome: "release-failed", groupId: "tea", name: "Tea Shop", tag: "v1.3.0" },
  },
];

/** The Chief's states in the capsule: its face, its dot, its setup; `none` has none. */
const TOPS: Readonly<Record<string, Partial<CapsuleChief> | null>> = {
  none: null,
  offer: { setup: "offer" },
  "setting-up": { setup: "running" },
  stopped: { setup: "stopped", dot: "attention" },
  rest: { face: "idle" },
  working: { face: "working", works: true },
  asks: { face: "needs", dot: "attention" },
  "sign-in": { dot: "attention" },
  coming: { face: "waking", line: "Coming up · 0:42" },
};

function pageViewOf(
  setup: ChiefSetup,
): Exclude<ChiefPageView, { kind: "reading" | "birth" | "coming" }> {
  if (setup.phase === "running") return { kind: "making", since: null };
  if (setup.phase === "failed") return { kind: "refused", setup };
  return {
    kind: "offer",
    blocked: PAGE === "blocked" ? "Connecting to your organization…" : undefined,
  };
}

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
  const top = TOP in TOPS ? TOPS[TOP] : TOPS.rest;
  const view = setup.phase === "done" ? null : pageViewOf(setup);
  return (
    <div data-kit-state="chief" className="flex h-screen bg-background text-foreground">
      <aside
        className="flex shrink-0 flex-col border-e border-border bg-sidebar text-sidebar-foreground"
        data-sidebar="sidebar"
        style={{ width: MENU }}
      >
        <SidebarChromeHeader
          isElectron={false}
          capsule={
            <AccountFixture
              chief={
                top == null
                  ? null
                  : { ...CHIEF, dot: null, current, onOpen: () => setCurrent(true), ...top }
              }
            />
          }
          find={<SidebarJumpButton onJump={() => {}} shortcut="⌘K" />}
          order={<SidebarOrderButton />}
          scope={<SidebarScopeToggle onScope={() => {}} scope="everyone" />}
        />
        <div className="ps-3.25 pe-3">
          <SidebarProjectsRow at={null} waiting={WAITING ? ITEMS.length : 0} />
        </div>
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
                mates={params.get("mates") === "0" ? [] : LED}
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
