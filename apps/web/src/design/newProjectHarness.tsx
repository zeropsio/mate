/**
 * The New project page beside the menu: the first Mate's face, the project's name and *Start a
 * project*, with its location and access in two lines, opened in their place by *Manage location &
 * access* (`NewProjectStage`).
 *
 * Served by the dev server at `/design-newproject.html` (`?theme=dark`; `?state=`: `idle` — as
 * it opens; `advanced` — *Manage location & access* open; `adding` — its *Add people* card
open; `found` — "ka" typed there; `ticked` — the first found given Full; `role-back` — Rex, whose
 * role works on every project, given Full; `outsider` — Sal, whose role reaches no project, added with
 * Full; `alike`, `alike-found` — people whose names read alike, listed and searched for; `unnamed` — Start pressed with no name;
 * `name-taken` — a name typed that a project with no Mate holds;
 * `style` — the Mate's ring open; `picked` — Rose and Seal picked on the ring,
 * then saved; `checking` — the account's Mates' names still being read, nothing said of them;
 * `checking-pressed` — Start pressed with a name while they are read, waiting on its button; `creating` — the
 * press made, the first Mate's view on its way; `refused` — a definite refusal with Start again;
 * `closed` — the person may not add projects
 * here, the reason in the form's place; `pressing` — the press made: the page gives way to
 * the first Mate's page at once, the steps this tab runs advancing under the project's row
 * (`pressPage.tsx`, `&fail=` stops one); `connect`, `connect-open` — that page once the
 * Mate is up, at its sign-in, and with Claude Code open; `&locations=1` offers one region, which is then no
 * choice; `&unverified=<n>` says Zerops' project limit under the press, for an unverified
 * organization holding n projects). Its *Project access* lists eighteen people of twenty-one, the rest
 * found by *Add people*. The menu beside it is 368 px, as in the app. Open it at 1440 × 800.
 * `window.__newProjectHarness.created` holds what Create handed over.
 *
 * Fixtures only. Nothing here ships — `design-newproject.html` is not `index.html`, and no route
 * imports this module.
 */
import { ASK_TO_CREATE_PROJECTS } from "@t3tools/client-runtime/zerops/hq";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { projectNameCheck } from "@t3tools/client-runtime/data";
import { newMateTint } from "@t3tools/client-runtime/zerops";
import type { ZeropsCandidate } from "@t3tools/client-runtime/zerops/candidates";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";

import { ZeropsNewProjectPage } from "~/components/zerops/NewProjectStage";
import type { NewProjectChoice } from "~/components/zerops/ZeropsNewProjectForm";
import { SidebarProvider } from "~/components/ui/sidebar";
import { CreditForecastLine } from "~/components/zerops/ZeropsCreditForecast";
import type { ProjectGrant } from "@t3tools/client-runtime/zerops/projectAccess";

import { HarnessAccess } from "./accessFixtures";
import { beginHarnessPress, HarnessPressPage } from "./pressPage";
import type { AppRouter } from "~/router";
import { refusedProject } from "./setup-refusals.fixtures";
import "../index.css";

const params = new URLSearchParams(location.search);
const STATE = params.get("state") ?? "idle";
const MENU_WIDTH = 368;
const UNVERIFIED = params.get("unverified");

function mate(bot: string): ZeropsCandidate {
  const id = `acme-docs-${bot.toLowerCase()}`;
  return {
    key: `${id}:zcp`,
    group: "ready",
    project: {
      id,
      name: bot,
      status: "ACTIVE",
      tagList: ["mate"],
      hq: { appId: "acme", appName: "Acme Docs", kind: "mate", mate: { face: "" } },
    },
    service: { id: "zcp", name: "zcp", status: "ACTIVE" },
  };
}

/** The account's Mates: the proposed face walks past the tints they wear. */
const MATES = [mate("Fen"), mate("Ada"), mate("Nova")];
const LOCATIONS =
  params.get("locations") === "1"
    ? [{ id: "prg1", name: "EU Central (prg1)" }]
    : [
        { id: "prg1", name: "EU Central (prg1)", latencyMs: 54 },
        { id: "ny1", name: "US East (ny1)", latencyMs: 145 },
        { id: "sea1", name: "US West (sea1)", latencyMs: 214 },
      ];
/** The organization's projects: the menu draws the first, the second has no Mate. */
const APPS = [
  { id: "acme", name: "Acme Docs" },
  { id: "billing", name: "Acme Billing" },
];
/** What the die rolls, in turn: never the name it was rolled from. */
const ROLLS = ["Vera", "Wren", "Milo"];

declare global {
  interface Window {
    __newProjectHarness?: { readonly created: ReadonlyArray<NewProjectChoice> };
  }
}

const created: Array<NewProjectChoice> = [];

/** Types into a field as a person would: React hears the input. */
function typeInto(selector: string, value: string): void {
  const input = document.querySelector(selector);
  if (!(input instanceof HTMLInputElement)) return;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function click(selector: string): void {
  document.querySelector<HTMLElement>(selector)?.click();
}

/** The grants a state opens with: someone given more than their role, chosen before the shot. */
const CHOSEN: Readonly<Record<string, ReadonlyArray<ProjectGrant>>> = {
  "role-back": [{ clientUserId: "cu-rex", roleCode: "ADMIN" }],
  outsider: [{ clientUserId: "cu-sal", roleCode: "ADMIN" }],
};

function Harness() {
  const [locationId, setLocationId] = useState("prg1");
  const [refused, setRefused] = useState(STATE === "refused");
  // Create pressed: the page gives way to the first Mate's page, at once.
  const [landed, setLanded] = useState<string | null>(null);
  useEffect(() => {
    window.__newProjectHarness = { created };
    // Reached the way a person reaches them, a step at a time.
    const steps: Array<() => void> = [];
    if (
      [
        "advanced",
        "adding",
        "found",
        "ticked",
        "role-back",
        "outsider",
        "alike",
        "alike-found",
      ].includes(STATE)
    )
      steps.push(() => click('[data-zerops-new-project="setup"] button[aria-expanded]'));
    if (["adding", "found", "ticked", "alike-found"].includes(STATE))
      steps.push(() => click('[data-zerops-surface="add-access"]'));
    if (["found", "ticked"].includes(STATE))
      steps.push(() => typeInto('input[aria-label="Search people"]', "ka"));
    if (STATE === "alike-found")
      steps.push(() => typeInto('input[aria-label="Search people"]', "jan"));
    if (STATE === "ticked")
      steps.push(() =>
        click('[data-zerops-surface="add-people"] [data-slot="toggle-group"] > :last-child'),
      );
    if (STATE === "name-taken") steps.push(() => typeInto("#zerops-new-project", "Acme Billing"));
    if (STATE === "unnamed") steps.push(() => click('[data-zerops-new-project="create"]'));
    if (STATE === "checking-pressed") {
      steps.push(() => typeInto("#zerops-new-project", "Acme CRM"));
      steps.push(() => click('[data-zerops-new-project="create"]'));
    }
    if (
      ["style", "picked", "creating", "refused", "pressing", "connect", "connect-open"].includes(
        STATE,
      )
    ) {
      steps.push(() => typeInto("#zerops-new-project", "Acme CRM"));
    }
    if (STATE === "style" || STATE === "picked")
      steps.push(() => click('[data-zerops-new-project="style"]'));
    if (STATE === "picked") {
      steps.push(() => click('[role="radio"][aria-label="Rose"]'));
      steps.push(() => click('[role="radio"][aria-label="Seal"]'));
      steps.push(() => click('[data-zerops-surface="new-project-form"] [type="submit"]'));
    }
    if (["pressing", "connect", "connect-open"].includes(STATE))
      steps.push(() => click('[data-zerops-new-project="create"]'));
    const timers = steps.map((run, index) => window.setTimeout(run, 150 + index * 250));
    return () => {
      for (const timer of timers) window.clearTimeout(timer);
    };
  }, []);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SidebarProvider className="flex">
        <aside
          className="h-screen shrink-0 max-md:hidden border-e border-border bg-sidebar"
          data-sidebar="sidebar"
          style={{ width: MENU_WIDTH }}
        />
        <main className="h-screen min-w-0 flex-1">
          {landed === null ? (
            <ZeropsNewProjectPage
              onClose={() => undefined}
              input={{
                access: (onChange, _mate, onOpen, held) => (
                  <HarnessAccess
                    alike={STATE.startsWith("alike")}
                    held={held}
                    initial={CHOSEN[STATE] ?? []}
                    onOpen={onOpen}
                    onChange={onChange}
                  />
                ),
                closed:
                  STATE === "closed"
                    ? {
                        reason: ASK_TO_CREATE_PROJECTS,
                        browse: () => undefined,
                      }
                    : undefined,
                creating: STATE === "creating",
                ended: refused
                  ? { reason: refusedProject.reason, startAgain: () => setRefused(false) }
                  : undefined,
                defaultBotName: "Quinn",
                forecast:
                  // As the projection answers: only at the limit (`creditForecast`).
                  UNVERIFIED === null || Number(UNVERIFIED) < 2 ? undefined : (
                    <CreditForecastLine
                      forecast={{ projects: Number(UNVERIFIED), limit: 2 }}
                      organizationId="acme-org"
                    />
                  ),
                defaultTintFor: (name) => newMateTint(MATES, name),
                locationError: null,
                locationId: locationId,
                loading: false,
                names: {
                  check: (name) => projectNameCheck({ name, apps: APPS, drawn: new Set(["acme"]) }),
                  opensKeptCode: () => true,
                },
                locations: LOCATIONS,
                onCreate: (choice) => {
                  created.push(choice);
                  setLanded(
                    beginHarnessPress({
                      flow: "new-project",
                      project: choice.name,
                      botName: choice.botName,
                      face: choice.face,
                    }),
                  );
                },
                onLocation: setLocationId,
                proposeAnotherName: (current) => ROLLS.find((name) => name !== current) ?? current,
                takenBotNames: {
                  names: ["Fen", "Ada", "Nova"],
                  complete: STATE !== "checking" && STATE !== "checking-pressed",
                },
              }}
            />
          ) : (
            <HarnessPressPage birthId={landed} />
          )}
        </main>
      </SidebarProvider>
    </div>
  );
}

const router = createRouter({
  routeTree: createRootRoute({ component: Harness }),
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
