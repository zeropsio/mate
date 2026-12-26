/**
 * An account's first run, walked through beside its menu: meeting its first Mate (`FirstRunView`),
 * *Start a project* leading to the project's name, the pencil to the Mate's edit, and Create landing
 * on the first Mate's page, the steps a fake press moves advancing under it (`pressPage.tsx`).
 *
 * Served by the dev server at `/design-firstrun.html` (`?theme=dark`; `?role=developer` — one who
 * starts projects but reaches only the ones given; `reader` — one who sees every project but starts
 * none; `guest` — one who sees only what is shared; `?places=1` or `2` — an account with fewer places).
 * `?state=project` opens on the project's name, `?state=edit` on the Mate's edit.
 * `?state=cannot-create` shows the disabled New project press and its reason;
 * `?unverified=1` or `2` — a free-tier organization holding that many projects (at 2, Zerops' limit,
 * which the form says too); `?tier=paid` — one a top-up unlocked, whose menu says nothing of it;
 * `?credit=credit`, `none`, `ask` (none, and an owner tops up), `unknown` or `reading` is what the
 * line under *Start a project* says of its cost; without it, $15 of free credit;
 * `?state=kept` is an organization whose one project HQ holds with no Mate, which is a first run like
 * an empty one: one line under the form, or under a waiting reader's words, leads to Git's Kept code.
 * Open it at the owner's 1786 × 1000. `window.__firstRunHarness.create()` walks to the project, names it and
 * presses Create, for a script that records the transition.
 *
 * Fixtures only. Nothing here ships — `design-firstrun.html` is not `index.html`, and no route
 * imports this module.
 */
import { newMateTint, zeropsAccountDisplay } from "@t3tools/client-runtime/zerops";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { StrictMode, useEffect, useState, type CSSProperties } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";

import { SidebarChromeHeader } from "~/components/sidebar/SidebarChrome";
import { SidebarJumpButton } from "~/components/zerops/SidebarJumpButton";
import { SidebarNewProjectRow, SidebarProjectsRow } from "~/components/zerops/SidebarProjectsRow";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarProvider,
} from "~/components/ui/sidebar";
import { NoMateProjects } from "~/components/zerops/NoMateProjects";
import { CreditForecastLine } from "~/components/zerops/ZeropsCreditForecast";
import { FirstRunView } from "~/components/zerops/projects/FirstRun";
import { SidebarFirstRunHint } from "~/components/zerops/SidebarFirstRunHint";
import type { FirstProjectCost } from "~/components/zerops/FirstProjectCost";
import { FreeTierCard } from "~/components/zerops/SidebarFreeTier";
import { MateFace } from "~/components/zerops/primitives";
import { Row } from "~/components/ui/row";
import { Text } from "~/components/ui/text";
import type { ZeropsMateFace } from "@t3tools/client-runtime/zerops";
import { prefersReducedMotion } from "~/lib/reducedMotion";
import type { AppRouter } from "~/router";
import { ASK_TO_CREATE_PROJECTS } from "@t3tools/client-runtime/zerops/hq";
import "../index.css";
import { AccountFixture } from "./account-panel.fixtures";
import { HarnessAccess } from "./accessFixtures";
import { beginHarnessPress, HarnessPressPage } from "./pressPage";

const params = new URLSearchParams(location.search);
const ROLE = params.get("role");
const NEW_PROJECT_WHY =
  params.get("state") === "cannot-create" ? ASK_TO_CREATE_PROJECTS : undefined;
const STATE = params.get("state");
// A free-tier organization holding this many projects; at 2, Zerops' limit (`creditForecast`).
const USED = Number(params.get("unverified") ?? "0") || 0;
const PAID = params.get("tier") === "paid";
const TOP_UP_URL = "https://hq.example.com";
const FULL = !PAID && USED >= 2;
/** What a first project costs, as `firstProjectCost` answers it for the state asked for. */
const COST: FirstProjectCost = FULL
  ? { kind: "full", limit: 2, topUp: ROLE === null ? TOP_UP_URL : null }
  : (new Map<string | null, FirstProjectCost>([
      ["credit", { kind: "credit", amount: 42.1 }],
      ["none", { kind: "none", topUp: TOP_UP_URL }],
      ["ask", { kind: "none", topUp: null }],
      ["unknown", { kind: "unknown" }],
      ["reading", { kind: "reading" }],
    ]).get(params.get("credit") ?? (ROLE === null ? null : "unknown")) ?? {
      kind: "free",
      amount: 15,
    });
const OPENS_AT = STATE === "project" || STATE === "edit" ? STATE : "meet";
const CREATES = NEW_PROJECT_WHY === undefined && ROLE !== "reader" && ROLE !== "guest";
const NO_MATE = <NoMateProjects count={params.get("state") === "kept" ? 1 : 0} />;
const REACHES_EVERY_PROJECT = ROLE !== "developer" && ROLE !== "guest";
const PLACES = [
  { id: "prg1", name: "EU Central (prg1)", latencyMs: 15 },
  { id: "ny1", name: "US East (ny1)", latencyMs: 100 },
  { id: "sea1", name: "US West (sea1)", latencyMs: 180 },
].slice(0, Number(params.get("places") ?? "3") || 3);

const ACCOUNT = zeropsAccountDisplay({
  email: "ada@example.com",
  fullName: "Ada Lovelace",
  firstName: "Ada",
});
const ORGANIZATION = {
  id: "org-acme",
  name: "Acme",
  membershipId: "m-acme",
  roleCode: NEW_PROJECT_WHY === undefined ? "OWNER" : "BASIC_USER",
};

/** Create's landing as the router's `mate-birth` transition plays it in the app. */
function birthTransition(update: () => void): void {
  if (!("startViewTransition" in document) || prefersReducedMotion()) return update();
  const root = document.documentElement;
  root.removeAttribute("data-page-arrived");
  document.startViewTransition({
    update: () => {
      flushSync(update);
      root.setAttribute("data-page-arrived", "");
    },
    types: ["mate-birth"],
  });
}

interface Landed {
  readonly birthId: string;
  readonly project: string;
  readonly botName: string;
  readonly face: ZeropsMateFace;
}

/** The menu as the app draws it at a first run (`Sidebar`), and with the project once it is made. */
const menuOf = (landed: Landed | null) => (
  <Sidebar aria-label="Mates" role="navigation">
    <SidebarChromeHeader
      actions={<SidebarJumpButton onJump={() => {}} shortcut="⌘K" />}
      capsule={
        <AccountFixture
          chief={null}
          person={{
            name: ACCOUNT.name,
            picture: null,
            organization: ORGANIZATION.name,
            organizationPicture: null,
          }}
        />
      }
      isElectron={false}
    />
    <SidebarGroup className="shrink-0" variant="list">
      <SidebarProjectsRow at={landed === null ? "all" : null} waiting={0} />
    </SidebarGroup>
    <SidebarContent className="min-h-full">
      {landed === null ? (
        <SidebarFirstRunHint />
      ) : (
        <SidebarGroup className="shrink-0" variant="list">
          <Row
            aria-current="page"
            className="flex items-center gap-3 px-3 py-2.5"
            columns
            ground="menu"
          >
            <MateFace shape={landed.face.shape} size={36} state="idle" tint={landed.face.tint} />
            <Text variant="heading">
              {landed.project} · {landed.botName}
            </Text>
          </Row>
        </SidebarGroup>
      )}
    </SidebarContent>
    {PAID || landed !== null || USED === 0 ? null : (
      <SidebarGroup className="shrink-0" variant="list">
        <FreeTierCard
          tier={{ projects: USED, limit: 2 }}
          // Only an owner may top up here: every other role is told to ask one.
          topUp={
            ORGANIZATION.roleCode === "OWNER" && ROLE === null ? "https://hq.example.com" : null
          }
        />
      </SidebarGroup>
    )}
    <SidebarFooter>
      <SidebarNewProjectRow
        onNewProject={CREATES || NEW_PROJECT_WHY !== undefined ? () => {} : undefined}
      />
    </SidebarFooter>
  </Sidebar>
);

function Harness() {
  const [locationId, setLocationId] = useState("prg1");
  const [creating, setCreating] = useState(false);
  const [landed, setLanded] = useState<Landed | null>(null);
  useEffect(() => {
    (window as unknown as { __firstRunHarness: unknown }).__firstRunHarness = {
      create: () => {
        document.querySelector<HTMLButtonElement>('[data-zerops-new-project="start"]')?.click();
        window.setTimeout(() => {
          const field = document.getElementById("zerops-new-project") as HTMLInputElement | null;
          if (field !== null) {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
              field,
              "Acme CRM",
            );
            field.dispatchEvent(new Event("input", { bubbles: true }));
          }
          window.setTimeout(() => {
            document
              .querySelector<HTMLButtonElement>('[data-zerops-new-project="create"]')
              ?.click();
          }, 150);
        }, 50);
      },
    };
  }, []);
  return (
    <div className="flex h-screen bg-background text-foreground">
      <SidebarProvider
        className="flex h-screen"
        style={{ "--sidebar-width": "368px" } as CSSProperties}
      >
        {menuOf(landed)}
        {landed !== null ? (
          <main
            className="relative h-screen min-w-0 flex-1 overflow-y-auto"
            data-slot="sidebar-inset"
          >
            <HarnessPressPage birthId={landed.birthId} />
          </main>
        ) : CREATES ? (
          <FirstRunView
            input={{
              access: (held, _mate, shut) => <HarnessAccess held={held} shut={shut} />,
              closed: undefined,
              cost: COST,
              creating,
              forecast:
                // As the projection answers: only at the limit.
                PAID || USED < 2 ? null : (
                  <CreditForecastLine
                    forecast={{ projects: USED, limit: 2 }}
                    organizationId="acme-org"
                  />
                ),
              defaultBotName: "Quinn",
              defaultTintFor: (name) => newMateTint([], name),
              locationError: null,
              locationId,
              loading: false,
              names: { check: () => ({ kind: "ok" }), opensKeptCode: () => false },
              locations: PLACES,
              onCreate: (choice) => {
                setCreating(true);
                birthTransition(() =>
                  setLanded({
                    birthId: beginHarnessPress({
                      flow: "new-project",
                      project: choice.name,
                      botName: choice.botName,
                      face: choice.face,
                    }),
                    project: choice.name,
                    botName: choice.botName,
                    face: choice.face,
                  }),
                );
              },
              onLocation: setLocationId,
              proposeAnotherName: (current) =>
                ["Vera", "Wren", "Milo"].find((name) => name !== current) ?? current,
              takenBotNames: { names: [], complete: true },
            }}
            noMate={NO_MATE}
            opensAt={OPENS_AT}
            reachesEveryProject={REACHES_EVERY_PROJECT}
          />
        ) : (
          <FirstRunView
            input={undefined}
            newProjectWhy={NEW_PROJECT_WHY}
            noMate={NO_MATE}
            reachesEveryProject={REACHES_EVERY_PROJECT}
          />
        )}
      </SidebarProvider>
    </div>
  );
}

const rootRoute = createRootRoute({ component: Harness });
const router = createRouter({
  routeTree: rootRoute.addChildren([
    createRoute({ getParentRoute: () => rootRoute, path: "/zerops" }),
  ]),
  history: createMemoryHistory({ initialEntries: ["/zerops"] }),
}) as unknown as AppRouter;

const host = document.getElementById("design");
if (host) {
  createRoot(host).render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
}
