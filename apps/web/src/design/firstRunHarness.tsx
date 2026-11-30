/**
 * An account's first run, walked through: the whole window with no menu — Zerops' logo, the account
 * in the corner — meeting its first Mate (`FirstRunView`), the New project form under it,
 * and Create landing on the first Mate's page as `mate-birth` does, the face going from the
 * screen's hero to the page's seat, the steps a fake press moves advancing under it
 * (`pressPage.tsx`). In the app the menu arrives with that page.
 *
 * Served by the dev server at `/design-firstrun.html` (`?theme=dark`; `?role=developer` — one who
 * starts projects but reaches only the ones given; `reader` — one who sees every project but starts
 * none; `guest` — one who sees only what is shared; `?places=2` or `3` — an account with more places).
 * `?state=cannot-create` shows the disabled New project press and its reason;
 * `?state=kept` is an organization whose one project HQ holds with no Mate, which is a first run like
 * an empty one: one line under the form, or under a waiting reader's words, leads to Git's Kept code.
 * Open it at the owner's 1786 × 1000. `window.__firstRunHarness.create()` names the project and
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
import { StrictMode, useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";

import { SidebarProvider } from "~/components/ui/sidebar";
import { NoMateProjects } from "~/components/zerops/NoMateProjects";
import { FirstRunFormView, FirstRunView } from "~/components/zerops/projects/FirstRun";
import { SidebarZeropsAccount } from "~/components/zerops/SidebarZeropsAccount";
import { prefersReducedMotion } from "~/lib/reducedMotion";
import type { AppRouter } from "~/router";
import { ASK_TO_CREATE_PROJECTS } from "~/zerops/addMateDoor";
import "../index.css";
import { beginHarnessPress, HarnessPressPage } from "./pressPage";

const params = new URLSearchParams(location.search);
const ROLE = params.get("role");
const NEW_PROJECT_WHY =
  params.get("state") === "cannot-create" ? ASK_TO_CREATE_PROJECTS : undefined;
const CREATES = NEW_PROJECT_WHY === undefined && ROLE !== "reader" && ROLE !== "guest";
const NO_MATE = <NoMateProjects count={params.get("state") === "kept" ? 1 : 0} />;
const REACHES_EVERY_PROJECT = ROLE !== "developer" && ROLE !== "guest";
const PLACES = [
  { id: "prg1", name: "EU Central (prg1)", latencyMs: 15 },
  { id: "ny1", name: "US East (ny1)", latencyMs: 100 },
  // Its sample not in yet: the tile holds the line.
  { id: "sea1", name: "US West (sea1)" },
].slice(0, Number(params.get("places") ?? "1") || 1);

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
  document.startViewTransition({ update: () => flushSync(update), types: ["mate-birth"] });
}

/** The account in the screen's corner, as the app wires it. */
const account = (
  <SidebarZeropsAccount
    account={ACCOUNT}
    activeOrganization={ORGANIZATION}
    destination={null}
    destinationIcon={() => null}
    onGo={() => {}}
    onSelectOrganization={() => {}}
    onSignOut={() => {}}
    organizations={[ORGANIZATION]}
    unlisted
  />
);

function Harness() {
  const [landed, setLanded] = useState<string | null>(null);
  useEffect(() => {
    (window as unknown as { __firstRunHarness: unknown }).__firstRunHarness = {
      create: () => {
        const field = document.getElementById("zerops-new-project") as HTMLInputElement | null;
        if (field !== null) {
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
            field,
            "Acme CRM",
          );
          field.dispatchEvent(new Event("input", { bubbles: true }));
        }
        window.setTimeout(() => {
          document.querySelector<HTMLButtonElement>('[data-zerops-new-project="create"]')?.click();
        }, 150);
      },
    };
  }, []);
  return (
    <div className="flex h-screen bg-background text-foreground">
      <SidebarProvider className="flex h-screen">
        {landed !== null ? (
          <main className="h-screen min-w-0 flex-1 overflow-y-auto" data-slot="sidebar-inset">
            <HarnessPressPage birthId={landed} />
          </main>
        ) : CREATES ? (
          <FirstRunFormView
            account={account}
            input={{
              closed: undefined,
              creating: false,
              defaultBotName: "Quinn",
              defaultTintFor: (name) => newMateTint([], name),
              locationError: null,
              locationId: "prg1",
              loading: false,
              names: { check: () => ({ kind: "ok" }), opensKeptCode: () => false },
              locations: PLACES,
              onCreate: (choice) =>
                birthTransition(() =>
                  setLanded(
                    beginHarnessPress({
                      flow: "new-project",
                      project: choice.name,
                      botName: choice.botName,
                      face: choice.face,
                    }),
                  ),
                ),
              onLocation: () => {},
              proposeAnotherName: (current) =>
                ["Vera", "Wren", "Milo"].find((name) => name !== current) ?? current,
              takenBotNames: { names: [], complete: true },
            }}
            noMate={NO_MATE}
            reachesEveryProject={REACHES_EVERY_PROJECT}
          />
        ) : (
          <FirstRunView
            account={account}
            form={undefined}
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
